import { seekSample } from "./seek.mjs";
import { setupReview } from "./review.mjs";
import { blinkMonitor, compareWindow, eyeOffset, eyeTrace } from "./replay.mjs";
import { render } from "./render.mjs";
import { align, captions } from "./comparison.mjs";
import { shotMonitor } from "./continuity.mjs";
import { transform, crop, infer, releaseDecoder } from "./speech.mjs";
const $ = (q) => document.querySelector(q),
  v = $("video"),
  msg = (s) => ($("#status").textContent = s),
  fmt = (x) => (x == null ? "—" : Math.round(x * 100) + "%");
let face,
  blaze,
  clip,
  frames = [],
  result,
  research = false,
  busy = false;
const fps = 25;
async function setup() {
  research = (await (await fetch("/api/status")).json()).research;
  $("#model").textContent = research
    ? "Auto-AVSR · experimental English · research use"
    : "Motion only · see README for research model setup.";
  const { FaceLandmarker, FaceDetector, FilesetResolver } =
    await import("./assets/vision_bundle.mjs");
  const wasm = await FilesetResolver.forVisionTasks("/assets/wasm");
  face = await FaceLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: "/assets/face.task" },
    numFaces: 2,
    outputFaceBlendshapes: true,
  });
  if (research)
    blaze = await FaceDetector.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: "/assets/blaze.tflite" },
    });
}
const ready = setup()
  .then(() => true)
  .catch((e) => {
    console.error(e);
    msg("Model load failed. Check model setup in README and reload.");
    return false;
  });
const seek = (time, signal) => seekSample(v, time, signal);
let job = new AbortController(),
  generation = 0;
