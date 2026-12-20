// RAVDESS regression only. Run from the checkout via stdin in bench.
// Stop clean clips at alignment. This measures the gate, not recognition.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { ff } from "./tools/media.mjs";

const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout, "data"))[0].toString().trim();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const page = await browser.newPage();
  page.setDefaultTimeout(60000);
  await page.goto(origin);
  const file = n => "/pilot/c" + String(n).padStart(2, "0") + ".mp4";
  async function check(path, expectedCut) {
    await page.setInputFiles("#file", path);
    await page.waitForSelector("#run:enabled");
    await page.click("#run");
    await page.waitForFunction(() =>
      document.querySelector("#status").textContent.startsWith("Aligning lips") ||
      !document.querySelector("#save").disabled);
    if (await page.isEnabled("#cancel")) {
      await page.click("#cancel");
      return !expectedCut;
    }
    const result = await page.textContent("#text");
    return expectedCut && result.startsWith("Possible shot change at 1.00 s.");
  }
  let cuts = 0, clean = 0;
  for (let i = 1; i <= 21; i += 4) {
    const path = "/tmp/switch-" + i + ".webm";
    const filter = "fps=25,trim=end_frame=25,setpts=PTS-STARTPTS,scale=640:360";
    ff("-i", file(i), "-i", file((i + 3) % 24 + 1),
      "-filter_complex", "[0:v]" + filter + "[a];[1:v]" + filter +
        "[b];[a][b]concat=n=2:v=1:a=0[out]",
      "-map", "[out]", "-an", "-c:v", "libvpx-vp9", "-g", "10", path);
    if (await check(path, true)) cuts++;
  }
  console.log("Detected edits at 1.00 s", cuts, "/ 6");
  for (let i = 1; i <= 24; i++) {
    if (await check(file(i), false)) clean++;
    if (i % 4 === 0) console.log("Originals reaching alignment", clean, "/", i);
  }
  if (cuts !== 6 || clean !== 24) process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
