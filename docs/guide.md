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

## Compare audio and video

1. Use the [optional audio commands](../README.md#compare-speech-with-audio-in-04) with a short English clip. The installer stores the tiny.en weights in a separate Docker volume. Once installed, the transcription command works offline.
2. Analyze the same file in Veritas. Expand **Compare with audio captions** and select the generated JSON. Re-encoding or trimming changes the file hash. Generate fresh captions for each edit. Matching hashes help catch mistakes and cannot verify what was said.
3. Select a timestamp to play from that approximate segment start. Playback continues to the end of the clip. Check the original sound, especially when the model suggests a name or number. Background noise or silence can produce invented words.
4. Read the audio words across the top and the visual words below. Underlined pairs differ. A dash means one sequence has an extra word. For example, if the audio reads “we can go” and the video reads “we go”, the dash under “can” marks the disagreement. Alignment uses the whole clip. It does not assign words to frames.

You can replay audio captions even when lip reading abstains. A comparison requires visual words. For WER, enter a separately verified reference under **Compare with known words**. Veritas never uses the audio prediction as the reference. Analyzing again or changing the clip clears imported captions. Export omits them.

### Test the comparison

With the benchmark image and research assets installed, use a clear MP4 with a nonempty visual prediction. Keep the CLIP and PRIVATE variables from the audio commands. This check runs Chromium with the network disabled, tests rejection of a mismatched hash and checks that importing captions leaves the exported report byte-for-byte unchanged.

~~~sh
docker compose run --rm --no-deps -T \
  -v "$CLIP:/clip.mp4:ro" -v "$PRIVATE/captions.json:/captions.json:ro" \
  --entrypoint node bench --input-type=module < tools/audio-check.mjs
~~~

Run the generated audio controls separately. The adapter should return no captions for a missing audio track, digital silence or the 500 Hz test tone. Its simple signal check cannot reject every kind of background noise or music.

~~~sh
docker compose run --rm --no-deps -T --entrypoint sh audio < tools/audio-controls.sh
~~~

## Replay and bookmarks

After analysis, the **Replay** panel appears below the source. Pause and use **−40 ms** or **+40 ms**, or focus the slider and use the arrow keys. Each step moves one analysis sample. At 25 samples per second the first center is 0.02 s. Depending on the source frame rate, two steps can show the same camera frame or skip one.

1. In the McRaven example, move to sample 41 at **1.62 s**. Select **+ Bookmark**. Click its timestamp to return, or **×** to remove it.
2. Open **Compare motion with a baseline**. Use **Set start** at 0.22 s and **Set end** at 0.62 s. This selects 11 sample centers, including both endpoints.
3. Click the 1.62 s bookmark. The second window now covers 1.22–1.62 s. The median jaw score fell from 0.236 to 0.173, even though the instantaneous score at the bookmark is 40%. The table describes a window, so a brief peak can differ from its median.

![Replay with a bookmark at 1.62 seconds, two 11-sample windows and the portrait export option](images/replay.png)

**MAD** is the median absolute deviation from the baseline median. A zero MAD is possible even when some samples differ. Change uses the original units and is computed before rounding. Each median needs three valid samples. Dashes indicate missing data or an incomplete later window. A baseline is a comparison you choose, with no interpretation of what is normal for that speaker.

**Eye position and blink timing** shows two seconds of screen-relative iris offsets measured in fractions of eye width. Zero is the midpoint between the eye corners. The difference is the absolute separation of the two offsets. Closed, tiny or poorly tracked eyes can leave gaps. Occlusion and head motion can still distort tracking. The blink duration estimates the time between detected closure and reopening in 40 ms steps. These measurements cannot establish where someone is looking or what they are thinking.

**Export JSON** includes sorted bookmark times in milliseconds and a baseline interval from the beginning of the first selected sample to the end of the last, with an exclusive end. These times differ by 20 ms from the displayed sample centers. Baseline selection resets on reanalysis or replacement. To restore bookmarks later, link the clip in Statement review and use Save review. The regular analysis JSON is export-only.

## Export a silent video

Choose **Export silent video**, select **Portrait · 9:16** or **Landscape · 16:9**, then click **Export WebM**. Keep the tab active. The browser renders the entire analyzed sequence at 25 fps. You can cancel with the toolbar button and keep the analysis. The playhead returns to its previous position, paused.

Chromium needs WebCodecs with VP8 encoding. The file contains the source image, enlarged eyes and mouth, tracking coverage, synchronized plots and the experimental visual caption or reason it was withheld. The caption applies to the clip as a whole. Long predictions can end in an ellipsis. The audio level remains visible even though the file contains no audio track. Imported captions, reference text, scores and bookmarks stay out of the video. Only share it with permission.

## Review statements across clips

Open a short clip, expand **Statement review** below the signal panels and choose **Link current clip**. Wait for the source label to appear. You can do this before analysis.

1. **Mark the passage.** Pause at the first word and choose **Start here**. Move to the end and choose **End here**. You can also enter milliseconds directly. For example, 300 to 900 selects 0.300–0.900 seconds. The times refer to the selected clip, so trimming a recording changes its time origin.
2. **Record the source.** Give the clip a label. Use **Quoted** for words checked directly against the recording, **Transcribed** for a transcript and **Inferred** for your interpretation. **Use visual hypothesis** copies a nonempty visual prediction for the entire clip and sets it to Inferred and Unreviewed. Check the original before marking a statement Reviewed.
3. **Add statement** saves the card in this tab. Open and link a second clip. Add its passage and choose **Compare** on each card. Enter your own note, then select **Save comparison**. The example below uses two illustrative entries. A useful question is whether both opening times refer to the same date.
4. **Check the evidence.** Select **Replay** on either side. The small player starts at the saved time and pauses near the end. Playback boundaries are approximate. **Edit** lets you correct the statement. Changing its words, source type or times resets the status to Unreviewed. Existing comparison notes remain attached, so revisit them after corrections.
5. **Find a passage.** Search clip labels, wording or comparison notes. **Reviewed only** requires both sides of a saved comparison to be reviewed. **Reviewed passages by clip** lists the first line of each matching reviewed entry in time order, capped at 120 characters. Select an excerpt to replay it.

![Two illustrative statement cards with separate source labels, review status and replay controls](images/statements.png)

### Keep or reopen a review

**Save review** downloads `veritas-review.json`. Finish adding or updating each statement and saving comparison notes first. Drafts are excluded. The file contains readable text and identifiers. It omits videos, original filenames and folder paths. Save it privately outside the checkout. The regular **Export JSON** and silent WebM omit review notes.

After a reload choose **Open review**. Use **Relink source** on a card to select the original file. Veritas checks the file’s SHA-256 hash before replay. A re-encoded copy will differ. Matching the hash does not verify any quotation. To restore bookmarks in the main player, use **Open clip**, **Link current clip** and **Analyze** on the original. Linking merges review bookmarks with any already in the player.

**Clear review** releases the linked files and removes the review from this tab. The main clip and its current analysis stay open. Downloaded reviews remain on disk. Reviews support up to 100 clips, 500 statements and 500 comparisons. The import limit is 16 MiB. No cloud service receives the text or media.

### Test statement review

After building the benchmark image, run the following offline Chromium check. It creates two synthetic clips and disposable notes, verifies replay, search, comparison, file matching and bookmark recovery, then removes the test container.

~~~sh
docker compose run --rm --no-deps -T --entrypoint node bench --input-type=module < tools/review-check.mjs
~~~

## Keyboard and accessibility

Use **Tab** and **Shift+Tab** to move between controls. A gold outline shows keyboard focus. Press **Enter** on **Open clip** to choose a file and on **Analyze** when ready. Use **Space** or **Enter** on a disclosure heading to expand it.

After analysis, focus the **Analysis sample** slider. Use the arrow keys to move one sample and Home or End to jump to the limits. This provides a keyboard alternative to clicking the plots. The slider exposes the sample time, lid openness, jaw score and audio level as text. Use the numeric readouts alongside the traces. Missing values appear as dashes. The comparison table includes sample counts and the eye trail has a text readout.

Keep the tab active while analyzing or rendering. **Cancel** stops the current operation. The keyboard smoke test checks selected controls in Chromium. Manual screen-reader coverage and full accessibility conformance remain open.
