import * as fs from "node:fs";
import os from "node:os";
import { join, dirname, sep } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import { audit, runtime } from "./audit.mjs";
import { portrait } from "./portrait.mjs";
import { ff, controls, markers, challenges, variants } from "./media.mjs";
import { aggregate, classify, pair } from "./metrics.mjs";

process.umask(0o077);
function resource(file) {
  if (process.env.VERITAS_CGROUP !== "1") return null;
  try {
    return fs.readFileSync("/sys/fs/cgroup/" + file, "utf8").trim();
  } catch {
    return null;
  }
}
function cpuMicros() {
  return Number(resource("cpu.stat")?.match(/^usage_usec (\d+)/m)?.[1]);
}
const startTime = performance.now(), startCPU = cpuMicros();
const root = fs.realpathSync(".");
function external(path) {
  if (/^[a-z]+:/i.test(path)) throw Error();
  const p = fs.realpathSync(path);
  if (p === root || p.startsWith(root + sep)) throw Error();
  return p;
}
function manifest(path) {
  if (!path) return [];
  const file = external(path),
    seen = new Set();
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((s) => s.trim())
    .map((line) => {
      const row = JSON.parse(line);
      if (
        !/^[\w-]+$/.test(row.id) ||
        typeof row.id !== "string" ||
        seen.has(row.id) ||
        typeof row.reference !== "string" ||
        !row.reference.trim() ||
        typeof row.video !== "string" ||
        /^(\/|[a-z]+:)/i.test(row.video)
      )
        throw Error();
      seen.add(row.id);
      row.video = external(join(dirname(file), row.video));
      const stat = fs.statSync(row.video);
      if (!stat.isFile() || stat.size > 100 * 1024 * 1024) throw Error();
      return row;
    });
}

const timeout = Number(process.env.TRIAL_MS ?? 180000);
const repeats = Number(process.env.WORKER_RUNS ?? 6);
const base = external(os.tmpdir());
const out = fs.mkdtempSync(
  join(external(process.env.VERITAS_RESULTS || base), "veritas-results-"),
);
const tmp = fs.mkdtempSync(join(base, "veritas-work-"));
console.log(out);
const rows = [],
  meta = {
    os: [os.type(), os.release(), os.arch()],
    cpu: os.cpus()[0]?.model,
    browser: null,
    hashes: {},
    requested: null,
    negative: null,
    pairs: [],
    completed: false,
  };
let server,
  browser,
  origin,
  stopped = false,
  stage = "manifest";
function record(row) {
  rows.push(row);
  fs.appendFileSync(join(out, "trials.jsonl"), JSON.stringify(row) + "\n");
  if (["timeout", "failure", "missing-model"].includes(row.status))
    process.exitCode = 1;
}
function check() {
  if (stopped) throw Error();
}
for (const sig of ["SIGINT", "SIGTERM"])
  process.on(sig, () => {
    stopped = true;
    server?.kill();
    browser?.close().catch(() => {});
  });

async function start() {
  const bin = process.env.VERITAS_SERVER || join(tmp, "server");
  if (!process.env.VERITAS_SERVER)
    execFileSync("go", ["build", "-o", bin, "."], {
      timeout: 120000,
      stdio: "ignore",
    });
  server = spawn(bin, ["-bench"], { stdio: ["ignore", "pipe", "ignore"] });
  origin = await new Promise((resolve, reject) => {
    const timer = setTimeout(reject, 10000);
    server.once("error", reject);
    server.once("exit", () => {
      clearTimeout(timer);
      reject();
    });
    server.stdout.once("data", (data) => {
      clearTimeout(timer);
      const url = data.toString().trim();
      if (/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) resolve(url);
      else reject();
    });
  });
  meta.research = (
    await (
      await fetch(origin + "/api/status", {
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      })
    ).json()
  ).research;
}

async function score(reference, hypothesis) {
  if (server.exitCode !== null || server.signalCode) throw Error();
  const response = await fetch(origin + "/api/score", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reference, hypothesis: hypothesis ?? "" }),
  });
  if (!response.ok) throw Error();
  return response.json();
}

