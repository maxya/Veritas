# Local Codex instructions

Read README.md and THIRD_PARTY.md. Consult ROADMAP.md and IMPLEMENTATION.md if present locally. Start with milestone 0.2. Run the baseline and implement the benchmark harness in this checkout. Leave a concrete test report. Do not stop at planning.

- Retain Go and browser inference as the default. No required Python, paid API, Docker, GPU, hosted service or Node build.
- Keep user footage, face crops, transcripts, model binaries, credentials and raw reports out of Git. Store private test data outside web/ and outside the repository. Never send it to an external endpoint.
- Treat decoded text as a hypothesis. Never manufacture values to fill empty panels. Preserve missing measurements as null. Do not turn behavior into a truth score.
- Run gofmt, go test ./..., go vet ./... and node --test speech.test.mjs. Exercise the browser when available. Report exact commands, failures, omissions and next steps.
- Keep changes local. No publication, push, account changes, or changes to unrelated services. Do not overwrite existing user files.
- If real test data is missing, build the harness, use generated non-speech controls, document the missing evaluation and continue independent reliability work.
