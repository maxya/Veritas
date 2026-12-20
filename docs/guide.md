# Review your first clip

[Start Veritas with Docker Compose](../README.md#run-with-docker-compose) and open [the local dashboard](http://127.0.0.1:8787) in Chromium. You can follow steps 1–3 and export measurements with a motion-only install. Word prediction and scoring require the optional research model.

These are real browser captures of a generated drawing with a moving mouth, one blink and a pulsing tone. The example has no spoken words.

![Before loading a file, Open clip is enabled and the source and signal panels are empty](images/start.png)

## 1. Pick a shot

Record yourself facing the camera for 2–5 seconds in even light. Use a single uncut shot and keep both eyes and the mouth visible. For example, say a short sentence and write down what you actually said before reading the prediction. Get permission before using anyone else's video.

Click **Open clip** and select a local WebM or a browser-supported MP4. The limits are 0.5–12 seconds and 100 MiB. Wait for **Ready** and check that the dimensions and duration match the clip.

![A 680 by 512 clip is ready and Analyze is enabled](images/ready.png)

## 2. Analyze and replay

Select **Analyze** and keep the tab active. Veritas samples 25 times per second. Research mode makes another pass to align the mouth before decoding. **Cancel** clears the current analysis. Opening another clip also clears the old result, so export anything you need first.

![Analysis at 1.11 seconds with a dip in lid openness, one blink and a changing audio level](images/dashboard.png)

Click the dip near the first quarter of **Lid openness** to inspect the blink. Click farther along the graph to see the eyes reopen. The white cursor marks the current time across all three plots. Screen left and right refer to your view of the video.

| In this example | What to look for |
| --- | --- |
| 50 / 50 frames | One face was tracked at every sample. This says nothing about word accuracy. |
| 1 blink | A close and reopen crossed the detector thresholds. |
| Iris span 28.0 px | An apparent width in source pixels. Camera distance changes it. |
| Gold audio trace | First-channel sound level in dBFS. A clip without decodable audio shows a dash. |
| Decoder returned no words | The decoder ran and returned an empty string. A tone alone has no visible words. |

## 3. Handle a gap

Here a cutaway obscures the drawing for five samples. The traces have a gap and Veritas withholds a prediction. Trim to an uninterrupted shot and analyze again. Split at speaker changes even if the counter shows full tracking.

![Only 45 of 50 samples tracked and visual speech is unavailable after a cutaway](images/cutaway.png)

### When the face stays visible across a cut

In research mode a sudden change can stop decoding even with **50 / 50 frames** tracked. Check the suggested time in the source. If the picture switches speakers, split the file in a video editor and run each part separately. The JSON field `cutSeconds` gives the estimated time.

Here the same drawing gets a strong shadow on one side at 1.00 s. That also triggers the warning. Review the video yourself before deciding whether anyone changed. Gradual transitions and cuts close to either end may go undetected.

![Veritas warns of a possible shot change at one second with all 50 frames tracked](images/edit.png)

## 4. Check a prediction

Treat the text as a hypothesis. Expand **Compare with known words**, enter the verified reference and click **Score transcript**. Editing the reference clears the previous score, so score again before exporting. Keep the same reference when comparing two encodings.

![The comparison panel with an empty reference field and Score transcript button](images/compare.png)

For example, if the reference is “meet at the station” and the prediction is “meet at the school”, one substitution in four words gives **25% word error rate**. Lower is better. Extra words count too, so the rate can exceed 100%.

The screenshot below demonstrates the empty-output case with two deliberately entered example words. Both count as deletions. This illustrates the scorer only. A real evaluation requires a verified reference.

![An empty decode compared with two example words gives two deletions and 100 percent WER](images/score.png)

## 5. Save the review

Select **Export JSON**. The browser downloads `veritas.json`. Store it privately outside the project. The report can contain predicted words, scores and time-series measurements. It omits the original media, file name, reference text, face coordinates and debug images.

In JSON, `visual: ""` means the model returned no words. `visual: null` means there is no prediction to score. Read `reason` to find out why. Missing audio samples have `rms: null`. Movement and audio measurements do not establish emotion, intent or truthfulness.

## Recreate the screenshots

With the research assets and benchmark image installed, run this from the checkout root. It uses the isolated benchmark browser and regenerates the documentation PNGs from scratch.

~~~sh
mkdir -p docs/images
docker compose run --rm --no-deps -T -v "$PWD/docs/images:/output" --entrypoint node bench --input-type=module < tools/screenshots.mjs
~~~
