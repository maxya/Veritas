// Only generated media enters this recording. No host input or network required.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { ff, controls } from "./media.mjs";
import { portrait } from "./portrait.mjs";
import assert from "node:assert/strict";

const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout, "data"))[0].toString().trim();
  browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  const page = await browser.newPage({viewport:{width:1280,height:960}});
  page.setDefaultTimeout(120000);
  await page.goto(origin);
  const status = await (await page.request.get(origin + "/api/status")).json();
  assert.ok(status.motion, "Install the motion assets before recording");
  const png = "/tmp/portrait.png", video = "/tmp/portrait.webm";
  writeFileSync(png, await page.evaluate(portrait), "base64");
  ff("-loop","1","-i",png,"-t","2","-pix_fmt","yuv420p","-c:v","libvpx-vp9",video);
  const { silent } = controls("/tmp");
  let frame = 0;
  async function record(seconds) {
    for (let i = 0; i < seconds * 5; i++) {
      const start = Date.now();
      await page.screenshot({path:"/tmp/ui-" + frame++ + ".png"});
      await page.waitForTimeout(Math.max(0, 200 - (Date.now() - start)));
    }
  }
  async function analyze(file) {
    await page.setInputFiles("#file",file);
    await page.waitForSelector("#run:enabled");
    await record(1);
    await page.click("#run");
    await record(1);
    await page.waitForSelector("#save:enabled");
    await record(2);
  }
  await analyze(video);
  assert.match(await page.textContent("#coverage"), /^50 \/ 50/);
  await page.focus("#scrub");
  await page.keyboard.press("End");
  await page.click("#mark");
  await record(2);
  await page.evaluate(() => window.scrollTo(0,0));
  await analyze(silent);
  assert.equal(await page.textContent("#text"),"No single face tracked");
  ff("-framerate","5","-i","/tmp/ui-%d.png","-an","-pix_fmt","yuv420p",
    "-c:v","libvpx-vp9","-threads","2","-crf","22","-b:v","0","/output/veritas-demo.webm");
  console.log("Recorded 10-second silent demo from the generated drawing and missing-face control");
} finally {
  await browser?.close();
  server.kill();
}