let rendering, baseStart, baseEnd;
const marks = new Set();
function clear() {
  rendering?.abort();
  rendering = null;
  marks.clear();
  baseStart = baseEnd = null;
  $("#marks").textContent = "";
  $("#replay").hidden = true;
  $("#replay").disabled = false;
  job.abort();
  job = new AbortController();
  generation++;
  busy = false;
  v.controls = true;
  $("#cancel").disabled = true;
  $("#crops")?.remove();
  for (const id of ["blinks", "iris", "lid", "jaw", "level", "time"])
    $("#" + id).textContent = "—";
  frames = [];
  result = null;
  resetCaptions();
  $("#captions").disabled = true;
  $("#referenceDiff").textContent = "";
  $("#save").disabled = $("#score").disabled = true;
  $("output").textContent = $("#reference").value = "";
  $("#text").textContent = "Awaiting analysis";
  $("#coverage").textContent = "—";
  $("progress").value = 0;
  for (const c of document.querySelectorAll("canvas")) c.width = c.width;
}
$("#open").onclick = () => $("#file").click();
$("#file").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  e.target.value = "";
  v.pause();
  clear();
  releaseDecoder();
  const id = generation;
  v.onerror = v.onloadedmetadata = null;
  $("#run").disabled = true;
  URL.revokeObjectURL(v.src);
  v.removeAttribute("src");
  v.load();
  clip = null;
  review.detach();
  $("#empty").style.display = "grid";
  if (f.size > 100 * 1024 * 1024) return msg("Choose a file under 100 MiB.");
  v.onerror = () => msg("Cannot decode this video. Try WebM.");
  v.onloadedmetadata = async () => {
    if (!(v.duration >= 0.5 && v.duration <= 12 && v.videoWidth))
      return msg("Choose 0.5–12 seconds of seekable video.");
    $("#empty").style.display = "none";
    msg("Loading local models…");
    const loaded = await ready;
    if (id !== generation) return;
    if (!loaded) return msg("Check model setup in README and reload.");
    {
      clip = f;
      review.updateControls();
      msg(
        "Ready · " +
          v.videoWidth +
          " × " +
          v.videoHeight +
          " · " +
          v.duration.toFixed(2) +
          " seconds",
      );
      $("#run").disabled = false;
    }
  };
  v.src = URL.createObjectURL(f);
};
async function levels(n) {
  try {
    const buf = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
      await clip.arrayBuffer(),
    );
    const s = buf.getChannelData(0);
    return Array.from({ length: n }, (_, i) => {
      const a = s.subarray(i * 640, i * 640 + 640);
      if (!a.length) return null;
      let sum = 0;
      for (const x of a) sum += x * x;
      return Math.max(-90, 10 * Math.log10(sum / a.length));
    });
  } catch {
    return [];
  }
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function sample(t, rms) {
  const r = face.detect(v),
    f = { t, rms: rms ?? null, leftOffset: null, rightOffset: null };
  if (r.faceLandmarks.length !== 1) return f;
  const pts = r.faceLandmarks[0].map((p) => [
    p.x * v.videoWidth,
    p.y * v.videoHeight,
  ]);
  const scores = Object.fromEntries(
    r.faceBlendshapes[0].categories.map((c) => [c.categoryName, c.score]),
  );
  f.lid = 1 - (scores.eyeBlinkLeft + scores.eyeBlinkRight) / 2;
  f.jaw = scores.jawOpen;
  f.iris = (dist(pts[469], pts[471]) + dist(pts[474], pts[476])) / 2;
  f.groups = [
    [33, 133, 159, 145, 468, 469, 470, 471, 472],
    [362, 263, 386, 374, 473, 474, 475, 476, 477],
    [61, 291, 13, 14, 0, 17],
  ].map((ids) => ids.map((j) => pts[j]));
  f.leftOffset = eyeOffset(f.groups[0], v.videoWidth, v.videoHeight, 1 - scores.eyeBlinkRight);
  f.rightOffset = eyeOffset(f.groups[1], v.videoWidth, v.videoHeight, 1 - scores.eyeBlinkLeft);
  if (blaze) {
    const det = blaze.detect(v).detections;
    if (det.length === 1)
      f.keys = det[0].keypoints
        .slice(0, 4)
        .map((p) => [p.x * v.videoWidth, p.y * v.videoHeight]);
  }
  return f;
}
$("#run").onclick = async () => {
  if (!clip || busy) return;
  clear();
  const id = generation,
    { signal } = job;
  busy = true;
  review.updateControls();
  $("#cancel").disabled = false;
  v.pause();
  v.controls = false;
  $("#run").disabled = true;
  const n = Math.floor(v.duration * fps),
    pr = $("progress");
  try {
    const sound = await levels(n);
    signal.throwIfAborted();
    const monitor = shotMonitor();
    let cut = null;
    const blink = blinkMonitor();
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / fps;
      await seek(t, signal);
      signal.throwIfAborted();
      const f = sample(t, sound[i]);
      if (research && cut === null && monitor(v, f.groups)) cut = (i - 2) / fps;
      blink(f, i);
      frames.push(f);
      pr.value = ((i + 1) / n) * (research ? 0.48 : 1);
      msg("Tracking face · " + (i + 1) + " / " + n);
    }
    const good = frames.filter((f) => f.groups).length;
    $("#coverage").textContent = good + " / " + n + " FRAMES";
    result = {
      version: 1,
      fps,
      frames: n,
      tracked: good,
      blinkEvents: frames.at(-1).blinks,
      visual: null,
      reason: "Speech model absent",
      truthfulness: "undetermined",
    };
    if (!good) result.reason = "No single face tracked";
    else if (research) {
      if (frames.some((f) => !f.keys))
        result.reason = "Face lost or multiple faces. Trim to a clear segment.";
      else if (cut !== null) {
        result.cutSeconds = cut;
        result.reason = "Possible shot change at " + cut.toFixed(2) + " s. Split the clip and retry.";
      } else {
        const ctx = Object.assign(document.createElement("canvas"), {
          width: 88,
          height: 88,
        }).getContext("2d", { willReadFrequently: true });
        const sheet =
          location.hash === "#debug" &&
          Object.assign(document.createElement("canvas"), {
            id: "crops",
            width: 880,
            height: 88 * Math.ceil(n / 10),
          });
        if (sheet) document.querySelector("main").append(sheet);
        const keys = frames.map((f) => f.keys),
          x = new Float32Array(n * 7744);
        let usable = true;
        for (let i = 0; i < n; i++) {
          await seek(frames[i].t, signal);
          signal.throwIfAborted();
          if (!crop(ctx, v, transform(keys, i), x, i)) {
            usable = false;
            result.reason = "Mouth region has no visible detail";
            if (sheet) sheet.remove();
            break;
          }
          if (sheet)
            sheet
              .getContext("2d")
              .drawImage(ctx.canvas, (i % 10) * 88, Math.floor(i / 10) * 88);
          pr.value = 0.48 + (0.42 * (i + 1)) / n;
          msg("Aligning lips · " + (i + 1) + " / " + n);
        }
        if (usable) {
          msg("Decoding visual speech locally…");
          const visual = await infer(x, n, signal);
          signal.throwIfAborted();
          result.visual = visual;
          result.reason = result.visual ? "" : "Decoder returned no words";
        }
      }
    }
    pr.value = 1;
    msg(
      "Complete · " +
        (sound.length ? "Audio trace available" : "Audio unavailable") +
        " · inspect the traces below.",
    );
  } catch (e) {
    if (id !== generation) return;
    console.error(e);
    msg("Analysis stopped · " + e.message);
    if (result)
      result.reason = e.message.includes("timed out")
        ? "Visual inference timed out"
        : "Visual inference failed";
  } finally {
    if (id !== generation) return;
    $("#cancel").disabled = true;
    if (result) {
      $("#text").textContent = result.visual || result.reason;
      $("#save").disabled = false;
      $("#captions").disabled = false;
      $("#score").disabled = result.visual === null;
      $("#replay").hidden = false;
      $("#scrub").max = frames.length - 1;
    }
    busy = false;
    review.updateControls();
    review.syncMarks(true);
    v.controls = true;
    $("#file").disabled = $("#run").disabled = false;
    v.currentTime = 0;
    paint();
  }
};
$("#cancel").onclick = () => {
  if (rendering) return rendering.abort();
  clear();
  $("#run").disabled = !clip;
  review.updateControls();
  msg("Analysis cancelled");
};
function paint(override) {
  if (busy && !Number.isInteger(override)) return;
  const idx = Number.isInteger(override) ? override : playhead(),
    f = frames[idx];
  if (f && result) updateReplay(idx);
  $("#time").textContent = v.currentTime.toFixed(2) + " s";
  $("#blinks").textContent = f?.groups ? f.blinks : "—";
  $("#iris").textContent = f?.iris ? f.iris.toFixed(1) + " px" : "—";
  $("#lid").textContent = fmt(f?.lid);
  $("#jaw").textContent = fmt(f?.jaw);
  $("#level").textContent = f?.rms == null ? "—" : f.rms.toFixed(1) + " dBFS";
  const c = $("#overlay");
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  const g = c.getContext("2d");
  ["left", "right", "mouth"].forEach((id, i) => {
    const box = $("#" + id);
    box.width = 360;
    box.height = 180;
    const p = f?.groups?.[i];
    if (!p) return;
    const ctx = box.getContext("2d"),
      [x, y] =
        i === 2 ? [(p[2][0] + p[3][0]) / 2, (p[2][1] + p[3][1]) / 2] : p[4],
      w = dist(p[0], p[1]) * 1.85;
    ctx.drawImage(v, x - w / 2, y - w / 4, w, w / 2, 0, 0, 360, 180);
    ctx.strokeStyle = "#80ffe2";
    ctx.beginPath();
    ctx.arc(180, 90, i < 2 ? (dist(p[5], p[7]) * 180) / w : 70, 0, Math.PI * 2);
    ctx.stroke();
    g.fillStyle = "#6cf3df";
    for (const [a, b] of p) {
      g.beginPath();
      g.arc(a, b, c.width / 360, 0, Math.PI * 2);
      g.fill();
    }
  });
  for (const [id, k] of [
    ["lids", "lid"],
    ["jaws", "jaw"],
    ["audio", "rms"],
  ]) {
    const el = $("#" + id);
    el.width = 800;
    el.height = 96;
    const h = el.getContext("2d");
    h.strokeStyle = k === "rms" ? "#f5c168" : "#60dfc9";
    h.lineWidth = 3;
    h.beginPath();
    let start = true;
    frames.forEach((s, j) => {
      if (s[k] == null) {
        start = true;
        return;
      }
      h[start ? "moveTo" : "lineTo"](
        (800 * j) / frames.length,
        90 - 82 * (k === "rms" ? 1 + s[k] / 90 : s[k]),
      );
      start = false;
    });
    h.stroke();
    h.fillStyle = "white";
    if (f) h.fillRect((idx / frames.length) * 800, 0, 2, 96);
  }
}
v.onseeked = null;
v.addEventListener("seeked", paint);
v.addEventListener("loadeddata", paint);
v.onplay = () => {
  if (busy) return v.pause();
  function tick() {
    paint();
    if (!v.paused) requestAnimationFrame(tick);
  }
  tick();
};
document.querySelectorAll(".plot").forEach(
  (el) =>
    (el.onclick = (e) => {
      if (!busy && frames.length)
        goTo(Math.floor(frames.length * e.offsetX / el.clientWidth));
    }),
);
let scoreRevision = 0;
function invalidateScore() {
  scoreRevision++;
  $("#referenceDiff").textContent = "";
  if (result) delete result.score;
  $("output").textContent = "";
}
$("#reference").oninput = invalidateScore;
$("#score").onclick = async () => {
  invalidateScore();
  const revision = scoreRevision;
  const current = result;
  const valid = () => revision === scoreRevision && current === result;
  const { signal } = job;
  try {
    const r = await fetch("/api/score", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reference: $("#reference").value,
        hypothesis: result.visual,
      }),
    });
    if (!r.ok) {
      const error = await r.text();
      if (valid()) $("output").textContent = error;
      return;
    }
    const s = await r.json();
    if (!valid()) return;
    result.score = s;
    showDiff($("#referenceDiff"), "Reference", $("#reference").value, result.visual);
    $("output").textContent =
      fmt(s.wer) + " WER · " + s.errors + " / " + s.words;
  } catch {
    if (valid()) $("output").textContent = "Scoring unavailable";
  }
};
$("#save").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify({
          ...result,
          bookmarksMs: sortedMarks().map(i => i * 40 + 20),
          baseline: baseEnd == null ? null : {startMs: baseStart * 40, endMs: (baseEnd + 1) * 40},
          samples: frames.map(({ groups, keys, ...s }) => s),
        }),
      ],
      { type: "application/json" },
    ),
  );
  a.download = "veritas.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
};

