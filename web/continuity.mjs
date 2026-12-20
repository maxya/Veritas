// A shot boundary heuristic, not an identity check. Only six small luma
// patches are needed. No pixels or comparison scores go into the export.
const side = 32;

function difference(a, b) {
  let sum = 0, squared = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d;
    squared += d * d;
  }
  // Ignore a uniform exposure step.
  return Math.sqrt(Math.max(0, squared / a.length - (sum / a.length) ** 2));
}

export function boundary([a, b, c, d, e, f]) {
  const jump = difference(c, d);
  if (jump < 36) return false;
  const local = [difference(a, b), difference(b, c), difference(d, e), difference(e, f)];
  // Require a persistent step across three samples on each side. A single
  // flash or a continuous pan should not be mistaken for an edit.
  const baseline = local.sort((x, y) => x - y)[2];
  return jump > 3 * baseline && difference(b, e) >= 0.75 * jump &&
    difference(a, f) >= 0.75 * jump;
}

export function shotMonitor() {
  let ctx;
  const recent = [];
  return (video, groups) => {
    if (!groups) {
      recent.length = 0;
      return false;
    }
    if (!ctx) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = side;
      ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingQuality = "high";
    }
    const [x, y] = groups[0][0], [u, v] = groups[1][1];
    const width = Math.max(1, 2.2 * Math.hypot(u - x, v - y));
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(video, (x + u - width) / 2, (y + v) / 2 - width * 0.42,
      width, width, 0, 0, side, side);
    const rgba = ctx.getImageData(0, 0, side, side).data;
    const luma = new Uint8Array(side * side);
    for (let i = 0; i < luma.length; i++) {
      const j = i * 4;
      luma[i] = (77 * rgba[j] + 150 * rgba[j + 1] + 29 * rgba[j + 2]) >> 8;
    }
    recent.push(luma);
    if (recent.length > 6) recent.shift();
    return recent.length === 6 && boundary(recent);
  };
}
