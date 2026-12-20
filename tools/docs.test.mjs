// Checkout-only test. The Docker build deliberately excludes documentation.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";

test("public docs link to available files and headings", () => {
  const files = new Set(execFileSync("git", [
    "ls-files", "--cached", "--others", "--exclude-standard", "-z",
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).split("\0"));
  const read = file => readFileSync(file, "utf8").replace(/^~~~[^]*?^~~~$/gm, "");
  const pages = new Set(["README.md"]);
  for (const page of pages) {
    for (const [, href] of read(page).matchAll(/\]\(([^)]+)\)/g)) {
      if (/^https?:/.test(href)) continue;
      const [path, anchor] = href.split("#");
      const target = path ? join(dirname(page), path) : page;
      assert.ok(files.has(target), page + " links to missing or ignored " + target);
      if (target.endsWith(".md")) pages.add(target);
      if (!anchor) continue;
      const ids = Array.from(read(target).matchAll(/^#+ (.+)$/gm), ([, heading]) =>
        heading.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replaceAll(" ", "-"));
      assert.ok(ids.includes(anchor), page + " links to missing heading " + href);
    }
  }
  for (const file of files)
    if (/^docs\/.*\.md$/.test(file)) assert.ok(pages.has(file), "Unlinked page " + file);
});
