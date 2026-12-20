// Mirror Go's word boundaries for English clips. Do not send captions to the score API.
function tokens(text) {
  const list = text.toLowerCase().replace(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
  if (list.length > 500) throw Error("Comparison is limited to 500 words.");
  return list;
}

// Each column pairs one source token with one visual token, or a gap.
export function align(source, visual) {
  const a = tokens(source), b = tokens(visual);
  // Prefer more exact matches when several paths have the same edit count.
  // One extra edit always outweighs the tie-break across at most 500 substitutions.
  const gap = 501, sub = 502;
  const d = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = 0; i <= a.length; i++) d[i][0] = i * gap;
  for (let j = 1; j <= b.length; j++) d[0][j] = j * gap;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + gap, d[i][j - 1] + gap,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : sub));
  const pairs = [];
  let i = a.length, j = b.length;
  while (i || j) {
    if (i && j && d[i][j] === d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : sub))
      pairs.push([a[--i], b[--j]]);
    else if (i && d[i][j] === d[i - 1][j] + gap) pairs.push([a[--i], null]);
    else pairs.push([null, b[--j]]);
  }
  return pairs.reverse();
}

export async function captions(file, clip, duration) {
  const bad = Error("Choose a valid Veritas audio JSON file.");
  if (!file.size || file.size > 65536) throw bad;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw bad;
  }
  if (data?.model !== "whisper.cpp tiny.en" || !Array.isArray(data.transcription) ||
      !data.transcription.length || data.transcription.length > 100) throw bad;
  let end = 0;
  const segments = data.transcription.map((s) => {
    const {from, to} = s?.offsets ?? {};
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < end ||
        from >= to || from >= duration * 1000 || to > duration * 1000 + 100 ||
        typeof s.text !== "string" || !s.text.trim()) throw bad;
    end = to;
    return {start: from / 1000, end: Math.min(to / 1000, duration), text: s.text.trim()};
  });
  const text = segments.map(s => s.text).join(" ");
  if (!tokens(text).length) throw bad;
  const bytes = await crypto.subtle.digest("SHA-256", await clip.arrayBuffer());
  const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
  if (hash !== data.clipSHA256) throw Error("These captions belong to a different clip.");
  return {segments, text};
}