// Render labels and gaps even without color. Raw captions are never HTML.
function showDiff(target, label, source, visual) {
  const pairs = align(source, visual);
  const note = document.createElement("p");
  note.textContent = label + " above · Video below · Dash means a missing word";
  target.append(note);
  const list = document.createElement("div");
  list.className = "pairs";
  for (const [a, b] of pairs) {
    const pair = document.createElement("div");
    if (a !== b) pair.className = "different";
    pair.textContent = (a ?? "—") + "\n" + (b ?? "—");
    list.append(pair);
  }
  target.append(list);
}

let captionRevision = 0;
function resetCaptions() {
  captionRevision++;
  $("#captions").value = "";
  for (const id of ["audioStatus", "segments", "audioDiff"])
    $("#" + id).textContent = "";
}
$("#captions").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file || !result || busy) return;
  resetCaptions();
  const revision = captionRevision;
  const status = $("#audioStatus");
  status.textContent = "Checking clip…";
  try {
    const {segments, text} = await captions(file, clip, v.duration);
    if (revision !== captionRevision) return;
    status.textContent = "Whisper tiny.en · Unverified audio · Select a segment to replay";
    for (const segment of segments) {
      const button = document.createElement("button");
      button.textContent = segment.start.toFixed(2) + " s · " + segment.text;
      button.onclick = () => {
        if (revision !== captionRevision || busy) return;
        v.currentTime = segment.start;
        v.play().catch(() => {});
      };
      $("#segments").append(button);
    }
    if (result.visual?.trim()) showDiff($("#audioDiff"), "Audio", text, result.visual);
    else $("#audioDiff").textContent = "No visual words to compare.";
  } catch (e) {
    if (revision === captionRevision) status.textContent = e.message;
  }
};