async function fixture(file, kind, source) {
  check();
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  ctx.setDefaultTimeout(timeout);
  let blocked = false;
  try {
    await ctx.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin && ["http:", "blob:"].includes(url.protocol))
        return route.continue();
      blocked = true;
      return route.abort();
    });
    const page = await ctx.newPage();
    async function trial(label) {
      const row = {
        id: source?.id,
        condition: source?.condition,
        speaker: source?.speaker,
        kind: label,
        status: "failure",
        report: null,
        duration: null,
        seconds: null,
      };
      const start = performance.now();
      let timer;
      async function run() {
        if (label !== "warm") {
          await page.goto(origin + (label === "portrait" ? "/#debug" : ""));
          await page.setInputFiles("#file", file);
          await page.waitForFunction(
            () =>
              !document.querySelector("#run").disabled ||
              /failed|reload|Cannot|Choose 0|under 100/.test(
                document.querySelector("#status").textContent,
              ),
          );
          if (await page.isDisabled("#run")) throw Error();
        }
        const duration = await page
          .locator("video")
          .evaluate((v) => v.duration);
        await page.click("#run");
        await page.waitForFunction(
          () =>
            !document.querySelector("#save").disabled ||
            document
              .querySelector("#status")
              .textContent.startsWith("Analysis stopped"),
        );
        if (await page.isDisabled("#save")) {
          if ((await page.textContent("#status")).includes("timed out"))
            throw { name: "TimeoutError" };
          throw Error();
        }
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.click("#save"),
        ]);
        const report = JSON.parse(
          fs.readFileSync(await download.path(), "utf8"),
        );
        const status = classify(report);
        if (blocked || report.frames !== Math.floor(duration * 25))
          throw Error();
        if (label === "portrait" && meta.research) {
          row.cropSheet = await page.evaluate(() => {
            const sheet = document.querySelector("#crops");
            return sheet ? [sheet.width, sheet.height] : null;
          });
          if (String(row.cropSheet) !== "880," + 88 * Math.ceil(report.frames / 10)) throw Error();
        }
        return { report, status, duration };
      }
      try {
        page.setDefaultTimeout(timeout);
        Object.assign(
          row,
          await Promise.race([
            run(),
            new Promise((_, reject) => {
              timer = setTimeout(
                () => reject({ name: "TimeoutError" }),
                timeout,
              );
            }),
          ]),
        );
      } catch (e) {
        if (e?.name === "TimeoutError") row.status = "timeout";
      } finally {
        clearTimeout(timer);
        row.seconds = (performance.now() - start) / 1000;
      }
      if (!meta.research && source && row.report) row.status = "missing-model";
      if (label === "speech" && !stopped) {
        try {
          row.score = await score(source.reference, row.report?.visual);
        } catch {
          row.score = null;
          process.exitCode = 1;
        }
      }
      record(row);
      check();
      return row;
    }
    const first = await trial(kind);
    if (kind === "speech" && first.report) {
      const repeat = await trial("warm");
      if (
        repeat.report?.visual !== first.report.visual ||
        repeat.status !== first.status
      )
        process.exitCode = 1;
    }
    return first;
  } finally {
    await ctx.close();
    if (blocked) {
      meta.networkViolation = true;
      process.exitCode = 1;
    }
  }
}

