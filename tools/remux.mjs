// RAVDESS only. Compare an archived baseline to stream-copy audio removal.
// Run via stdin in a network-isolated bench container with /pilot read-only.
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { ff } from "./tools/media.mjs";
import { classify } from "./tools/metrics.mjs";

const run = process.argv[2];
if (!/^veritas-results-[a-zA-Z0-9]+$/.test(run)) throw Error("Expected benchmark run name");
const rows = readFileSync("/results/" + run + "/trials.jsonl", "utf8")
  .trim().split("\n").map(JSON.parse);
const originals = rows.filter(r => r.kind === "speech" && r.status === "success" &&
  /^c\d\d$/.test(r.id) && rows.some(v => v.id === r.id && v.kind === "silent" &&
    v.status === "success" && v.report.visual !== r.report.visual));
if (!originals.length) throw Error("No conversion differences to investigate");
const sources = JSON.parse(readFileSync("/pilot/sources.json", "utf8"));
const server = spawn(process.env.VERITAS_SERVER, ["-bench"]);
let browser;
try {
  const origin = (await once(server.stdout, "data"))[0].toString().trim();
  browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.goto(origin);
  let matches = 0;
  for (const {id, report} of originals) {
    const src = "/pilot/" + id + ".mp4", silent = "/tmp/" + id + ".mp4";
    const digest = await crypto.subtle.digest("SHA-256", readFileSync(src));
    if (Buffer.from(digest).toString("hex") !== sources.find(s => s.id === id)?.sha256)
      throw Error("Unexpected source");
    // Stream copy can drop the discard flag on trailing edit-list packets.
    const flags = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0",
      "-show_entries", "packet=flags", "-of", "csv=p=0", src], {timeout: 15000})
      .toString().trim().split("\n");
    while (flags.at(-1)?.includes("D")) flags.pop();
    ff("-i", src, "-map", "0:v:0", "-an", "-c:v", "copy",
      "-frames:v", String(flags.length), silent);
    const hash = file => ff("-i", file, "-map", "0:v:0", "-fps_mode", "passthrough",
      "-f", "hash", "-").toString();
    if (hash(src) !== hash(silent)) throw Error("Changed frames");
    await page.setInputFiles("#file", silent);
    await page.click("#run");
    await page.waitForSelector("#save:enabled");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
    const actual = JSON.parse(readFileSync(await download.path(), "utf8"));
    console.log("Sample counts",report.frames,actual.frames,"same words",actual.visual === report.visual);
    if (classify(actual) === "success" && actual.samples.every(s => s.rms === null) &&
        actual.frames === report.frames && actual.visual === report.visual) matches++;
  }
  console.log("Stream-copy silent matches", matches, "/", originals.length);
  if (matches !== originals.length) process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
