// Runs without assets in CI. With motion assets, exercise real keyboard replay.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { controls } from "./media.mjs";

const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout, "data"))[0].toString().trim();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(origin);
  const status = await (await page.request.get(origin + "/api/status")).json();
  assert.equal(await page.getByRole("progressbar", {name:"Analysis or export progress"}).count(), 1);
  await page.keyboard.press("Tab");
  assert.ok(await page.locator("#open").evaluate(b => b.matches(":focus-visible") &&
    getComputedStyle(b).outlineStyle !== "none"));
  await page.locator("#review > summary").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("searchbox", {name:"Search review"}).waitFor();
  for (const width of [320,390,1280]) {
    await page.setViewportSize({width, height:800});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "Horizontal overflow at " + width);
  }
  if (status.motion) {
    await page.setInputFiles("#file", controls("/tmp").silent);
    await page.focus("#run");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#scrub");
    await page.focus("#scrub");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector("#scrub").ariaValueText?.startsWith("0.06 s"));
    assert.match(await page.getAttribute("#scrub","aria-valuetext"), /audio unavailable/);
    console.log("Keyboard replay with real motion assets passed");
  } else {
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("Model load failed"));
    assert.ok(await page.isDisabled("#run"));
    console.log("Missing-model state passed");
  }
  assert.deepEqual(errors, []);
  console.log("Keyboard focus, labels, review navigation and responsive width passed");
} finally {
  await browser?.close();
  server.kill();
}
