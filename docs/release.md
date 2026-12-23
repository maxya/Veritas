# Veritas 1.0 release candidate

This is a local release rehearsal. Building a kit does not tag a revision, publish a package or upload data.

## Build the portable source kit

From the repository root, choose a new output directory. Docker BuildKit writes a source archive and a SHA-256 checksum.

~~~sh
OUT=$(mktemp -d)
docker build --target release --output "type=local,dest=$OUT" .
(cd "$OUT" && sha256sum -c SHA256SUMS && tar -tzf veritas-source.tar.gz)
echo "$OUT"
~~~

On macOS use `shasum -a 256 -c SHA256SUMS` in place of sha256sum. Check the digest against a trusted copy before extracting a downloaded archive. In the output directory run `tar -xzf veritas-source.tar.gz` and read `veritas/release/README.md`.

The [manifest](../release/files) selects application code, test tools, container definitions and license files. The archive omits repository history, screenshots, demo files, downloaded models and test results. The packaging stage normalizes entry order, file mode, timestamps and ownership. Run `sh tools/package-check.sh` on Linux to compare two builds and the extracted bytes against the checkout. An ordinary Git source snapshot has different contents.

Base images are pinned by multi-platform digest. npm uses the lockfile. The model installer and whisper.cpp source download check SHA-256. Debian and Alpine packages still come from live repositories. Identical source archives do not imply byte-identical container images or identical browser results. Record the browser version with any measurement.

## Exercise a fresh installation

Use an isolated machine or an unused Compose project name with port 8787 free. Set the same project name for every command. A new project creates separate volumes. Do not remove existing user volumes.

~~~sh
cd "$OUT/veritas"
export COMPOSE_PROJECT_NAME=veritas-rehearsal
docker compose --profile bench build --no-cache
docker compose run --rm --no-deps --entrypoint node bench tools/accessibility.mjs
docker compose up --no-build -d --wait
curl -fsS http://127.0.0.1:8787/api/status
docker compose run --rm --no-deps --entrypoint node bench tools/accessibility.mjs
docker compose run --rm --no-deps bench
docker compose run --rm --no-deps --entrypoint node bench tools/replay-check.mjs
docker compose run --rm --no-deps --entrypoint node bench tools/review-check.mjs
docker compose down
~~~

Expect motion enabled and research disabled on a fresh basic install. For an offline restart after installation, use `docker compose up -d --no-build --pull never --wait`. Keep research evaluation separate and follow the [model terms](../NOTICE.md).

## Record the walkthrough

With the bench image and motion assets installed, run the following from the associated project. The Linux node user in the container needs write access to the empty output directory.

~~~sh
DEMO=$(mktemp -d)
docker compose run --rm --no-deps -v "$DEMO:/output" --entrypoint node bench tools/demo.mjs
echo "$DEMO/veritas-demo.webm"
~~~

The silent recording shows a generated illustration being tracked, a bookmark and a black clip where the app withholds a prediction. It uses a series of Chromium screenshots at five frames per second. The recording skips waits and cannot measure speed or speech accuracy. The [illustrated guide](guide.md#4-check-a-prediction) separately shows a real prediction with errors.

## Before tagging

- Verify the intended revision and inspect the tracked file list. Use the curated archive for the portable kit.
- Check the Linux and macOS workflow results for that revision. Linux adds Compose, FFmpeg, model-free Chromium and archive checks. Hosted jobs do not download speech or motion weights.
- Test the extracted kit, read the notices and inspect the demo for private data. Record commands and limitations. Check the [keyboard guide](guide.md#keyboard-and-accessibility) with assistive technology on each supported platform.
- Publish only after the owner explicitly authorizes it.

## Linux rehearsal on 23 December 2026

Two source builds matched byte for byte. The extracted 45-file kit built without Docker layer reuse. A separate Compose project started with empty model and results volumes. The installer verified the basic assets and reused them with networking disabled. The app returned motion enabled and research disabled. Chromium 156.0.8078.159 passed generated controls, review import and replay, and both silent export orientations. Each orientation retained all 50 source frame IDs. The existing research installation also passed the generated controls. These checks used zero reference utterances.

The local keyboard checks covered focus visibility, the progress label, keyboard replay and review navigation, and page width at 320, 390 and 1280 pixels. The Go app cross-compiled for Darwin arm64. A native macOS run, hosted CI results and manual assistive-technology testing remain open.
