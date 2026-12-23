import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("replacement interrupts pending seek and stale score, cancel clears old data", async (t) => {
  globalThis.requestAnimationFrame = fn => setImmediate(fn);
  globalThis.cancelAnimationFrame = clearImmediate;
  t.after(() => { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; });
  const dir = fs.mkdtempSync(join(tmpdir(), "veritas-ui-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ["app.mjs", "speech.mjs", "continuity.mjs", "comparison.mjs", "replay.mjs", "render.mjs", "statements.mjs", "review.mjs", "seek.mjs"])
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
        style: {}, reset() {}, querySelector() {}, replaceChildren() {},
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
  globalThis.document = { querySelector: get, querySelectorAll: () => [], getElementById: id => get("#" + id) };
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
    await new Promise(setImmediate);
    await new Promise(setImmediate);
  }
  await third;
  assert.equal(get("#text").textContent, "No single face tracked");
  const late = get("#score").onclick();
  get("#reference").oninput();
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

import { blinkMonitor, compareWindow, eyeOffset } from "../web/replay.mjs";
test("baseline skips missing values, requires disjoint windows and handles zero MAD", () => {
  const data = [1,1,null,1,1,2,3,4].map(jaw => ({jaw}));
  assert.deepEqual(compareWindow(data,0,3,7,"jaw"), {
    size:4, baselineCount:3, recentCount:4, base:1, mad:0, recent:2.5, delta:1.5,
  });
  assert.equal(compareWindow(data,0,3,6,"jaw").recent, null);
  assert.equal(compareWindow(data,0,3,7,"lid").delta, null);
  assert.equal(compareWindow(data,0,2,7,"jaw").base, null);
});

test("eye offset normalizes rotation and rejects closed, tiny and missing eyes", () => {
  const points = [[10,20],[50,20],[30,16],[30,24],[34,20]];
  const offset = eyeOffset(points,60,60,1);
  assert.ok(Math.abs(offset - 0.1) < 1e-6);
  assert.equal(eyeOffset(points.map(([x,y])=>[60-y,x]),60,60,1),offset);
  assert.equal(eyeOffset(points,60,60,0.2),null);
  assert.equal(eyeOffset(points,30,60,1),null);
  assert.equal(eyeOffset(points.map(p=>p.map(n=>n/4)),60,60,1),null);
  assert.equal(eyeOffset(null,60,60,1),null);
});

test("blink duration excludes interrupted and already closed intervals", () => {
  const samples = [0, 1, 0.2, 0.1, 0.5, 0.8, 0, null, 1, null, 0, 1].map(lid => ({lid}));
  samples.forEach(blinkMonitor());
  assert.deepEqual(samples.filter(s => s.blinkMs !== null).map(s => s.blinkMs), [120]);
  assert.equal(samples.at(-1).blinks, 3);
});

import { emptyReview, parseReview, fingerprint } from "../web/statements.mjs";
test("review import rejects broken evidence links and preserves only known fields", async () => {
  const id = await fingerprint(new Blob(["test"]));
  const book = emptyReview();
  book.clips.push({id, label:"Source", durationMs:1000, bookmarksMs:[20,60]});
  const a = {id:"a", clipId:id,startMs:0,endMs:900,source:"Quoted",status:"Reviewed",quote:"<test>"};
  book.statements.push(a,{...a,id:"b",source:"Inferred"});
  book.pairs.push({id:"p",left:"a",right:"b",note:"Review again"});
  assert.deepEqual(parseReview({...book, path:"ignored"}),book);
  for (const change of [
    b => b.statements[0].endMs = 1001,
    b => b.statements[0].source = "Certain",
    b => b.statements[0].clipId = "other",
    b => b.statements[0].id = "b",
    b => b.pairs[0].right = "a",
    b => b.pairs[0].left = "missing",
    b => b.pairs.push({...b.pairs[0],id:"new",left:"b",right:"a"}),
    b => b.clips[0].bookmarksMs = [20,20],
    b => b.clips[0].bookmarksMs = [-20],
    b => b.clips[0].durationMs = 12001,
  ]) {
    const copy = structuredClone(book);
    change(copy);
    assert.throws(() => parseReview(copy));
  }
});

import { seekSample } from "../web/seek.mjs";
test("a jump ignores stale events and aborts before a deferred paint", async t => {
  const video = {currentTime: 0.34};
  let callback;
  globalThis.requestAnimationFrame = fn => { callback = fn; return 1; };
  globalThis.cancelAnimationFrame = () => { callback = null; };
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  const controller = new AbortController();
  const pending = seekSample(video, 1.5, controller.signal);
  video.seeking = true;
  video.onseeked();
  assert.equal(callback, undefined);
  video.seeking = false;
  video.onseeked();
  assert.equal(typeof callback,"function");
  controller.abort();
  await assert.rejects(pending, {name:"AbortError"});
  assert.equal(callback, null);
  assert.equal(video.onseeked, null);
});

test("adjacent samples wait through a paint before pixels are read", async t => {
  let pending;
  globalThis.requestAnimationFrame = fn => { pending = fn; return 1; };
  globalThis.cancelAnimationFrame = () => { pending = null; };
  t.after(() => { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; });
  const video = {currentTime: 0.70};
  let ready = false;
  const seek = seekSample(video, 0.74, new AbortController().signal).then(() => {ready = true;});
  video.onseeked();
  pending();
  await Promise.resolve();
  assert.equal(ready, false);
  pending();
  await seek;
  assert.equal(ready, true);
});
