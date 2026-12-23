// Feed this script to the isolated benchmark container with read-only mounts.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout, "data"))[0].toString().trim();
  browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  const page = await browser.newPage();
  page.setDefaultTimeout(120000);
  await page.goto(origin);
  await page.setInputFiles("#file", "/clip.mp4");
  await page.click("#run");
  await page.waitForSelector("#save:enabled");
  async function report() {
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
    return readFileSync(await download.path(), "utf8");
  }
  const before = await report();
  assert.ok(JSON.parse(before).visual?.trim(), "Use a clip with a successful visual decode");
  await page.click("#audioReview summary");
  const data = JSON.parse(readFileSync("/captions.json", "utf8"));
  await page.setInputFiles("#captions", {
    name:"wrong.json", mimeType:"application/json",
    buffer:Buffer.from(JSON.stringify({...data, clipSHA256:"wrong"})),
  });
  await page.waitForFunction(() => document.querySelector("#audioStatus").textContent.includes("different clip"));
  await page.setInputFiles("#captions", "/captions.json");
  await page.waitForSelector("#audioDiff .pairs");
  assert.equal(await page.locator("#segments button").count(), data.transcription.length);
  await page.locator("#segments button").first().click();
  await page.waitForFunction(() => !document.querySelector("video").paused);
  await page.locator("video").evaluate(v => v.pause());
  assert.ok((await report()) === before, "Caption import changed the visual report");
  await page.locator("summary").filter({hasText:"Compare with known words"}).click();
  await page.fill("#reference", "test fixture");
  await page.click("#score");
  await page.waitForSelector("#referenceDiff .pairs");
  assert.equal(await page.locator("#referenceDiff .different").count(), JSON.parse(await report()).score.errors);
  await page.fill("#reference", "");
  assert.equal(await page.locator("#referenceDiff .pairs").count(), 0);
  await page.click("#run");
  assert.equal(await page.locator("#segments button").count(), 0);
  await page.click("#cancel");
  console.log("Verified mismatched clip rejection, alignment, replay, unchanged export and reset");
} finally {
  await browser?.close();
  server.kill();
}
