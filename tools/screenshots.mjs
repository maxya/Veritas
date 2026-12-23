// Run via stdin in the isolated benchmark container. See docs/guide.md.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { ff } from "./tools/media.mjs";

const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout, "data"))[0].toString().trim();
  browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  const page = await browser.newPage({viewport:{width:1200,height:854},deviceScaleFactor:1.5});
  page.setDefaultTimeout(180000);
  await page.goto(origin);
  await page.waitForFunction(() => !document.querySelector("#model").textContent.startsWith("Checking"));
  async function shot(name, target = page) {
    await page.mouse.move(0, 0);
    await target.screenshot({path: "/output/" + name + ".png", ...(target === page && {fullPage: true})});
  }
  if (!(await page.textContent("#model")).includes("Auto-AVSR"))
    throw Error("Research assets required");
  await shot("start");
  async function analyze(name, start, seconds, filter) {
    const path = "/tmp/" + name + ".webm";
    ff("-ss", start, "-i", "/source.webm", "-t", seconds, "-vf", filter,
      "-c:v", "libvpx-vp9", "-crf", "18", "-b:v", "0", "-g", "10",
      "-threads", "2", "-speed", "4", "-c:a", "libopus", path);
    await page.setInputFiles("#file", path);
    await page.waitForSelector("#run:enabled");
    if (name === "speech") await shot("ready", page.locator(".toolbar"));
    await page.click("#run");
    await page.waitForSelector("#save:enabled");
    console.log(name, await page.textContent("#coverage"));
  }
  await analyze("speech", "1108.16", "3.44", "crop=640:480:282:0,fps=25");
  async function seek(time) {
    await page.locator("video").evaluate((v, t) => new Promise(resolve => {
      v.addEventListener("seeked", () => resolve(), {once:true});
      v.currentTime = t;
    }), time);
  }
  await seek(1.62);
  await shot("dashboard");
  await page.getByText("Compare motion with a baseline").click();
  await seek(0.22);
  await page.click("#startBase");
  await seek(0.62);
  await page.click("#endBase");
  await seek(1.62);
  await page.click("#mark");
  await page.getByText("Export silent video").click();
  await shot("replay", page.locator("#replay"));
  await page.getByText("Compare motion with a baseline").click();
  await page.getByText("Export silent video").click();
  await seek(2.94);
  await shot("edit", page.locator(".panel").first());
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
  const report = JSON.parse(readFileSync(await download.path(), "utf8"));
  if (!report.visual?.trim() || report.frames !== report.tracked)
    throw Error("Expected a fully tracked speech example");
  {
    await page.locator("summary").filter({hasText:"Compare with known words"}).click();
    await shot("compare", page.locator("section").nth(1).locator(".panel").first());
    await page.fill("#reference", readFileSync("/reference.txt","utf8").trim());
    await page.click("#score");
    await page.waitForFunction(() => document.querySelector("output").textContent.includes("WER"));
    console.log(await page.textContent("output"));
    await shot("score", page.locator("section").nth(1).locator(".panel").first());
    await page.locator("summary").filter({hasText:"Compare with known words"}).click();
  }
  await analyze("wide", "1106.00", "3.20", "fps=25");
  await seek(0.42);
  await shot("cutaway");
} finally {
  await browser?.close();
  server.kill();
}
