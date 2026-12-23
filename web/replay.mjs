const median = (values) => {
  const a = [...values].sort((a, b) => a - b);
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
};

export function compareWindow(frames, start, end, index, key) {
  const size = end - start + 1;
  const read = (last) => frames.slice(last - size + 1, last + 1)
    .map(f => f[key]).filter(Number.isFinite);
  const a = read(end);
  const b = index - size >= end ? read(index) : [];
  const base = a.length >= 3 ? median(a) : null;
  const mad = base === null ? null : median(a.map(x => Math.abs(x - base)));
  const recent = b.length >= 3 ? median(b) : null;
  return { size, baselineCount: a.length, recentCount: b.length, base, mad, recent,
    delta: base === null || recent === null ? null : recent - base };
}

// Project the iris center onto the eye's own corner axis. Reject closed,
// very small, off-image or geometrically implausible observations.
export function eyeOffset(points, width, height, lid) {
  if (!points || !(lid >= 0.65) ||
      points.some(([x,y]) => !(x >= 0 && x < width && y >= 0 && y < height))) return null;
  const [[x,y], [u,v], upper, lower, [cx,cy]] = points;
  const dx = u - x, dy = v - y, span = Math.hypot(dx, dy);
  const gap = Math.hypot(upper[0] - lower[0], upper[1] - lower[1]);
  if (span < 18 || gap < 3 || gap < span * 0.1) return null;
  const offset = ((cx - x) * dx + (cy - y) * dy) / (span * span) - 0.5;
  return Math.abs(offset) <= 0.5 ? offset : null;
}

export function eyeTrace(canvas, frames, index) {
  canvas.width = 800;
  canvas.height = 110;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#354b5d";
  ctx.fillRect(0, 54, 800, 2);
  for (const [key, color] of [["leftOffset", "#62e4cc"], ["rightOffset", "#f5c168"]]) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    let gap = true;
    for (let i = Math.max(0, index - 49); i <= index; i++) {
      const value = frames[i][key];
      if (value == null) { gap = true; continue; }
      ctx[gap ? "moveTo" : "lineTo"](798 - (index - i) * 16, 55 - value * 104);
      gap = false;
    }
    ctx.stroke();
  }
}

// Keep the original hysteresis count. Duration needs a visible sample
// before closure and uninterrupted tracking through reopening.
export function blinkMonitor() {
  let count = 0, start = null, previous = null;
  return (sample, index) => {
    sample.blinkMs = null;
    if (sample.lid == null) start = null;
    else if (sample.lid < 0.35 && start === null)
      start = { index, observed: previous != null };
    else if (start !== null && sample.lid > 0.65) {
      if (start.observed) sample.blinkMs = (index - start.index) * 40;
      start = null;
      count++;
    }
    previous = sample.lid;
    sample.blinks = count;
  };
}
