// Alignment adapted from Auto-AVSR, Copyright 2023 Imperial College London
// (Pingchuan Ma), Apache-2.0. Veritas uses four 20words_mean_face.npy
// averages, a JS similarity fit and direct Canvas sampling. See NOTICE.md.
const ref = [
  [102.074, 94.272],
  [156.361, 93.578],
  [129.004, 135.903],
  [129.313, 157.823],
];
const center = (p) =>
  [0, 1].map((k) => p.reduce((s, v) => s + v[k], 0) / p.length);
export function transform(all, i) {
  const w = Math.min(6, i, all.length - i - 1);
  const pts = all[i].map((_, k) =>
    center(all.slice(i - w, i + w + 1).map((p) => p[k])),
  );
  const [x, y] = center(pts),
    [u, v] = center(ref);
  let a = 0,
    b = 0,
    d = 0;
  pts.forEach(([X, Y], j) => {
    X -= x;
    Y -= y;
    const U = ref[j][0] - u,
      V = ref[j][1] - v;
    a += X * U + Y * V;
    b += X * V - Y * U;
    d += X * X + Y * Y;
  });
  if (d < 1) throw Error("Face too small");
  a /= d;
  b /= d;
  const [mx, my] = pts[3];
  return [a, b, -b, a, 44 - a * mx + b * my, 44 - b * mx - a * my];
}
export function decode(data, tokens) {
  let prev = -1,
    text = "";
  const n = tokens.length;
  if (!n || data.length % n) throw Error("Unexpected token dimensions");
  for (let j = 0; j < data.length; j += n) {
    let k = 0;
    for (let i = 1; i < n; i++) if (data[j + i] > data[j + k]) k = i;
    if (k !== prev && k !== 0 && k !== n - 1) text += tokens[k];
    prev = k;
  }
  return text.replaceAll("▁", " ").trim();
}
export function crop(ctx, img, t, out, index) {
  ctx.fillStyle = "black";
  ctx.resetTransform();
  ctx.fillRect(0, 0, 88, 88);
  ctx.setTransform(...t);
  ctx.drawImage(img, 0, 0);
  const p = ctx.getImageData(0, 0, 88, 88).data;
  for (let j = 0; j < p.length; j += 4)
    out[index * 7744 + j / 4] =
      ((0.299 * p[j] + 0.587 * p[j + 1] + 0.114 * p[j + 2]) / 255 - 0.421) /
      0.165;
  // An exactly flat central patch has no usable lip texture. Restrict this
  // check to identical pixels, without estimating a low-contrast threshold.
  for (let y = 38; y < 50; y++)
    for (let x = 36; x < 52; x++)
      for (let k = 0; k < 3; k++)
        if (p[(y * 88 + x) * 4 + k] !== p[(44 * 88 + 44) * 4 + k])
          return true;
  return false;
}

// One sequential session. Discard the whole WASM heap on abort or failure.
let worker, idleTimer;
export function releaseDecoder() {
  if (!worker || worker.onmessage) return;
  clearTimeout(idleTimer);
  worker.terminate();
  worker = null;
}
export function infer(input, n, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    if (worker?.onmessage) throw Error("Decoder busy");
    clearTimeout(idleTimer);
    worker ??= new Worker(new URL("./worker.mjs", import.meta.url), {
      type: "module",
    });
    const active = worker;
    let settled = false;
    const abort = () => finish(null, signal.reason);
    const timer = setTimeout(
      () => finish(null, Error("Decoder timed out")),
      120000,
    );
    function finish(value, error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      active.onmessage = active.onerror = active.onmessageerror = null;
      if (typeof value === "string") {
        idleTimer = setTimeout(releaseDecoder, 120000);
        idleTimer.unref?.();
        return resolve(value);
      }
      active.terminate();
      worker = null;
      reject(error ?? Error("Decoder failed"));
    }
    signal.addEventListener("abort", abort);
    worker.onmessage = ({ data }) => finish(data);
    worker.onerror = worker.onmessageerror = () => finish(null);
    try {
      worker.postMessage({ input, n }, [input.buffer]);
    } catch (error) {
      finish(null, error);
    }
  });
}
