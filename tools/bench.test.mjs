import test from "node:test";
import assert from "node:assert/strict";
import { aggregate, pair, classify } from "./metrics.mjs";
import { infer, crop } from "../web/speech.mjs";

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
    reason: "No single face tracked",
    samples: [{ t: 0.02, rms }],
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
  assert.equal(x.byteLength, 0);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.ok(workers[0].closed);
  for (const value of ["", "words", null, "again"]) {
    const p = infer(new Float32Array(7744), 1, new AbortController().signal);
    workers.at(-1).onmessage({ data: value });
    if (value === null) await assert.rejects(p);
    else assert.equal(await p, value);
  }
  assert.equal(workers.length, 3);
  assert.ok(workers[1].closed);
});
