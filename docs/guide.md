# Lip reading and face tracking in Veritas

[Start Veritas with Docker Compose](../README.md#run-with-docker-compose) and open [the local dashboard](http://127.0.0.1:8787) in Chromium. You can follow steps 1–3 and export measurements with a motion-only install. Word prediction and scoring require the optional research model.

This walkthrough uses [Admiral William H. McRaven’s 2014 UT Austin commencement address](https://www.youtube.com/watch?v=yaQZFhrW0fU&t=1108s). The screenshots show local Chromium runs on two excerpts. The main example starts at **18:28.16** and uses a 640 × 480 crop of the 1280 × 720 video. The original video is not bundled.

![Before loading a file, Open clip is enabled and the source and signal panels are empty](images/start.png)

If you came from the [Astra 6.3 video analysis demo](astra-video-analysis.md), try the exercise below. Follow the jaw trace to a moment in the speech, then compare the predicted words with the recording. You can do both locally without an Astra account.

## 1. Pick a shot

Record yourself facing the camera for 2–5 seconds in even light. Use a single uncut shot and keep both eyes and the mouth visible. For example, say a short sentence and write down what you actually said before reading the prediction. Get permission before using anyone else's video.

Click **Open clip** and select a local WebM or a browser-supported MP4. The limits are 0.5–12 seconds and 100 MiB. Wait for **Ready** and check that the dimensions and duration match the clip.

![A 640 by 480 clip is ready and Analyze is enabled](images/ready.png)

## 2. Replay eye and mouth movements

Select **Analyze** and keep the tab active. Veritas samples 25 times per second. Research mode makes another pass to align the mouth before decoding. **Cancel** clears the current analysis. Opening another clip also clears the old result, so export anything you need first.

![McRaven at 1.62 seconds with all 86 samples tracked and a peak in the jaw trace](images/dashboard.png)

Click the peak near the middle of **Jaw open**. At **1.62 s** the jaw score reads **40%**. The white cursor marks the same instant in all three plots. Click near **2.94 s** and watch the mouth tile change.

![The source panel at 2.94 seconds with the eyes and mouth magnified](images/edit.png)

| Readout at 1.62 s | How to read it |
| --- | --- |
| 86 / 86 frames | Veritas tracked one face throughout. The prediction can still contain errors. |
| 0 blinks | No complete close-and-reopen event has crossed the detector thresholds yet. |
| Iris span 10.4 px | Apparent width in the cropped video. Framing and distance matter. |
| Gold audio trace at −30.6 dBFS | First-channel audio level. A dash means no measurement was available. |

## 3. Troubleshoot missing face tracking

Try the wider shot starting at **18:26**. McRaven looks down, and his cap obscures part of his face. Veritas tracks only **16 of 80** samples and withholds a prediction. The gaps in the green traces show where measurements are missing.

![The wider shot with partial tracking and a request to trim to a clear segment](images/cutaway.png)

Trim to an uninterrupted shot with a clearly visible mouth and both eyes. If Veritas flags a possible shot change, review the suggested time and split the file at the edit. Strong lighting changes can also trigger a warning. Gradual speaker changes can go undetected.

## 4. Check a prediction

Treat the text as a hypothesis. Expand **Compare with known words**, enter the verified reference and click **Score transcript**. Editing the reference clears the previous score, so score again before exporting. Keep the same reference when comparing two encodings.

![The comparison panel with an empty reference field and Score transcript button](images/compare.png)

Compare the text with the [original audio at 18:28](https://www.youtube.com/watch?v=yaQZFhrW0fU&t=1108s). Veritas substituted “read” for “ring” and “be” for “bell”. The scorer counts two edits across six words and rounds the word error rate to **33%**.

![The model’s hypothesis and the reference from the recording, scored at two errors in six words](images/score.png)

The crop ends during the last word, just before tracking drops. Use complete utterances for accuracy tests. This example illustrates a single prediction and its errors. Lower WER is better, and extra words can push WER above 100%.

## 5. Save the review

Select **Export JSON**. The browser downloads `veritas.json`. Store it privately outside the project. The report can contain predicted words, scores and time-series measurements. It omits the original media, file name, reference text, face coordinates and debug images.

In JSON, `visual: ""` means the model returned no words. `visual: null` means there is no prediction to score. Read `reason` to find out why. Missing audio samples have `rms: null`. Movement and audio measurements do not establish emotion, intent or truthfulness.

## Recreate the screenshots

Use the same 720p WebM and a local text file containing the six reference words verified against the recording. Set the paths below to your own files. With research assets and the benchmark image installed, run from the checkout root. The command mounts the inputs read-only, extracts short clips inside the network-isolated container and saves PNGs in a fresh temporary directory.

~~~sh
VIDEO=/absolute/path/to/source.webm
REFERENCE=/absolute/path/to/reference.txt
OUT=$(mktemp -d /tmp/veritas-screens-XXXXXXXX)
docker compose run --rm --no-deps -T \
  -v "$VIDEO:/source.webm:ro" -v "$REFERENCE:/reference.txt:ro" \
  -v "$OUT:/output" --entrypoint node bench --input-type=module < tools/screenshots.mjs
echo "$OUT"
~~~
