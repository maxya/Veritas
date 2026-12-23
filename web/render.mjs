// Small single-track WebM writer. One cluster per keyframe, 1 ms time base.
// Compose immutable blobs so the full video is never copied per frame.
function bytes(n) {
  const a = [];
  do {
    a.unshift(n & 255);
    n = Math.floor(n / 256);
  } while (n);
  return new Uint8Array(a);
}

function element(id, ...parts) {
  const data = new Blob(parts.map(p => typeof p === "number" ? bytes(p) : p));
  let marker = 128;
  while (data.size >= marker - 1) marker *= 128;
  return new Blob([bytes(id), bytes(marker + data.size), data]);
}

function webm(blocks, width, height) {
  const e = element;
  const header = e(0x1a45dfa3, e(0x4286, 1), e(0x42f7, 1), e(0x42f2, 4),
    e(0x42f3, 8), e(0x4282, "webm"), e(0x4287, 2), e(0x4285, 2));
  const duration = new DataView(new ArrayBuffer(8));
  duration.setFloat64(0, blocks.length * 40);
  const info = e(0x1549a966, e(0x2ad7b1, 1000000), e(0x4489, duration),
    e(0x4d80, "Veritas"), e(0x5741, "Veritas"));
  const tracks = e(0x1654ae6b, e(0xae, e(0xd7, 1), e(0x73c5, 1), e(0x83, 1),
    e(0x86, "V_VP8"), e(0x23e383, 40000000), e(0xe0, e(0xb0, width), e(0xba, height),
      e(0x55b0, e(0x55b9, 2), e(0x55b1, 6)))));
  const clusters = [], cues = [];
  let offset = info.size + tracks.size;
  for (let i = 0; i < blocks.length;) {
    const start = i;
    const parts = [e(0xe7, i * 40)];
    do {
      const {key, data} = blocks[i];
      const ms = (i - start) * 40;
      parts.push(e(0xa3, new Uint8Array([0x81, ms >> 8, ms & 255, key ? 128 : 0]), data));
      i++;
    } while (i < blocks.length && !blocks[i].key);
    const cluster = e(0x1f43b675, ...parts);
    cues.push(e(0xbb, e(0xb3, start * 40), e(0xb7, e(0xf7, 1), e(0xf1, offset))));
    clusters.push(cluster);
    offset += cluster.size;
  }
  return new Blob([header, e(0x18538067, info, tracks, ...clusters, e(0x1c53bb6b, ...cues))],
    {type: "video/webm"});
}

function compose(canvas, video, report, index) {
  const {width, height} = canvas, tall = width < height;
  const ctx = canvas.getContext("2d");
  const mint = "#62e4cc", gold = "#f5c168";
  function box(x, y, w, h, color = "#101e2b") {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function label(text, x, y, size, color = "#eef6fa") {
    ctx.font = "bold " + size + "px sans-serif";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }
  box(0, 0, width, height, "#080f17");
  label("VERITAS", 42, 68, 44, mint);
  label(((index + 0.5) / 25).toFixed(2) + " s", 294, 68, 40);
  label(report.tracked + " / " + report.frames + " tracked", width - 398, 68, 36, mint);
  box(42, 93, width - 84, 4, "#253749");
  box(42, 93, (width - 84) * (index + 1) / report.frames, 4, mint);
  const w = tall ? 996 : 1010, h = tall ? 736 : 652;
  const scale = Math.min(w / video.videoWidth, h / video.videoHeight);
  const sw = video.videoWidth * scale, sh = video.videoHeight * scale;
  box(42, 122, w, h, "#03070a");
  ctx.drawImage(video, 42 + (w - sw) / 2, 122 + (h - sh) / 2, sw, sh);
  const y = tall ? 884 : 796, cw = (w - 24) / 3;
  ["left", "right", "mouth"].forEach((id, i) => {
    const x = 42 + i * (cw + 12);
    box(x, y, cw, cw / 2);
    ctx.drawImage(document.getElementById(id), x, y, cw, cw / 2);
    label(["Screen left", "Screen right", "Mouth"][i], x, y + cw / 2 + 42, 32);
  });
  const x = tall ? 42 : 1092, top = tall ? 1148 : 162, span = width - x - 42;
  label("EXPERIMENTAL  /  VIDEO ONLY", x, top, 36, gold);
  const caption = report.visual || report.reason;
  let line = "", row = 0;
  ctx.font = "bold 42px sans-serif";
  for (const word of caption.split(/\s+/)) {
    if (line && ctx.measureText(line + " " + word).width > span) {
      if (row === 2) { line += "…"; break; }
      ctx.fillText(line, x, top + 64 + 52 * row++, span);
      line = "";
    }
    line += (line ? " " : "") + word;
    ctx.fillStyle = "#eef6fa";
  }
  ctx.fillText(line, x, top + 64 + 52 * row, span);
  ["lids", "jaws", "audio"].forEach((id, i) => {
    const sy = top + (tall ? 245 + i * 166 : 282 + i * 202);
    label(["Lid openness · proxy", "Jaw open", "Audio level · RMS"][i], x, sy, 33, i === 2 ? gold : mint);
    box(x, sy + 18, span, 92);
    ctx.drawImage(document.getElementById(id), x, sy + 18, span, 92);
  });
}

export async function render(video, report, portrait, sample, signal) {
  if (!globalThis.VideoEncoder) throw Error("This browser lacks WebCodecs.");
  const canvas = document.createElement("canvas");
  const width = canvas.width = portrait ? 1080 : 1920;
  const height = canvas.height = portrait ? 1920 : 1080;
  const config = {codec: "vp8", width, height, framerate: 25, bitrate: 5000000,
    hardwareAcceleration: "prefer-software", latencyMode: "quality"};
  if (!(await VideoEncoder.isConfigSupported(config)).supported)
    throw Error("Software VP8 encoding is unavailable.");
  signal.throwIfAborted();
  const blocks = [];
  let failure;
  const encoder = new VideoEncoder({
    output(chunk) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      blocks.push({key: chunk.type === "key", time: chunk.timestamp, data});
    },
    error(e) { failure = e; },
  });
  const close = () => { if (encoder.state !== "closed") encoder.close(); };
  signal.addEventListener("abort", close);
  try {
    encoder.configure(config);
    for (let i = 0; i < report.frames; i++) {
      signal.throwIfAborted();
      if (failure) throw failure;
      await sample(i);
      signal.throwIfAborted();
      compose(canvas, video, report, i);
      const frame = new VideoFrame(canvas, {timestamp: i * 40000, duration: 40000});
      try { encoder.encode(frame, {keyFrame: i % 25 === 0}); }
      finally { frame.close(); }
      if (encoder.encodeQueueSize >= 4) await encoder.flush();
    }
    await encoder.flush();
    if (failure || blocks.length !== report.frames || !blocks[0]?.key ||
        blocks.some((b, i) => b.time !== i * 40000)) throw Error("Incomplete video output.");
    return webm(blocks, width, height);
  } finally {
    signal.removeEventListener("abort", close);
    close();
  }
}
