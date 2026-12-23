export const format = "veritas-review-1";
export const sources = ["Quoted", "Transcribed", "Inferred"];
export const statuses = ["Unreviewed", "Reviewed"];
export const emptyReview = () => ({format, clips: [], statements: [], pairs: []});

// Import only the documented fields. No paths, HTML or playback URLs from disk.
export function parseReview(data) {
  function check(ok) {
    if (!ok) throw Error("Invalid review file or unsupported limits.");
  }
  const text = (s, max = 2000) => typeof s === "string" && s.trim() && s.length <= max;
  const id = s => typeof s === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(s);
  const ids = new Set();
  function unique(key) {
    check(id(key) && !ids.has(key));
    ids.add(key);
  }
  check(data?.format === format);
  for (const [list, limit] of [[data.clips, 100], [data.statements, 500], [data.pairs, 500]])
    check(Array.isArray(list) && list.length <= limit && list.every(x => x && typeof x === "object"));
  const clips = data.clips.map(({id, label, durationMs, bookmarksMs}) => {
    unique(id);
    check(/^[0-9a-f]{64}$/.test(id) && text(label, 80) &&
      Number.isInteger(durationMs) && durationMs >= 500 && durationMs <= 12000);
    check(Array.isArray(bookmarksMs) && bookmarksMs.length <= 300 &&
      bookmarksMs.every((t, i) => Number.isInteger(t) && t % 40 === 20 &&
        t + 20 <= durationMs && (!i || t > bookmarksMs[i-1])));
    return {id, label, durationMs, bookmarksMs: [...bookmarksMs]};
  });
  const statements = data.statements.map(({id, clipId, startMs, endMs, source, status, quote}) => {
    unique(id);
    const clip = clips.find(c => c.id === clipId);
    check(clip && Number.isInteger(startMs) && Number.isInteger(endMs) &&
      startMs >= 0 && startMs < endMs && endMs <= clip.durationMs &&
      sources.includes(source) && statuses.includes(status) && text(quote));
    return {id, clipId, startMs, endMs, source, status, quote};
  });
  const keys = new Set(statements.map(s => s.id));
  const pairKeys = new Set();
  const pairs = data.pairs.map(({id, left, right, note}) => {
    unique(id);
    check(left !== right && keys.has(left) && keys.has(right) && text(note));
    const key = [left,right].sort().join("/");
    check(!pairKeys.has(key));
    pairKeys.add(key);
    return {id, left, right, note};
  });
  return {format, clips, statements, pairs};
}

export async function fingerprint(file) {
  if (!file || file.size > 100 * 1024 * 1024) throw Error("Choose a clip up to 100 MiB.");
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
}
