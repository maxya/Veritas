import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { controls, challenges, markers, ff } from "./media.mjs";

test("FFmpeg generates matched video, silent and 500 Hz tracks and ordered markers", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "veritas-media-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { silent, tone, digest } = controls(dir);
  assert.throws(() => ff("-i", silent, "-map", "0:a", "-f", "null", "-"));
  const pcm = ff("-i", tone, "-map", "0:a", "-ar", "16000", "-f", "s16le", "-");
  let crossings = 0,
    energy = 0;
  for (let i = 0; i < pcm.length; i += 2) {
    const x = pcm.readInt16LE(i);
    if (i && x > 0 && pcm.readInt16LE(i - 2) <= 0) crossings++;
    energy += (x / 32768) ** 2;
  }
  const seconds = pcm.length / 32000;
  const hz = crossings / seconds,
    db = 10 * Math.log10(energy / (pcm.length / 2));
  t.diagnostic(JSON.stringify({ seconds, hz, db, digest }));
  assert.ok(Math.abs(hz - 500) < 2 && db > -30 && db < -15);
  assert.equal(controls(mkdtempSync(join(dir, "copy-")), tone).digest, digest);
  assert.equal(challenges(dir, silent, silent).length, 4);
  const { reference } = markers(dir);
  assert.equal(reference.length, 50);
});
