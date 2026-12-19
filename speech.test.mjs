import test from "node:test";
import assert from "node:assert/strict";
import { transform, decode } from "./web/speech.mjs";
test("CTC keeps repeats separated by blank and removes EOS", () => {
  const seq = [1, 1, 0, 1, 2, 3];
  assert.equal(
    decode(
      seq.flatMap((i) => [0, 1, 2, 3].map((j) => (i === j ? 1 : 0))),
      ["", "▁A", "B", "EOS"],
    ),
    "A AB",
  );
});
test("mouth centre stays fixed under scaling and translation", () => {
  const pts = [
    [20, 30],
    [60, 30],
    [40, 50],
    [42, 66],
  ];
  for (const s of [1, 3]) {
    const p = pts.map(([x, y]) => [x * s + 77, y * s - 53]);
    const [a, b, c, d, e, f] = transform([p], 0),
      [x, y] = p[3];
    assert.ok(Math.abs(a * x + c * y + e - 44) < 1e-6);
    assert.ok(Math.abs(b * x + d * y + f - 44) < 1e-6);
  }
});
