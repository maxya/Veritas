import test from "node:test";
import assert from "node:assert/strict";
import { aggregate, pair, classify } from "./metrics.mjs";
import { boundary } from "../web/continuity.mjs";
import { infer, crop, releaseDecoder } from "../web/speech.mjs";

test("weighted WER includes all deletions and counts originals once", () => {
  const row = (status, errors, words) => ({
    kind: "speech",
    status,
    score: { errors, words },
  });
  const a = aggregate([
    row("success", 1, 9),
    row("empty", 1, 1),
    row("lost-face", 2, 2),
    row("timeout", 3, 3),
    row("failure", 1, 1),
    { ...row("success", 0, 100), kind: "tone" },
  ]);
  assert.equal(a.endToEndWER.rate, 8 / 16);
  assert.equal(a.decodedWER.rate, 2 / 10);
  assert.equal(a.nonemptyCoverage.rate, 1 / 5);
  assert.equal(a.abstentions, 1);
  assert.equal(a.successfulPredictions, 1);
  assert.equal(a.referenceWords, 16);
  assert.equal(aggregate([{ kind: "speech" }]).referenceWords, null);
  assert.equal(a.timeouts, 1);
  assert.equal(a.failures, 1);
  assert.equal(aggregate([]).decodedWER.rate, null);
  assert.equal(aggregate([{ kind: "speech" }]).endToEndWER, null);
});

function trial(visual, rms, tracked = 1) {
  const report = {
    fps: 25,
    version: 1,
    frames: 1,
    tracked,
    visual,
    truthfulness: "undetermined",
    blinkEvents: 0,
    reason: visual === null ? "No single face tracked" : visual ? "" : "Decoder returned no words",
    samples: [{ t: 0.02, rms, blinks: 0, ...(tracked ? {lid: 1, jaw: 0, iris: 3} : {}) }],
  };
  return { report, status: classify(report) };
}
test("require actual words and changed audio for positive pairs", () => {
  const a = trial("test", null);
  assert.ok(pair(a, trial("test", -21)));
  assert.ok(!pair(a, trial("other", -21)));
  assert.ok(!pair(a, a));
  for (const v of [null, ""]) assert.ok(!pair(trial(v, null), trial(v, -21)));
  assert.ok(pair(trial(null, null, 0), trial(null, -21, 0), true));
  assert.throws(() =>
    classify({
      ...a.report,
      frames: 2,
      samples: [...a.report.samples, ...a.report.samples],
    }),
  );
});
test("RTF uses median and nearest rank p95", () => {
  const rows = [1, 2, 3, 8].map((seconds) => ({
    ...trial("x", null),
    kind: "speech",
    seconds,
    duration: 2,
  }));
  assert.equal(aggregate(rows).cold.medianRTF, 1.25);
  assert.equal(aggregate(rows).cold.p95RTF, 4);
});
test("generated black and white crops normalize into separate tensor frames", () => {
  const x = new Float32Array(2 * 7744);
  for (const i of [0, 1]) {
    const data = new Uint8Array(7744 * 4).fill(255 * i);
    crop(
      {
        resetTransform() {},
        fillRect() {},
        setTransform() {},
        drawImage() {},
        getImageData() {
          return { data };
        },
      },
      null,
      [],
      x,
      i,
    );
    assert.ok(
      x
        .subarray(i * 7744, (i + 1) * 7744)
        .every((v) => Math.abs(v - (i - 0.421) / 0.165) < 1e-6),
    );
  }
});
test("worker abort, transfer, reuse, error and recovery", async (t) => {
  const workers = [];
  const original = globalThis.Worker;
  globalThis.Worker = class {
    constructor() {
      workers.push(this);
    }
    postMessage(msg, transfer) {
      structuredClone(msg, { transfer });
    }
    terminate() {
      this.closed = true;
    }
  };
  t.after(() => {
    globalThis.Worker = original;
  });
  const controller = new AbortController();
  const x = new Float32Array(7744);
  const pending = infer(x, 1, controller.signal);
  const stale = workers[0].onmessage;
  await assert.rejects(infer(new Float32Array(7744), 1, controller.signal), /busy/);
  assert.equal(x.byteLength, 0);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.ok(workers[0].closed);
  for (const value of ["", "words", null, "again"]) {
    const p = infer(new Float32Array(7744), 1, new AbortController().signal);
    stale({ data: "old" });
    workers.at(-1).onmessage({ data: value });
    if (value === null) await assert.rejects(p);
    else assert.equal(await p, value);
  }
  assert.equal(workers.length, 3);
  assert.ok(workers[1].closed);
  releaseDecoder();
  assert.ok(workers[2].closed);
  const next = infer(new Float32Array(7744), 1, new AbortController().signal);
  releaseDecoder();
  assert.equal(workers[3].closed, undefined);
  workers[3].onmessage({data: ""});
  await next;
  releaseDecoder();
});

test("reject contradictory and incomplete exports", () => {
  const { report } = trial("word", null);
  for (const patch of [
    { reason: "Visual inference failed" },
    { blinkEvents: 1 },
    { truthfulness: 1 },
    { samples: [{ t: 0.02, rms: null, blinks: 0 }] },
    { samples: [{ ...report.samples[0], jaw: null }] },
  ]) assert.throws(() => classify({ ...report, ...patch }));
  const failed = { ...report, visual: null, reason: "Visual inference failed" };
  assert.equal(classify(failed), "failure");
  assert.ok(!pair({report: failed, status: "failure"},
    {report: {...failed, samples: [{...failed.samples[0], rms: -21}]}, status: "failure"}));
});

test("flat central mask abstains even when both detectors track", () => {
  const data = new Uint8ClampedArray(7744 * 4);
  data[0] = 180;
  const ctx = {
    resetTransform() {}, fillRect() {}, setTransform() {}, drawImage() {},
    getImageData() { return { data }; },
  };
  const input = new Float32Array(7744);
  assert.equal(crop(ctx, null, [], input, 0), false);
  data[(44 * 88 + 44) * 4] = 1;
  assert.equal(crop(ctx, null, [], input, 0), true);
  const report = { ...trial(null, null).report, reason: "Mouth region has no visible detail" };
  const status = classify(report);
  assert.equal(status, "flat-mouth");
  assert.equal(aggregate([{kind: "speech", report, status}]).abstentions, 1);
});

test("persistent edit triggers abstention, exposure and gradual motion do not", () => {
  const a = [30, 140, 60, 30], b = [140, 30, 30, 60];
  assert.ok(boundary([a, a, a, b, b, b]));
  const small = [60, 110, 90, 0];
  assert.ok(!boundary([a, a, a, small, small, small]));
  assert.ok(!boundary([a, a, a, b, a, a]));
  const brighter = a.map(x => x + 80);
  assert.ok(!boundary([a, a, a, brighter, brighter, brighter]));
  assert.ok(!boundary([0,1,2,3,4,5].map(i => [i*40, 240-i*40, 50, 50])));
  const report = { ...trial(null, null).report, cutSeconds: 0.02,
    reason: "Possible shot change at 0.02 s. Split the clip and retry." };
  const status = classify(report);
  assert.equal(status, "shot-change");
  const result = aggregate([{kind: "speech", report, status, score:{errors:2,words:2}}]);
  assert.equal(result.abstentions, 1);
  assert.equal(result.endToEndWER.rate, 1);
  assert.equal(result.decodedWER.rate, null);
  assert.throws(() => classify({...report, cutSeconds: null}));
});
