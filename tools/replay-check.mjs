// Run with stdin in the network-isolated bench service. Only synthetic media.
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { ff, markers } from "./tools/media.mjs";
import { portrait } from "./tools/portrait.mjs";

const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout, "data"))[0].toString().trim();
  browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  const page = await browser.newPage();
  page.setDefaultTimeout(90000);
  page.on("pageerror", error => console.error(error.message));
  await page.goto(origin);
  const marker = markers("/tmp");
  // Six high-contrast bits above the gray ramp survive lossy VP8 quantization.
  ff("-i", marker.path, "-f", "lavfi", "-i", "sine=frequency=500:duration=2",
    "-vf", "geq=lum='if(lt(Y,20),16+219*mod(floor(N/pow(2,floor(X/16))),2),lum(X,Y))':cb=128:cr=128",
    "-c:v", "libvpx-vp9", "-lossless", "1", "-g", "50", "-c:a", "libopus", "/tmp/input.webm");
  async function analyze(path) {
    await page.setInputFiles("#file", path);
    await page.click("#run");
    await page.waitForSelector("#save:enabled");
  }
  async function download(id) {
    const [file] = await Promise.all([page.waitForEvent("download"), page.click(id)]);
    return file.path();
  }
  const report = async () => JSON.parse(readFileSync(await download("#save"), "utf8"));
  const time = async i => page.waitForFunction(i => {
    const v = document.querySelector("video");
    return !v.seeking && Math.abs(v.currentTime - (i + 0.5) / 25) < 0.001;
  }, i);
  await analyze("/tmp/input.webm");
  await page.click("#next");
  await time(1);
  await page.focus("#scrub");
  await page.keyboard.press("ArrowRight");
  await time(2);
  await page.click("#mark");
  await page.click("#prev");
  await time(1);
  await page.locator("#marks button").first().click();
  await time(2);
  assert.deepEqual((await report()).bookmarksMs, [100]);
  await page.getByText("Export silent video").click();
  await page.click("#render");
  await page.click("#cancel");
  await page.waitForFunction(() => document.querySelector("#status").textContent === "Export cancelled");
  await time(2);
  assert.deepEqual((await report()).bookmarksMs, [100]);
  for (const layout of ["portrait", "landscape"]) {
    await page.selectOption("#layout", layout);
    const pending = page.waitForEvent("download");
    await page.click("#render");
    await page.waitForFunction(() => !document.querySelector("#run").disabled);
    const status = await page.textContent("#status");
    assert.equal(status, "Silent video exported");
    const path = await (await pending).path();
    await time(2);
    const {streams, frames} = JSON.parse(execFileSync("ffprobe", ["-v", "error",
      "-show_entries", "stream=codec_type,width,height:frame=pts_time", "-of", "json", path]));
    assert.equal(streams.length, 1);
    assert.equal(streams[0].codec_type, "video");
    assert.deepEqual([streams[0].width, streams[0].height],
      layout === "portrait" ? [1080,1920] : [1920,1080]);
    assert.equal(frames.length, 50);
    frames.forEach((f, i) => assert.equal(Number(f.pts_time), i / 25));
    const bars = ff("-i", path, "-vf", "crop=960:2:64:250,extractplanes=y",
      "-pix_fmt", "gray", "-f", "rawvideo", "-");
    assert.equal(bars.length, 1920 * frames.length);
    frames.forEach((_, i) => {
      let id = 0;
      for (let bit = 0; bit < 6; bit++)
        if (bars[1920 * i + 80 + bit * 160] > 128) id |= 1 << bit;
      assert.equal(id, i, layout + " source frame mismatch at " + i);
    });
    // Read unscaled full-range luma. Scaling to 1x1 can stretch the range again.
    const pixels = ff("-i", path, "-vf", "crop=2:2:500:400,extractplanes=y",
      "-pix_fmt", "gray", "-f", "rawvideo", "-");
    const errors = frames.map((_, i) => {
      const p = pixels[4*i];
      return marker.reference.reduce((best, x, j) =>
        Math.abs(x - p) < Math.abs(marker.reference[best] - p) ? j : best, 0) - i;
    });
    console.log(layout, frames.length, "exact frame IDs, max brightness marker error", Math.max(...errors.map(Math.abs)));
    assert.ok(errors.every(x => Math.abs(x) <= 1));
  }
  await page.locator("#marks button").last().click();
  assert.deepEqual((await report()).bookmarksMs, []);
  writeFileSync("/tmp/drawing.png", await page.evaluate(portrait), "base64");
  ff("-loop", "1", "-i", "/tmp/drawing.png", "-t", "1", "-pix_fmt", "yuv420p",
    "-c:v", "libvpx-vp9", "/tmp/face.webm");
  await page.click("#render");
  await analyze("/tmp/face.webm");
  await page.getByText("Compare motion with a baseline").click();
  await page.click("#startBase");
  await page.focus("#scrub");
  for (let i = 1; i <= 8; i++) {
    await page.keyboard.press("ArrowRight");
    await time(i);
    if (i === 3) {
      await page.click("#endBase");
      await page.focus("#scrub");
    }
  }
  assert.equal(await page.locator("#comparison td:nth-child(4) small").first().textContent(), "4/4");
  const r = await report();
  assert.deepEqual(r.baseline, {startMs:0,endMs:160});
  assert.equal(r.tracked, 25);
  assert.ok(r.samples.every(s => Number.isFinite(s.leftOffset) && Number.isFinite(s.rightOffset)));
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("Replay, bookmarks, reset, baseline, eye offsets and mobile width passed");
} finally {
  await browser?.close();
  server.kill();
}
