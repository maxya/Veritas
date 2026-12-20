// Run via stdin in the offline bench container. Only synthetic inputs.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { portrait } from "./tools/portrait.mjs";
import { ff, challenges } from "./tools/media.mjs";

const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout, "data"))[0].toString().trim();
  browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const draw = await page.evaluateHandle("(" + portrait.toString() + ")");
  for (let i = 0; i < 50; i++) {
    const pixels = await page.evaluate(async ([draw, i]) => {
      const img = new Image();
      img.src = "data:image/png;base64," + draw();
      await img.decode();
      const c = document.createElement("canvas");
      c.width = 680;
      c.height = 512;
      const g = c.getContext("2d");
      g.fillStyle = "#85929b";
      g.fillRect(0, 0, c.width, c.height);
      g.translate(84 + 10 * Math.sin(i / 7), 0);
      g.drawImage(img, 0, 0);
      const opening = 15 * Math.sin(i / 4) ** 4;
      g.fillStyle = "#572529";
      g.beginPath();
      g.ellipse(256, 347 + opening / 2, 43, 3 + opening, 0, 0, 2 * Math.PI);
      g.fill();
      if (i >= 12 && i <= 15) {
        for (const x of [197, 315]) {
          g.fillStyle = "#c28c6b";
          g.fillRect(x - 35, 217, 70, 34);
          g.fillStyle = "#45261d";
          g.fillRect(x - 32, 235, 64, 4);
        }
      }
      return c.toDataURL().split(",")[1];
    }, [draw, i]);
    writeFileSync("/tmp/frame" + i + ".png", pixels, "base64");
  }
  const video = "/tmp/example.webm";
  ff("-framerate", "25", "-i", "/tmp/frame%d.png", "-f", "lavfi", "-i",
    "aevalsrc=0.2*sin(2*PI*440*t)*pow(sin(2*PI*1.1*t)\\,4):d=2",
    "-pix_fmt", "yuv420p", "-c:v", "libvpx-vp9", "-g", "10", "-c:a", "libopus", video);
  const shot = async (name, target = page) => {
    await page.mouse.move(0, 0);
    await target.screenshot({path: "/output/" + name + ".png", ...(target === page && {fullPage: true})});
  };
  await page.goto(origin);
  await page.waitForFunction(() => document.querySelector("#model").textContent.includes("Auto-AVSR"));
  await shot("start");
  async function open(file) {
    await page.setInputFiles("#file", file);
    await page.waitForSelector("#run:enabled");
  }
  await open(video);
  await shot("ready", page.locator(".toolbar"));
  await page.click("#run");
  await page.waitForSelector("#save:enabled");
  await page.locator("#jaws").click({position:{x:240, y:20}});
  await page.waitForFunction(() => !document.querySelector("video").seeking);
  await shot("dashboard");
  console.log(await page.locator("main").innerText());
  await page.click("summary");
  await shot("compare", page.locator(".panel").nth(1));
  await page.fill("textarea", "Example only");
  await page.click("#score");
  await page.waitForFunction(() => document.querySelector("output").textContent.includes("WER"));
  await shot("score", page.locator(".panel").nth(1));
  await page.click("summary");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
  if (await download.failure()) throw Error("Download failed");
  await open(challenges("/tmp",video)[0].path);
  await page.click("#run");
  await page.waitForSelector("#save:enabled");
  await shot("cutaway", page.locator("section").nth(1));
  const edit = "/tmp/edit.webm";
  ff("-i", video, "-vf", "drawbox=x=0:w=iw/2:h=ih:color=black@0.6:t=fill:enable='gte(t,1)'",
    "-an", "-c:v", "libvpx-vp9", edit);
  await open(edit);
  await page.click("#run");
  await page.waitForSelector("#save:enabled");
  console.log(await page.textContent("#text"));
  await shot("edit", page.locator("section").nth(1));
} finally {
  await browser?.close();
  server.kill();
}
