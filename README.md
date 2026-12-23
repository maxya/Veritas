# Veritas · Local lip reading and video analysis

Veritas runs in your browser. Open a short clip to track blinks, inspect mouth movements and replay a moment alongside its audio level. The optional English **lip reading** model predicts words from video alone. Compare them with a verified transcript to measure word error rate.

[Run with Docker](#run-with-docker-compose) · [Illustrated guide](docs/guide.md) · [Astra video analysis comparison](docs/astra-video-analysis.md) · [Statement review](docs/guide.md#review-statements-across-clips) · [Benchmark results](docs/benchmarks.md)

![Veritas analyzing Admiral McRaven’s address with eye and mouth tracking, a visual speech hypothesis and synchronized traces](docs/images/dashboard.png)

*From [Admiral William H. McRaven’s 2014 UT Austin commencement address](https://www.youtube.com/watch?v=yaQZFhrW0fU&t=1108s). Veritas tracked all 86 samples but missed two of six words. The text on screen is the model’s hypothesis. [See the comparison](docs/guide.md#4-check-a-prediction).*

**1.0 release candidate** · [Build and verify the source kit](docs/release.md) · [Keyboard guide](docs/guide.md#keyboard-and-accessibility) · [Contributing](CONTRIBUTING.md)

## Statement review in 0.6

Link a passage to a local clip, label it **Quoted**, **Transcribed** or **Inferred**, then compare it with another passage. Search by wording or clip label and replay either source. The reviewed outline groups excerpts by clip and time. You can use these tools without either speech model.

Use **Save review** before closing the tab. The separate review JSON contains your text, notes, bookmarks and clip hashes. Store it privately outside this repository. [Follow the two-clip example](docs/guide.md#review-statements-across-clips).

## Replay and video export in 0.5

After **Analyze**, use **Replay** below the video to step through 40 ms samples, bookmark a moment or compare motion across two windows. The eye-position trail shows the last two seconds. Select **Export silent video** to download a portrait (1080 × 1920) or landscape (1920 × 1080) WebM in Chromium.

The video includes identifiable footage, magnified eye and mouth views, the visual hypothesis or abstention reason, and signal traces. Keep it private unless you have permission to share it. [Try the replay walkthrough](docs/guide.md#replay-and-bookmarks).

## Looking for the Astra 6.3 lie detector?

[Interview Scope](https://github.com/jimclydegm/LieDetectorAstra6.3) is the project behind that GitHub name. It inspired Veritas’s synchronized video review. Veritas is an independent tool for checking what a speaker **appears to say**. It runs locally on CPU without GPT-6.3 Astra, an API key or a GPU.

**Can Veritas tell if someone is lying?** No. A blink marks a moment you can replay. Word error rate tells you how closely a prediction matches the reference. Neither measures honesty, intent or emotion.

[Compare the two tools](docs/astra-video-analysis.md) or [see where the lip reader missed two words](docs/guide.md#4-check-a-prediction).

## Run with Docker Compose

Use Docker Engine with the Compose plugin on Linux, or Docker Desktop. The automated stack includes Chromium, Playwright, Go, Node and FFmpeg. No GPU or host language toolchain is needed. Start in this directory.

~~~sh
docker compose up --build -d
docker compose ps
curl -fsS http://127.0.0.1:8787/api/status
~~~

Open http://127.0.0.1:8787 in Chromium. Use this exact address for the host and origin checks. The app image serves the frontend, worker and Go API on one origin. Interactive inference runs in the visiting browser so selected media stays there. The automated benchmark runs its own Chromium, FFmpeg, frontend and Go server entirely inside Docker. Neither mode requires a host Go, Node or FFmpeg installation.

The one-shot assets service downloads and verifies motion assets on first start. Review [the model terms](docs/benchmarks.md#model-and-data-terms). For eligible noncommercial research, run the following and reload the page. Check that motion is true and research changes from false to true. The health check tests readable, nonempty motion assets. The installer verifies hashes.

~~~sh
VERITAS_RESEARCH=1 docker compose up --build -d
~~~

The app and benchmark mount the models volume read-only. An existing research install persists across restarts and a basic startup does not remove it. Images contain no downloaded models. Use `docker compose logs assets app` for diagnostics and `docker compose down` to stop without removing volumes.

### Container benchmark

~~~sh
docker compose run --rm --build bench
docker compose run --rm --no-deps -T --entrypoint node bench --input-type=module < tools/replay-check.mjs
docker compose run --rm --no-deps --entrypoint sh bench -c 'cat /results/veritas-results-*/aggregate.md'
~~~

The benchmark has loopback only. The second command checks replay and both WebM layouts with generated media and FFmpeg. The third prints all retained aggregates from the private results volume. To use real data, set PILOT to an absolute directory outside the checkout containing pilot.jsonl and its relative clips. Mount only that directory, read-only. Ensure the container node user can read it.

~~~sh
VERITAS_RESEARCH=1 CHALLENGES=1 docker compose run --rm --build -v "$PILOT:/pilot:ro" bench /pilot/pilot.jsonl
~~~

A passing control run checks the generated videos and browser runtime. With research assets it also exercises the real module worker on constant tensors and a drawn face. These controls have no reference words. They cannot establish speech accuracy or audio independence. Read the aggregate for sample counts and failures.

To copy a specific report privately, use the directory name printed by that run. The example creates a fresh directory outside the checkout and never mounts a host results directory into the container.

~~~sh
RUN=veritas-results-XXXXXX
DEST=$(mktemp -d /tmp/veritas-private-XXXXXXXX)
docker compose run --rm --no-deps -T --entrypoint tar bench -C "/results/$RUN" -cf - aggregate.md trials.jsonl | tar -xf - -C "$DEST"
echo "$DEST"
~~~

Keep both files private. The temporary directory can disappear on reboot. For offline starts with installed assets and images, rebuilds, logs, tests and shutdown use these commands as needed.

~~~sh
docker compose up -d --no-build --pull never
docker compose run --rm --no-deps --pull never bench
docker compose --profile bench build --progress=plain
docker compose up -d --force-recreate --wait
docker compose logs assets app
# Run the Go tests, gofmt check, vet, JS tests and FFmpeg tests from scratch
docker compose --profile bench build --no-cache --progress=plain
docker compose run --rm --no-deps --entrypoint sh bench -c 'node --test speech.test.mjs tools/*.test.mjs'
docker compose down
~~~

The build context uses an allowlist. Keep new runtime files in sync with .dockerignore. The models and results volumes survive shutdown. The default results user is UID 1000. Do not use `down -v` to stop the app.

## Optional native development

Use a supported Go release (module floor 1.22), a recent desktop Chromium browser with WebGL and WebAssembly, a POSIX shell, curl, tar and shasum. On Arch, shasum ships with Perl. On macOS use a current Go installation. Run from this folder.

~~~sh
sh setup.sh
go run .
~~~

Visit http://127.0.0.1:8787 explicitly. The default install enables motion analysis. To include the English lip reader, review [the research model terms](docs/benchmarks.md#model-and-data-terms). For eligible use, run the following instead of the basic installer, then start the server or reload the page.

~~~sh
sh setup.sh --research
~~~

Research setup includes the basic assets and roughly 203 MB of optional model weights. Downloads require Internet access. SHA-256 checks protect against changed payloads. To remove all downloaded assets, stop the app and move web/assets outside the project. A basic install alone will not remove a previous research install.

## First run

1. Choose a 2–5 second clip of yourself in good light, with a single face filling much of the frame. The hard limits are 0.5–12 seconds and 100 MiB. Browser codec support varies. Keep the full face visible. Use an uninterrupted shot and split clips at speaker changes. In research mode, a suspected hard cut withholds text and reports an estimated split time. Some switches can still pass undetected. Use footage you have permission to analyze.
2. Open the file and select **Analyze**. Keep this tab active. Two seek passes can take longer than playback. The first pass samples the face. Research mode then aligns the mouth and decodes the entire utterance. Missing detections can block transcription while leaving the measurements available.
3. Play or click the graphs to inspect a moment. The eye tiles follow screen position. Iris span is the average horizontal landmark distance in source pixels. Lid openness and jaw scores are model outputs. Blink events use a close/reopen threshold. The first-channel RMS trace has a −90 dBFS floor. These values have no medical or lie-detection interpretation.
4. Expand **Compare with known words** after inference. Enter a human-verified transcript. Word error rate (WER) is the minimum number of word edits divided by reference word count. Insertions can push it over 100%. The scorer lowercases, removes straight and curly apostrophes and splits at other punctuation. A blank decoder result counts as deletions. An unavailable prediction cannot be scored.
5. Export JSON to keep the result. The report includes predicted text, optional WER and per-frame measurements, excluding face coordinates, source media, reference text and file name. Treat reports as sensitive. Reload to clear the UI.

For a strict blind test, strip the audio track before opening the clip. A silent WebM with frequent keyframes also makes random seeks easier.

~~~sh
ffmpeg -i input.mp4 -t 4 -an -vf fps=25 -c:v libvpx-vp9 -g 10 -crf 24 -b:v 0 silent.webm
~~~

## Local data flow

Media stays in the browser. Only the optional reference and prediction go to the local Go word scorer. No cloud analysis, analytics or project database. Use a private browser profile without extensions for sensitive work. Keep this server on loopback and do not expose it through a reverse proxy. The Go server serves named runtime files only. Keep private inputs outside the checkout. The optional audio adapter reads a clip from standard input in a network-isolated container.

## Development

~~~sh
go test ./...
go vet ./...
node --test speech.test.mjs
~~~

Use Node 24 for the optional native tests and benchmark tools. See [benchmark methods and limitations](docs/benchmarks.md) and [reliability checks](#reliability-checks-in-03).

## Local benchmark

See [the validation summary](docs/benchmarks.md) for measured results and outstanding checks. The app still runs with Go and a browser alone. Cancel or open another file to interrupt analysis. Open the app at `http://127.0.0.1:8787/#debug` before analyzing to see an in-memory sheet of aligned mouths in research mode. Switching files or reanalyzing clears it. The sheet is excluded from exports.

For native benchmarking add Node 20+, FFmpeg with libvpx, libx264 and libopus, and the locked Playwright development dependency. From the project root, prepare once with `npm ci`, `npx playwright install chromium` and `sh setup.sh`. Set CHROMIUM to an existing compatible executable to skip the browser download. Eligible research users should review [model and data terms](docs/benchmarks.md#model-and-data-terms) and run `sh setup.sh --research` **even after a 0.1 install** to extract the module worker runtime. Installation needs network access. Trials use loopback only.

Run generated controls with one command.

~~~sh
node tools/bench.mjs
~~~

For speech, supply a private JSONL file outside the repository. Each line needs a unique opaque id, a relative local MP4, MOV or WebM path and a verified nonempty reference. Use anonymous speaker codes. Keep clip names opaque. Example format with placeholder text follows.

~~~json
{"id":"c001","video":"c001.webm","reference":"replace with verified words","speaker":"s01","condition":"frontal"}
~~~

~~~sh
CHALLENGES=1 node tools/bench.mjs /absolute/private/pilot.jsonl
~~~

The harness builds its own Go binary and binds an ephemeral loopback port. It prints a unique private temporary directory containing trials.jsonl and aggregate.md. Retain those files privately before OS cleanup. Never commit either file. TRIAL_MS defaults to 180000. SIGINT requests cleanup after the current bounded subprocess. A nonzero exit indicates setup, execution, scoring or invariant failures. Check completed, failed and interruptedAt before using the counts.

Each original gets a fresh browser context, a warm repeat on successful export, and separate 25 Hz silent and tone trials. Only originals enter WER. A positive agreement requires two fully tracked, identical nonempty hypotheses and an audio change. An empty pair cannot establish independence. The optional CHALLENGES flag adds cutaways and occlusions, plus simultaneous and sequential composites when distinct speaker codes are supplied. A failure to abstain fails that check. Review the generated test design before interpreting results, since a fixed lower-half mask may miss a mouth.

Use 20–30 consented unseen originals and freeze hand transcripts before viewing predictions. Split speakers from tuning data. Aggregate condition buckets are frontal, low-light, angled, compressed, obscured and other. Track names and numbers separately in private review. Review failures before applying the roadmap's controlled-pilot target. Do not infer intent or truthfulness.

Additional checks are `node --test tools/*.test.mjs` (requires FFmpeg) and `node tools/micro.mjs` (synthetic JavaScript arithmetic only).

### Optional scripted speech benchmark

For eligible **noncommercial research only**, review [RAVDESS by Livingstone and Russo](https://zenodo.org/records/1188976), the [consent and methods paper](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0196391), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) and [model and data terms](docs/benchmarks.md#model-and-data-terms) first. The following is a separate opt-in download of about 100 MiB. It uses the first six actors, both neutral spoken statements and both takes. No song, training or emotion analysis is involved.

~~~sh
VERITAS_RESEARCH=1 docker compose up -d --build
docker compose --profile bench build bench
OUT=$(mktemp -d /tmp/veritas-ravdess-XXXXXXXX)
docker run --rm -i --read-only --user "$(id -u):$(id -g)" --cap-drop ALL \
  -v "$OUT:/output" --entrypoint node veritas-bench --input-type=module < tools/ravdess.mjs
PILOT="$OUT/subset"
VERITAS_RESEARCH=1 docker compose run --rm --build -v "$PILOT:/pilot:ro" bench /pilot/pilot.jsonl
~~~

The downloader runs with network access and only a fresh output directory mounted. It checks individual ZIP entry CRCs and records local SHA-256 values in sources.json. Keep that directory outside the checkout. The separate evaluation container has only loopback and a read-only input mount. Commands assume Linux with the default Compose project name and host UID 1000. For other accounts ensure UID 1000 in the benchmark can read the pilot without granting public access.

Script labels are fixed before inference. The two sentences share vocabulary, and speakers and takes recur. This benchmark cannot establish performance on spontaneous speech or unknown speakers. Never tune on these recordings and then report them as a held-out evaluation. Inspect the aggregate even on nonzero exit. A pair that lacks two identical successful decodes fails the agreement check.

To exercise a single real worker repeatedly without downloading footage, run the following with research assets installed. WORKER_RUNS accepts 2–100 and defaults to 6. The report records whole-container memory in bytes after each call when cgroup v2 is available.

~~~sh
WORKER_RUNS=30 docker compose run --rm --build bench
~~~

### Reliability checks in 0.3

Open one continuous shot per file. The visual decoder can now abstain on a sudden change in the image even when one face tracks in every frame. Review the suggested time and split the video in your editor. Lighting changes or abrupt movement can also trigger a warning. This check cannot identify a person or detect every speaker change.

Changing the reference clears its previous score. Replacing a file releases the speech worker, as does two minutes of inactivity after a successful decode. An immediate repeat on the same clip can reuse the loaded model.

To check the optional RAVDESS subset above, run the following with PILOT set to the subset directory. The first command tests six generated cuts and stops each of the 24 originals when it reaches alignment. The second investigates a previous run's successful predictions that differed after 25 Hz conversion. Set RUN to the results directory name printed by that benchmark. It remuxes the source video without audio, verifies decoded frame hashes and compares against the saved original prediction. Neither command prints prediction text.

~~~sh
docker compose run --rm --no-deps -T -v "$PILOT:/pilot:ro" --entrypoint node bench --input-type=module < tools/continuity.mjs
docker compose run --rm --no-deps -T -v "$PILOT:/pilot:ro" --entrypoint node bench --input-type=module - "$RUN" < tools/remux.mjs
~~~

## License

Original Veritas code is available under the [MIT License](LICENSE). The adapted Auto-AVSR mouth alignment retains its [Apache-2.0 license](LICENSES/Apache-2.0.txt). The optional speech model is for **noncommercial research only**. See [third-party notices](NOTICE.md) for attribution and the terms for models and media.

## Compare speech with audio in 0.4

After **Analyze**, expand **Compare with known words** to see individual edits alongside WER. To compare two independent predictions instead, use the optional English whisper.cpp tool. It runs on CPU in an offline container and never sends the clip to the Go web server.

~~~sh
# One-time online setup, separate from the visual model
docker compose build audio
docker compose run --rm --build audio-assets

# Use the exact MP4 or WebM you open in Veritas
CLIP=/absolute/path/to/clip.mp4
PRIVATE=$(mktemp -d /tmp/veritas-audio-XXXXXXXX)
docker compose run --rm --no-deps -T audio < "$CLIP" > "$PRIVATE/captions.json" && echo "$PRIVATE/captions.json"
~~~

Choose that file under **Compare with audio captions**. Click a timestamp to replay from the segment start. The file includes an unverified transcript and a SHA-256 hash of the clip. Keep it private. See the [audio comparison guide](docs/guide.md#compare-audio-and-video) for interpretation and testing.
