// CPU-only fallback for environments without Chromium. No model calls.
import { transform, crop, decode } from "../web/speech.mjs";
const n = 50;
const points = Array.from({ length: n }, (_, i) => [
  [20, 30],
  [60, 30],
  [40, 50],
  [42, 66 + (i % 3)],
]);
const data = new Uint8ClampedArray(88 * 88 * 4);
const ctx = {
  resetTransform() {},
  fillRect() {},
  setTransform() {},
  drawImage() {},
  getImageData() {
    return { data };
  },
};
const input = new Float32Array(n * 7744);
const tokens = Array(5049).fill("");
const logits = new Float32Array(n * tokens.length);
function trial() {
  const start = performance.now();
  for (let i = 0; i < n; i++) crop(ctx, null, transform(points, i), input, i);
  decode(logits, tokens);
  return performance.now() - start;
}
const cold = trial();
const warm = Array.from({ length: 40 }, trial).sort((a, b) => a - b);
console.log({
  coldMs: cold,
  warmMedianMs: (warm[19] + warm[20]) / 2,
  warmP95Ms: warm[37],
});
