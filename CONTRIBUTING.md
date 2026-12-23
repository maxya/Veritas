# Contributing to Veritas

Start with the [setup guide](README.md#run-with-docker-compose) and reproduce the issue with generated media. Keep changes focused. Include the behavior you expected, what happened, your platform, the commands you ran and any limits on the result.

## Protect people and their data

- Keep recordings, reference transcripts, reviews, face crops, weights, credentials and private benchmark output outside the repository. Never attach them to a public report.
- Prefer synthetic fixtures. A public link alone does not establish permission to analyze or redistribute a recording. Check [third-party terms](NOTICE.md).
- Keep playback and inference local. Preserve the loopback host and origin checks, the benchmark network restriction and explicit model installation.
- Keep unknowns missing. A visual prediction is a hypothesis. Changes to coverage, word error rate or motion must never be presented as evidence of honesty.

## Run the checks

The Docker path needs Docker Compose, a shell and a fresh project checkout. Building bench runs the Go, JavaScript and FFmpeg fixtures. The first command below leaves installed models alone. The accessibility check exercises keyboard navigation with either an empty or populated model volume.

~~~sh
docker compose --profile bench build app assets bench
docker compose run --rm --no-deps --entrypoint node bench tools/accessibility.mjs
~~~

For browser checks with the basic motion assets installed, run the following. The optional research weights are unnecessary for these generated checks.

~~~sh
docker compose up --build -d --wait
docker compose run --rm --no-deps bench
docker compose run --rm --no-deps --entrypoint node bench tools/replay-check.mjs
docker compose run --rm --no-deps --entrypoint node bench tools/review-check.mjs
~~~

For native development use Go, Node 24 and FFmpeg with libvpx, libopus and libx264. The documentation test also needs Git. Run these from the checkout root.

~~~sh
gofmt -l main*.go cmd/audio/*.go
go test -count=1 ./...
go vet ./...
node --test speech.test.mjs
node --test tools/*.test.mjs
sh tools/compose-check.sh
git diff --check
~~~

Add regression tests for changed behavior. Update the public guide when controls change. For new runtime files check the Go route list, Docker context allowlist and release manifest. Before proposing a preprocessing or model change, preserve a reproducible baseline and report failed and empty trials separately. See [benchmark methods](docs/benchmarks.md).

## Review a change

Check keyboard access, narrow screens, missing assets and failed or cancelled analysis. Review the diff and file list for sensitive data. Describe tests that were skipped. The hosted workflow uses read-only repository permissions and does not install model assets. See [release checks](docs/release.md) for the local rehearsal.