function playhead() {
  return Math.min(frames.length - 1, Math.floor(v.currentTime * fps));
}
function goTo(index) {
  if (busy || !frames.length) return;
  v.pause();
  v.currentTime = frames[Math.max(0, Math.min(frames.length - 1, index))].t;
}
$("#scrub").oninput = e => goTo(Number(e.target.value));
$("#prev").onclick = () => goTo(playhead() - 1);
$("#next").onclick = () => goTo(playhead() + 1);
const sortedMarks = () => [...marks].sort((a, b) => a - b);
const stamp = i => frames[i].t.toFixed(2) + " s";
function listMarks() {
  const list = $("#marks");
  list.textContent = "";
  for (const i of sortedMarks()) {
    const group = document.createElement("div");
    const jump = document.createElement("button");
    jump.textContent = stamp(i);
    jump.onclick = () => goTo(i);
    const remove = document.createElement("button");
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Remove bookmark at " + stamp(i));
    remove.onclick = () => {
      marks.delete(i);
      review.syncMarks();
      listMarks();
      updateReplay(playhead());
    };
    group.append(jump, remove);
    list.append(group);
  }
}
$("#mark").onclick = () => {
  if (busy) return;
  const i = playhead();
  marks.add(i);
  review.syncMarks();
  listMarks();
  updateReplay(i);
};
$("#startBase").onclick = () => {
  baseStart = playhead();
  baseEnd = null;
  updateReplay(baseStart);
};
$("#endBase").onclick = () => {
  baseEnd = playhead();
  updateReplay(baseEnd);
};
$("#clearBase").onclick = () => {
  baseStart = baseEnd = null;
  updateReplay(playhead());
};

