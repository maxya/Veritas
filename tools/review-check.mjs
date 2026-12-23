// Feed to the offline bench service. All media and statements are synthetic.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { controls } from "./tools/media.mjs";

const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout,"data"))[0].toString().trim();
  browser = await chromium.launch({executablePath:process.env.CHROMIUM});
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  page.on("dialog", dialog => dialog.accept());
  const {silent,tone} = controls("/tmp");
  await page.goto(origin);
  await page.click("#review > summary");
  async function link(file, analyze = false) {
    await page.setInputFiles("#file", file);
    await page.waitForSelector("#run:enabled");
    if (analyze) {
      await page.click("#run");
      await page.waitForSelector("#save:enabled");
    }
    await page.click("#attach");
    await page.waitForSelector("#statementForm");
  }
  const cards = page.locator("#statements article");
  async function add(label, text, source) {
    await page.fill("#clipLabel", label);
    await page.fill("#fromMs", "300");
    await page.fill("#toMs", "900");
    await page.fill("#quote", text);
    await page.selectOption("#sourceType", source);
    await page.click("#addStatement");
  }
  await link(silent, true);
  await page.click("#mark");
  await add("Meeting A","Doors open at nine","Quoted");
  await link(tone);
  await add("Meeting B","Doors open at ten","Transcribed");
  assert.equal(await cards.count(), 2);
  await cards.first().getByText("Edit").click();
  await page.selectOption("#reviewState","Reviewed");
  await page.click("#addStatement");
  await page.click("#outline summary");
  assert.equal(await page.locator("#digest button").count(),1);
  await page.click("#outline summary");
  await page.check("#reviewedOnly");
  assert.equal(await cards.count(), 1);
  await page.uncheck("#reviewedOnly");
  await cards.first().getByText("Compare").click();
  await cards.last().getByText("Compare").click();
  await page.fill("#pairNote","Check whether these are different dates.");
  await page.click("#savePair");
  if (process.env.REVIEW_SCREENSHOT === "1")
    await page.locator("#pairs").screenshot({path:"/output/comparison.png"});
  await page.fill("#findStatement","dates");
  assert.equal(await cards.count(),0);
  assert.equal(await page.locator("#pairs .sides article").count(),2);
  await page.fill("#findStatement","");
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const [file] = await Promise.all([page.waitForEvent("download"), page.click("#writeReview")]);
  const data = JSON.parse(readFileSync(await file.path(),"utf8"));
  assert.equal(data.pairs.length,1);
  assert.deepEqual(data.clips[0].bookmarksMs,[20]);
  assert.ok(!JSON.stringify(data).includes("webm"));
  await page.reload();
  await page.click("#review > summary");
  const upload = obj => page.setInputFiles("#reviewFile",{
    name:"review.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(obj)),
  });
  await upload(data);
  await cards.first().waitFor();
  await upload({...data, clips:[]});
  await page.waitForFunction(() => document.querySelector("#reviewStatus").textContent.includes("Invalid"));
  assert.equal(await cards.count(),2);
  async function relink(path) {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), cards.first().getByText("Relink source").click()]);
    await chooser.setFiles(path);
  }
  await relink(tone);
  await page.waitForFunction(() => document.querySelector("#reviewStatus").textContent.includes("Different clip"));
  assert.equal(await page.locator("#evidence video").count(),0);
  await relink(silent);
  await page.waitForFunction(() => {
    const v = document.querySelector("#evidence video");
    return v && v.paused && v.currentTime >= 0.89 && v.currentTime < 1.2;
  });
  await link(silent, true);
  assert.equal(await page.locator("#marks button").first().textContent(),"0.02 s");
  await cards.first().getByText("Edit").click();
  await page.fill("#quote","Revised quotation");
  assert.equal(await page.inputValue("#reviewState"),"Unreviewed");
  await page.click("#addStatement");
  assert.equal(await page.locator("#digest button").count(),0);
  await cards.first().getByText("Delete").click();
  assert.equal(await page.locator("#pairs article").count(),0);
  await page.click("#clearReview");
  assert.equal(await cards.count(),0);
  assert.deepEqual(errors,[]);
  console.log("Two-clip statement editing, filtering, comparison, mobile layout, JSON, relinking, timed replay, bookmark restoration and cleanup passed");
} finally {
  await browser?.close();
  server.kill();
}
