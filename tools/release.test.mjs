import assert from "node:assert/strict";
import test from "node:test";
import { lstatSync, readFileSync, readdirSync } from "node:fs";

test("source kit has only named code and notices, with all runtime modules", () => {
  const files = readFileSync("release/files","utf8").trim().split("\n");
  assert.deepEqual(files, [...new Set(files)].sort());
  const fixed = new Set([".dockerignore","Dockerfile","LICENSE","LICENSES/Apache-2.0.txt",
    "NOTICE.md","compose.yaml","container-setup.sh","go.mod","main.go","main_test.go",
    "package-lock.json","package.json","release/README.md","release/files","setup.sh",
    "speech.test.mjs","web/style.css","web/index.html","cmd/audio/main.go","cmd/audio/main_test.go"]);
  for (const file of files) {
    assert.ok(fixed.has(file) || /^(tools\/[a-z.-]+\.(mjs|sh)|web\/[a-z]+\.mjs)$/.test(file), file);
    assert.ok(lstatSync(file).isFile(), file);
  }
  for (const file of fixed) assert.ok(files.includes(file),file);
  for (const file of readdirSync("web").filter(f => f.endsWith(".mjs")))
    assert.ok(files.includes("web/" + file),file);
});
