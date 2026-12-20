# How accurate is Veritas at lip reading?

In a local CPU test of **24 scripted clips**, Veritas made **15 word edits across 144 reference words**. That gives a **10.42% word error rate**. Only **12 of the 24 sentences** matched completely. A low word error rate can still leave half the sentences needing correction.

The six actors repeated just two English sentences. The results describe these recordings. They do not predict performance on spontaneous interviews, unseen vocabulary or a different camera angle. The [illustrated example](guide.md#4-check-a-prediction) shows a separate, less successful clip.

## What was measured?

The 0.2 baseline used [RAVDESS](https://zenodo.org/records/1188976) actors 01–06, both neutral speech statements and both takes, selected before decoding. References came from the published script codes. The decoder produced nonempty text on all 24 originals, tracked 2,051 of 2,051 sampled frames and had no abstentions, timeouts or failed originals. Warm repeats matched all 24 first predictions.

The scorer divides total word edits by total reference words. An empty output counts as deletions. End-to-end scoring also counts unavailable predictions as deletions. Decoded-only scoring excludes unavailable predictions. Only original clips enter the primary score.

| Browser analysis through JSON export | First run | Same-page repeat |
| --- | ---: | ---: |
| Median elapsed time | 11.45 s | 10.01 s |
| Median analysis time divided by clip duration | 3.25× | 2.82× |

The test used Chromium 156.0.8078.149 on Linux with an Intel Core i5-12500T and a single ONNX Runtime WebAssembly thread. Timing includes tracking and alignment. The first run also includes page and model loading.

## Does the lip reader use audio?

The decoder receives grayscale mouth images. The audio trace is measured separately. For each clip, the benchmark verified matching decoded frame hashes between a silent video and a copy with a 500 Hz tone. All 24 pairs produced identical, nonempty predictions with the expected change in the audio trace.

Five predictions changed when the source MP4 was converted to 25 Hz VP9. Removing audio while copying the original video stream preserved the original predictions on all five. This is why a comparison that also changes the video encoding can be misleading.

## What changed in 0.3?

The original pipeline combined two consecutive speakers into one hypothesis. The new check withheld text at the 2.00-second edit. It also flagged six additional splices and let all 24 uninterrupted recordings reach alignment. These clips informed the thresholds. This check tested when the app withholds a prediction. The word error rate above comes from the earlier baseline. A sudden shadow can also trigger a warning.

[Run the scripted benchmark](../README.md#optional-scripted-speech-benchmark) · [Repeat the continuity checks](../README.md#reliability-checks-in-03)

## Model and data terms

- The [quantized Auto-AVSR model and tokens](https://huggingface.co/eschmechel/auto-avsr-lrs3-vsr-int8-onnx) are for noncommercial research only. Review the [upstream training-data terms](https://github.com/mpc001/auto_avsr#license) before installation. The basic motion viewer works without these weights.
- Steven R. Livingstone and Frank A. Russo released [RAVDESS](https://zenodo.org/records/1188976) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). See their [study and consent statement](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0196391). The dataset is an optional, separate download.
- For your own tests, use authorized recordings and verified references. Keep videos, predictions and trial reports outside the repository.
