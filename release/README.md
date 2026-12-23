# Veritas source kit

From the extracted veritas directory run `docker compose up -d --build --wait`. Visit http://127.0.0.1:8787 in Chromium. The first run downloads and verifies the motion tools. You need Docker and Compose. No account or GPU is required.

Open one consenting speaker's MP4 or WebM (0.5–12 seconds, up to 100 MiB) and select Analyze. Use Replay to examine the samples and Statement review to compare passages. Save review before closing the tab. Recordings, notes and downloaded reports are private. Visual predictions are unverified. No signal measures honesty.

Read NOTICE.md before enabling optional noncommercial visual research using `VERITAS_RESEARCH=1 docker compose up -d --build --wait`. Existing research assets remain installed on later basic starts. Stop with `docker compose down` to preserve volumes.

Run `docker compose run --rm --build bench` for generated controls. The illustrated guide and additional instructions are available in the [project repository](https://github.com/maxya/Veritas). The source kit excludes footage, model files, reports and screenshots. See LICENSE and NOTICE.md in the directory above.
