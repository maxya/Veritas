import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("replacement interrupts pending seek and stale score, cancel clears old data", async (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), "veritas-ui-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ["app.mjs", "speech.mjs", "continuity.mjs", "comparison.mjs"])
    fs.copyFileSync("web/" + name, join(dir, name));
  fs.mkdirSync(join(dir, "assets"));
  fs.writeFileSync(
    join(dir, "assets/vision_bundle.mjs"),
    `
    export const FilesetResolver={forVisionTasks(){}};
    export const FaceLandmarker={createFromOptions(){return {detect(){return {faceLandmarks:[]}}}}};
  `,
  );
  const elements = new Map();
  function get(selector) {
    if (!elements.has(selector))
      elements.set(selector, {
        style: {},
        remove() {},
        addEventListener() {},
        load() {},
        pause() {},
        removeAttribute() {},
        getContext() {
          return { beginPath() {}, stroke() {}, fillRect() {} };
        },
      });
    return elements.get(selector);
  }
  const v = get("video");
  v.duration = 0.52;
  v.videoWidth = 100;
  globalThis.document = { querySelector: get, querySelectorAll: () => [] };
  let respond;
  globalThis.fetch = async (url) =>
    url === "/api/status"
      ? { json: () => ({ research: false }) }
      : new Promise((resolve) => (respond = resolve));
  await import(pathToFileURL(join(dir, "app.mjs")));
  async function open() {
    await get("#file").onchange({ target: { files: [new Blob(["mock"])] } });
    await v.onloadedmetadata();
    assert.equal(get("#run").disabled, false);
  }
  await open();
  const first = get("#run").onclick();
  await new Promise(setImmediate);
  assert.equal(typeof v.onseeked, "function");
  await open();
  await first;
  assert.equal(v.onseeked, null);
  assert.match(get("#status").textContent, /^Ready/);
  const second = get("#run").onclick();
  await new Promise(setImmediate);
  get("#cancel").onclick();
  await second;
  assert.equal(get("progress").value, 0);
  assert.equal(get("#save").disabled, true);
  const third = get("#run").onclick();
  for (let i = 0; i < 13; i++) {
    await new Promise(setImmediate);
    v.onseeked();
  }
  await third;
  assert.equal(get("#text").textContent, "No single face tracked");
  const late = get("#score").onclick();
  get("textarea").oninput();
  respond({ok: true, json: () => ({wer: 0, errors: 0, words: 3})});
  await late;
  assert.equal(get("output").textContent, "");
  const score = get("#score").onclick();
  let finishRead;
  const pending = get("#captions").onchange({ target: { files: [{size: 10, text: () => new Promise(resolve => { finishRead = resolve; })}] } });
  await open();
  respond({ ok: false, text: () => "stale" });
  finishRead("{}");
  await pending;
  assert.equal(get("#audioStatus").textContent, "");
  assert.equal(get("#captions").disabled, true);
  await score;
  assert.equal(get("output").textContent, "");
  assert.equal(get("#coverage").textContent, "—");
  URL.revokeObjectURL(v.src);
});

import { align, captions } from "../web/comparison.mjs";
import { createHash } from "node:crypto";

test("word alignment preserves both sequences and marks insertions and deletions", () => {
  assert.deepEqual(align("We’re very close.", "we're close now"), [
    ["were", "were"], ["very", null], ["close", "close"], [null, "now"],
  ]);
  assert.deepEqual(align("A blue boat", "a boat"), [["a","a"],["blue",null],["boat","boat"]]);
  assert.deepEqual(align("one two", "one and two"), [["one","one"],[null,"and"],["two","two"]]);
  assert.deepEqual(align("none", ""), [["none",null]]);
  assert.throws(() => align("word ".repeat(501), ""));
});

test("captions require a matching clip and ordered, bounded, nonempty segments", async () => {
  const clip = new Blob(["sample"]);
  const data = {
    model: "whisper.cpp tiny.en",
    clipSHA256: createHash("sha256").update("sample").digest("hex"),
    transcription: [{offsets:{from:100,to:500},text:" a "},{offsets:{from:500,to:990},text:"b"}],
  };
  const file = () => new Blob([JSON.stringify(data)]);
  const value = await captions(file(), clip, 1);
  assert.equal(value.text, "a b");
  assert.equal(value.segments[0].start, 0.1);
  await assert.rejects(captions(file(), new Blob(["other"]), 1), /different clip/);
  await assert.rejects(captions(file(), clip, 0.6));
  await assert.rejects(captions(new Blob(["x".repeat(65537)]), clip, 1));
  data.transcription[1].offsets.from = 499;
  await assert.rejects(captions(file(), clip, 1));
  data.transcription = [];
  await assert.rejects(captions(file(), clip, 1));
});
