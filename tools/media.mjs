import { execFileSync } from "node:child_process";
import { join } from "node:path";

export function ff(...args) {
  return execFileSync(
    "ffmpeg",
    ["-nostdin", "-loglevel", "error", "-n", ...args],
    {
      timeout: 60000,
      killSignal: "SIGKILL",
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
}
export function controls(dir, source) {
  const silent = join(dir, "silent.webm"),
    tone = join(dir, "tone.webm");
  const input = source
    ? [
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "mov,matroska,webm",
        "-i",
        source,
      ]
    : ["-f", "lavfi", "-i", "color=c=black:s=512x512:r=25:d=2"];
  ff(
    ...input,
    "-map",
    "0:v:0",
    "-t",
    "12",
    "-an",
    "-vf",
    "fps=25",
    "-c:v",
    "libvpx-vp9",
    "-g",
    "10",
    "-crf",
    "24",
    "-b:v",
    "0",
    silent,
  );
  ff(
    "-i",
    silent,
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=500:duration=12",
    "-map",
    "0:v",
    "-map",
    "1:a",
    "-c:v",
    "copy",
    "-c:a",
    "libopus",
    "-shortest",
    tone,
  );
  const hash = (file) =>
    ff("-i", file, "-map", "0:v", "-f", "hash", "-").toString().trim();
  const digest = hash(silent);
  if (!digest || digest !== hash(tone)) throw Error("Video mismatch");
  return { silent, tone, digest };
}

// Frame index encoded as full-field luminance. Sparse GOP exercises random seeks.
export function markers(dir) {
  const path = join(dir, "markers.webm");
  ff(
    "-f",
    "lavfi",
    "-i",
    "nullsrc=s=96x64:r=25:d=2,geq=lum='24+4*N':cb=128:cr=128",
    "-c:v",
    "libvpx-vp9",
    "-lossless",
    "1",
    "-g",
    "50",
    path,
  );
  const pixels = ff(
    "-i",
    path,
    "-vf",
    "scale=1:1",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  );
  const reference = Array.from(pixels).filter((_, i) => i % 3 === 0);
  if (
    reference.length !== 50 ||
    reference.some((x, i) => i && x <= reference[i - 1])
  )
    throw Error();
  return { path, reference };
}

// Use only already normalized silent inputs. Never infer speaker identity.
export function challenges(dir, first, second) {
  const fixtures = [];
  function make(kind, filter, other) {
    const path = join(dir, kind + ".webm");
    ff(
      "-i",
      first,
      ...(other ? ["-i", other] : []),
      "-filter_complex",
      filter + "[out]",
      "-map",
      "[out]",
      "-an",
      "-c:v",
      "libvpx-vp9",
      "-g",
      "10",
      path,
    );
    fixtures.push({ kind, path });
  }
  make(
    "cutaway",
    "[0:v]drawbox=color=black:t=fill:enable='between(t,0.16,0.36)'",
  );
  make("occlusion", "[0:v]drawbox=y=ih/2:h=ih/2:color=black:t=fill");
  if (second) {
    const square =
      "trim=duration=2,setpts=PTS-STARTPTS,scale=384:384:force_original_aspect_ratio=decrease,pad=384:384:(ow-iw)/2:(oh-ih)/2,setsar=1";
    const prefix = "[0:v]" + square + "[a];[1:v]" + square + "[b];[a][b]";
    make("two-faces", prefix + "hstack=shortest=1", second);
    make("speaker-cut", prefix + "concat=n=2:v=1:a=0", second);
  }
  return fixtures;
}

// A bright patch starts in the upper left. Mirror it or rotate the display
// matrix without baking the rotation into the encoded MP4 pixels.
export function variants(dir, marker) {
  const vfr = join(dir, "vfr.webm");
  ff("-i", marker.path, "-vf", "select='not(eq(mod(n,3),1))'",
    "-fps_mode", "vfr", "-c:v", "libvpx-vp9", "-lossless", "1", "-g", "50", vfr);
  const base = join(dir, "base.mp4"), rotated = join(dir, "rotated.mp4"),
    mirrored = join(dir, "mirrored.webm");
  const source = ["-f", "lavfi", "-i", "color=black:s=160x96:r=25:d=0.52,drawbox=x=0:y=0:w=40:h=40:color=white:t=fill"];
  ff(...source, "-c:v", "libx264", base);
  if (Number(ff("-version").toString().match(/libavformat\s+(\d+)/)[1]) >= 60)
    ff("-display_rotation", "90", "-i", base, "-c", "copy", rotated);
  else ff("-i", base, "-c", "copy", "-metadata:s:v", "rotate=90", rotated);
  ff(...source, "-vf", "hflip", "-c:v", "libvpx-vp9", mirrored);
  return { vfr, rotated, mirrored };
}