try {
  fs.writeFileSync(join(out, "trials.jsonl"), "");
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2147483647)
    throw Error();
  if (!Number.isSafeInteger(repeats) || repeats < 2 || repeats > 100) throw Error();
  const inputs = manifest(process.argv[2]);
  meta.requested = inputs.length;
  for (const name of [
    "face.task",
    "blaze.tflite",
    "tokens.json",
    "lipread_ctc.int8.onnx",
  ]) {
    const path = join("web/assets", name);
    meta.hashes[name] = fs.existsSync(path)
      ? createHash("sha256").update(fs.readFileSync(path)).digest("hex")
      : null;
  }
  stage = "FFmpeg controls";
  const black = controls(tmp);
  const marker = markers(tmp);
  Object.assign(marker, variants(tmp, marker));
  meta.blackVideo = black.digest;
  stage = "Go server";
  await start();
  check();
  stage = "Chromium";
  browser = await createRequire(import.meta.url)("playwright").chromium.launch({
    executablePath: process.env.CHROMIUM,
    downloadsPath: tmp,
  });
  meta.browser = browser.version();
  stage = "browser runtime";
  meta.runtime = null;
  try {
    meta.runtime = await runtime(browser, origin, meta.research, timeout, repeats,
      () => Number(resource("memory.current")) || null);
    if (!meta.runtime.wasm || !meta.runtime.webgl2) process.exitCode = 1;
  } catch {
    console.error("Browser runtime check failed");
    process.exitCode = 1;
  }
  stage = "frame audit";
  try {
    const checks = await audit(browser, origin, marker, timeout);
    meta.frameErrors = checks.frameErrors;
    meta.mediaChecks = checks;
    if ([...checks.frameErrors, ...checks.vfrErrors].some((x) => Math.abs(x) > 1) ||
        String(checks.mirror) !== "160,96,false,true,false" ||
        String(checks.rotation) !== "96,160,false,false,true" ||
        !checks.cancelled || !checks.replaced) process.exitCode = 1;
  } catch {
    meta.frameErrors = null;
    process.exitCode = 1;
  }
  stage = "black controls";
  meta.negative = pair(
    await fixture(black.silent, "black"),
    await fixture(black.tone, "black-tone"),
    true,
  );
  if (inputs.length && !meta.research) process.exitCode = 1;
  if (!meta.negative) process.exitCode = 1;
  if (meta.research) {
    stage = "generated portrait";
    const dir = fs.mkdtempSync(join(tmp, "portrait-"));
    const png = join(dir, "drawing.png"), video = join(dir, "drawing.webm");
    const drawing = await browser.newPage();
    try {
      fs.writeFileSync(png, await drawing.evaluate(portrait), "base64");
    } finally {
      await drawing.close();
    }
    ff("-loop", "1", "-i", png, "-t", "1", "-pix_fmt", "yuv420p", "-c:v", "libvpx-vp9", video);
    const media = controls(dir, video);
    const still = await fixture(media.silent, "portrait");
    const tone = await fixture(media.tone, "portrait-tone");
    meta.portrait = {
      digest: media.digest,
      cropSheet: still.cropSheet ?? null,
      emptyBoth: still.status === "empty" && tone.status === "empty",
      audioChanged: still.report?.samples.every(s => s.rms === null) &&
        tone.report?.samples.some(s => s.rms > -90 && s.rms !== null),
    };
    if (!meta.portrait.emptyBoth || !meta.portrait.audioChanged) process.exitCode = 1;
    for (const {kind, path} of challenges(dir, media.silent, media.silent)) {
      // A cut between identical drawings has no speaker change.
      if (kind === "speaker-cut") continue;
      const row = await fixture(path, "portrait-" + kind);
      if (row.status !== "lost-face" && !(kind === "occlusion" && row.status === "flat-mouth"))
        process.exitCode = 1;
    }
  }
  let firstSpeaker;
  for (const input of inputs) {
    stage = "speech";
    await fixture(input.video, "speech", input);
    stage = "matched controls";
    try {
      const media = controls(fs.mkdtempSync(join(tmp, "pair-")), input.video);
      const a = await fixture(media.silent, "silent", input);
      const b = await fixture(media.tone, "tone", input);
      const passed = pair(a, b);
      meta.pairs.push(passed);
      if (!passed) process.exitCode = 1;
      if (process.env.CHALLENGES === "1") {
        stage = "challenges";
        const second =
          input.speaker &&
          firstSpeaker &&
          input.speaker !== firstSpeaker.speaker
            ? firstSpeaker.path
            : null;
        for (const { kind, path } of challenges(
          dirname(media.silent),
          media.silent,
          second,
        )) {
          const row = await fixture(path, kind, input);
          if (row.status !== "lost-face" &&
              !(kind === "occlusion" && row.status === "flat-mouth") &&
              !(kind === "speaker-cut" && row.status === "shot-change"))
            process.exitCode = 1;
        }
        if (input.speaker)
          firstSpeaker ??= { speaker: input.speaker, path: media.silent };
      }
    } catch {
      check();
      if (stage === "matched controls") meta.pairs.push(null);
      record({ id: input.id, kind: stage === "challenges" ? "challenge" : "pair", status: "failure" });
    }
  }
  meta.completed = true;
} catch {
  meta.interruptedAt = stage;
  console.error("Stopped at", stage);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  server?.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
  meta.cancelled = stopped;
  if (stopped) process.exitCode = 1;
  const byCondition = {};
  for (const key of [
    "frontal",
    "low-light",
    "angled",
    "compressed",
    "obscured",
    "other",
  ]) {
    const group = rows.filter(
      (r) =>
        (["frontal", "low-light", "angled", "compressed", "obscured"].includes(
          r.condition,
        )
          ? r.condition
          : "other") === key,
    );
    if (group.length) byCondition[key] = aggregate(group);
  }
  meta.byCondition = byCondition;
  const cpu = (cpuMicros() - startCPU) / ((performance.now() - startTime) * 10);
  meta.resources = {
    peakBytes: Number(resource("memory.peak")) || null,
    cpuPercentOneCore: Number.isFinite(cpu) ? cpu : null,
    memoryLimit: resource("memory.max"),
    cpuLimit: resource("cpu.max"),
  };
  const summary = { ...meta, failed: !!process.exitCode, ...aggregate(rows) };
  fs.writeFileSync(
    join(out, "aggregate.md"),
    [
      "# Veritas local benchmark",
      "",
      "    " + JSON.stringify(summary, null, 2).replaceAll("\n", "\n    "),
      "",
      "Cold includes navigation, loading and export. Warm repeats in the same page. RTF excludes scoring.",
      "Only original speech counts. Empty decodes count as deletions in both rates. Tracking uses exported frames.",
      "Null means unavailable. No successful speech pair means audio independence is unverified.",
      "Seek times are requested times. Single-face tracking cannot exclude sequential speaker changes.",
      "Predictions are hypotheses. These results describe this sample only.",
    ].join("\n"),
  );
}
