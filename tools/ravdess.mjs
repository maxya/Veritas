// Opt-in public corpus acquisition only. Never run in the evaluation container.
// Livingstone & Russo, RAVDESS, https://zenodo.org/records/1188976
// CC BY-NC-SA 4.0. Fetch only the neutral AV speech subset via ZIP ranges.
import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, inflateRawSync } from "node:zlib";
import { createHash } from "node:crypto";

process.umask(0o077);
const dir = "/output/subset";
const agent = "Veritas-local-research/0.2 (noncommercial RAVDESS evaluation)";
const metadata = await fetch("https://zenodo.org/api/records/1188976", {
  headers: { "User-Agent": agent },
  signal: AbortSignal.timeout(30000),
  redirect: "error",
});
if (!metadata.ok) throw Error("Cannot verify corpus metadata");
const { metadata: record } = await metadata.json();
const references = record.description
  .match(/Statement \(01 = "([^"]+)", 02 = "([^"]+)"\)/)?.slice(1);
if (record.license.id !== "cc-by-nc-sa-4.0" || !references ||
    createHash("sha256").update(JSON.stringify(references)).digest("hex") !==
    "38aaa52f02462aed0b63a3b2dc5608dad60d3244e82bb89c3ddb9bedde85090b")
  throw Error("Review changed corpus licence or statements");
if (process.argv.includes("--check-metadata")) {
  console.log("Verified licence and both scripted references");
  process.exit(0);
}
mkdirSync(dir);
const rows = [], provenance = [];
const pad = n => String(n).padStart(2, "0");
async function range(url, bytes, limit) {
  const r = await fetch(url, {
    headers: { "User-Agent": agent, Range: "bytes=" + bytes },
    signal: AbortSignal.timeout(90000),
    redirect: "error",
  });
  if (r.status !== 206 || Number(r.headers.get("content-length")) > limit)
    throw Error("Expected bounded ZIP range, HTTP " + r.status);
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length > limit) throw Error("Oversized ZIP range");
  return data;
}
for (let i = 1; i <= 6; i++) {
  const actor = pad(i);
  const url = "https://zenodo.org/records/1188976/files/Video_Speech_Actor_" + actor + ".zip";
  const tail = await range(url, "-65536", 65536);
  const end = tail.lastIndexOf(Buffer.from("504b0506", "hex"));
  if (end < 0) throw Error("Missing ZIP directory");
  const entries = [];
  for (let p = end - tail.readUInt32LE(end + 12); p < end;) {
    if (tail.readUInt32LE(p) !== 0x02014b50) throw Error("Invalid ZIP directory");
    const length = tail.readUInt16LE(p + 28);
    const name = tail.toString("utf8", p + 46, p + 46 + length);
    const match = name.match(/(?:^|\/)01-01-01-01-(01|02)-(01|02)-(\d\d)\.mp4$/);
    if (match && match[3] === actor) {
      entries.push({name, statement: match[1], repetition: match[2],
        offset: tail.readUInt32LE(p + 42), size: tail.readUInt32LE(p + 20),
        method: tail.readUInt16LE(p + 10), crc: tail.readUInt32LE(p + 16)});
    }
    p += 46 + length + tail.readUInt16LE(p + 30) + tail.readUInt16LE(p + 32);
  }
  entries.sort((a,b) => a.name.localeCompare(b.name));
  if (new Set(entries.map(e => e.statement + e.repetition)).size !== 4 || entries.length !== 4)
    throw Error("Unexpected selection");
  for (const e of entries) {
    if (e.size > 32 * 1024 * 1024 || ![0, 8].includes(e.method)) throw Error("Unexpected entry");
    const b = await range(url, e.offset + "-" + (e.offset + e.size + 4095), e.size + 4096);
    if (b.readUInt32LE(0) !== 0x04034b50) throw Error("Invalid ZIP entry");
    const start = 30 + b.readUInt16LE(26) + b.readUInt16LE(28);
    const raw = b.subarray(start, start + e.size);
    const video = e.method === 8 ? inflateRawSync(raw, {maxOutputLength: 32 * 1024 * 1024}) : raw;
    if (crc32(video) !== e.crc) throw Error("CRC mismatch");
    const id = "c" + pad(rows.length + 1);
    writeFileSync(dir + "/" + id + ".mp4", video, {flag: "wx"});
    const reference = references[Number(e.statement) - 1];
    rows.push({id, video: id + ".mp4", reference, speaker: "s" + actor, condition: "frontal"});
    provenance.push({id, url, entry: e.name, sha256: createHash("sha256").update(video).digest("hex")});
  }
  console.log(rows.length, "verified clips");
}
writeFileSync(dir + "/sources.json", JSON.stringify(provenance, null, 2));
writeFileSync(dir + "/pilot.jsonl", rows.map(r => JSON.stringify(r)).join("\n") + "\n");
