import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("replacement interrupts pending seek and stale score, cancel clears old data", async (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), "veritas-ui-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ["app.mjs", "speech.mjs", "continuity.mjs"])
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
  await open();
  respond({ ok: false, text: () => "stale" });
  await score;
  assert.equal(get("output").textContent, "");
  assert.equal(get("#coverage").textContent, "—");
  URL.revokeObjectURL(v.src);
});