function updateReplay(i) {
  const f = frames[i];
  $("#sampleIndex").textContent = "Sample " + (i + 1) + " / " + frames.length;
  $("#scrub").value = i;
  $("#scrub").ariaValueText = [stamp(i), "lid " + fmt(f.lid), "jaw " + fmt(f.jaw),
    f.rms == null ? "audio unavailable" : f.rms.toFixed(1) + " dBFS"].join(", ");
  $("#prev").disabled = i === 0;
  $("#next").disabled = i === frames.length - 1;
  $("#mark").disabled = marks.has(i);
  $("#endBase").disabled = baseStart == null || i < baseStart + 2;
  eyeTrace($("#trail"), frames, i);
  const num = n => n == null ? "—" : n.toFixed(3);
  const difference = f.leftOffset == null || f.rightOffset == null
    ? null : Math.abs(f.leftOffset - f.rightOffset);
  $("#offsets").textContent = "Left (mint) " + num(f.leftOffset) + " · Right (gold) " +
    num(f.rightOffset) + " · Difference " + num(difference);
  const last = frames.slice(0, i + 1).findLast(s => s.blinkMs != null);
  $("#blinkTime").textContent = last
    ? "Last measured blink · " + last.blinkMs + " ms · reopened at " + last.t.toFixed(2) + " s"
    : "No complete blink measured yet";
  $("#range").textContent = baseStart == null ? "No baseline selected" :
    "Baseline · " + stamp(baseStart) + (baseEnd == null ? " → …" : " → " + stamp(baseEnd));
  const comparison = $("#comparison");
  comparison.textContent = "";
  $("#baselineStats").hidden = baseEnd == null;
  if (baseEnd == null) return;
  const size = baseEnd - baseStart + 1;
  if (i - size >= baseEnd) $("#range").textContent += " · Later " + stamp(i - size + 1) + " → " + stamp(i);
  for (const [label, key] of [["Lid", "lid"], ["Jaw", "jaw"], ["Iris (px)", "iris"]]) {
    const c = compareWindow(frames, baseStart, baseEnd, i, key);
    const row = comparison.insertRow();
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = label;
    row.append(heading);
    for (const [value, count] of [[c.base, c.baselineCount], [c.mad],
      [c.recent, i - size >= baseEnd ? c.recentCount : null], [c.delta]]) {
      const cell = row.insertCell();
      cell.textContent = num(value);
      if (count != null) {
        const note = document.createElement("small");
        note.textContent = count + "/" + size;
        cell.append(note);
      }
    }
  }
}

$("#render").onclick = async () => {
  if (!result || busy) return;
  const controller = rendering = new AbortController();
  const portrait = $("#layout").value === "portrait";
  const saved = v.currentTime;
  v.pause();
  busy = true;
  review.updateControls();
  v.controls = false;
  $("#run").disabled = $("#replay").disabled = true;
  $("#cancel").disabled = false;
  msg("Preparing silent video…");
  try {
    const blob = await render(v, result, portrait, async i => {
      await seek(frames[i].t, controller.signal);
      controller.signal.throwIfAborted();
      paint(i);
      $("progress").value = (i + 1) / frames.length;
      msg("Rendering silent video · " + (i + 1) + " / " + frames.length);
    }, controller.signal);
    controller.signal.throwIfAborted();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = portrait ? "veritas-portrait.webm" : "veritas-landscape.webm";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    msg("Silent video exported");
  } catch (error) {
    if (rendering === controller)
      msg(controller.signal.aborted ? "Export cancelled" : "Export failed · " + error.message);
  } finally {
    if (rendering === controller) {
      rendering = null;
      busy = false;
      review.updateControls();
      v.controls = true;
      $("#run").disabled = $("#replay").disabled = false;
      $("#cancel").disabled = true;
      $("progress").value = 1;
      v.currentTime = saved;
      paint();
    }
  }
};

const review = setupReview({
  current: () => ({
    file: clip, video: v, busy, analyzed: Boolean(result), visual: result?.visual,
    marks: sortedMarks().map(i => i * 40 + 20),
  }),
  restore(times) {
    for (const ms of times) {
      const i = (ms - 20) / 40;
      if (i < frames.length) marks.add(i);
    }
    listMarks();
    if (frames.length) updateReplay(playhead());
  },
});
