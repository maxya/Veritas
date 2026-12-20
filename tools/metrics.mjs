export function classify(r) {
  if (
    r.version !== 1 ||
    r.fps !== 25 ||
    !Number.isInteger(r.frames) ||
    r.frames < 1 ||
    r.frames > 300 ||
    !Array.isArray(r.samples) ||
    r.truthfulness !== "undetermined" ||
    typeof r.reason !== "string" ||
    !Number.isInteger(r.blinkEvents) ||
    r.blinkEvents < 0 ||
    r.samples.at(-1)?.blinks !== r.blinkEvents ||
    r.samples.length !== r.frames ||
    !Number.isInteger(r.tracked) ||
    r.tracked < 0 ||
    r.tracked > r.frames ||
    r.samples.filter((s) => Number.isFinite(s.lid)).length !== r.tracked ||
    r.samples.some(
      ({ t, rms, blinks, lid, jaw, iris }, i) =>
        !Number.isInteger(blinks) ||
        ![0, 1].includes(blinks - (r.samples[i - 1]?.blinks ?? 0)) ||
        !([lid, jaw, iris].every(Number.isFinite) ||
          [lid, jaw, iris].every((v) => v == null)) ||
        !Number.isFinite(t) ||
        t !== (i + 0.5) / 25 ||
        (rms !== null && !Number.isFinite(rms)),
    )
  )
    throw Error("Invalid export");
  if (typeof r.visual === "string" && r.tracked === r.frames &&
      r.reason === (r.visual ? "" : "Decoder returned no words"))
    return r.visual.trim() ? "success" : "empty";
  if (r.visual !== null) throw Error("Invalid prediction");
  if (r.reason.startsWith("Possible shot change at ")) {
    if (!(Number.isFinite(r.cutSeconds) && r.cutSeconds > 0 && r.cutSeconds < r.frames / r.fps))
      throw Error("Invalid cut time");
    return "shot-change";
  }
  if (r.reason === "Speech model absent") return "missing-model";
  if (r.reason === "Mouth region has no visible detail") return "flat-mouth";
  if ((r.reason === "No single face tracked" && !r.tracked) ||
      r.reason.startsWith("Face lost or multiple faces.")) return "lost-face";
  if (r.reason === "Visual inference timed out") return "timeout";
  return "failure";
}

export function pair(a, b, negative = false) {
  const x = a?.report,
    y = b?.report;
  if (
    !x ||
    !y ||
    x.frames !== y.frames ||
    x.tracked !== y.tracked ||
    x.visual !== y.visual ||
    a.status !== b.status ||
    !x.samples.every((s) => s.rms === null) ||
    !y.samples.some((s) => Number.isFinite(s.rms) && s.rms > -90)
  )
    return false;
  return negative
    ? a.status === "lost-face" && x.tracked === 0 && x.visual === null
    : a.status === "success" && x.tracked === x.frames && !!x.visual?.trim();
}

function rate(n, d) {
  return { numerator: n, denominator: d, rate: d ? n / d : null };
}
function timing(rows) {
  const sorted = rows
    .filter((r) => r.seconds > 0 && r.report)
    .map((r) => r.seconds / r.duration)
    .sort((a, b) => a - b);
  const n = sorted.length;
  return {
    n,
    medianRTF: n ? (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2 : null,
    p95RTF: n ? sorted[Math.ceil(0.95 * n) - 1] : null,
    wallSeconds: rows.map((r) => r.seconds ?? null),
  };
}
export function aggregate(rows) {
  const speech = rows.filter((r) => r.kind === "speech");
  const decoded = speech.filter((r) => ["success", "empty"].includes(r.status));
  function wer(group) {
    if (group.some((r) => !r.score)) return null;
    return rate(
      group.reduce((s, r) => s + r.score.errors, 0),
      group.reduce((s, r) => s + r.score.words, 0),
    );
  }
  const count = (status) => speech.filter((r) => r.status === status).length;
  return {
    utterances: speech.length,
    endToEndWER: wer(speech),
    decodedWER: wer(decoded),
    decoded: decoded.length,
    successfulPredictions: count("success"),
    referenceWords: speech.every(r => r.score)
      ? speech.reduce((n, r) => n + r.score.words, 0) : null,
    nonemptyCoverage: rate(count("success"), speech.length),
    empty: count("empty"),
    abstentions: count("lost-face") + count("missing-model") + count("flat-mouth") + count("shot-change"),
    shotChanges: count("shot-change"),
    flatMouth: count("flat-mouth"),
    missingModel: count("missing-model"),
    failures: count("failure"),
    timeouts: count("timeout"),
    tracking: rate(
      speech.reduce((n, r) => n + (r.report?.tracked ?? 0), 0),
      speech.reduce((n, r) => n + (r.report?.frames ?? 0), 0),
    ),
    cold: timing(speech),
    warm: timing(rows.filter((r) => r.kind === "warm")),
    controls: timing(
      rows.filter((r) => r.kind === "black" || r.kind === "black-tone"),
    ),
    trialStatuses: rows.map(({ kind, status }) => ({ kind, status })),
  };
}
