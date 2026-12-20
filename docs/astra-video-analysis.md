# Astra video analysis and Veritas

If you searched for **“Astra 6.3 lie detector”**, the GitHub project you may be looking for is [Interview Scope](https://github.com/jimclydegm/LieDetectorAstra6.3). Its name raises a reasonable question. What can you actually learn by replaying a face alongside an audio track?

Veritas focuses on a question you can test. **How many words can the model recover from the video when it cannot hear the speaker?** You can check each prediction against a transcript and repeat the test after changing the audio.

## Which tool fits your recording?

| What you want to do | Where to start |
| --- | --- |
| Review pauses, pitch changes and repeated phrases in an interview | [Interview Scope’s on-device mode](https://github.com/jimclydegm/LieDetectorAstra6.3#how-analysis-works) uses local speech recognition and facial tracking. |
| Ask GPT-6.3 Astra a question about a recording | [Interview Scope’s optional Astra mode](https://github.com/jimclydegm/LieDetectorAstra6.3#optional-astra-setup) sends the recording and question to OpenAI and uses API credits. Only use it for footage you have permission to share. |
| Try lip reading on a silent video | [Veritas research mode](../README.md#run-with-docker-compose) runs Auto-AVSR locally in a browser worker. The weights carry [noncommercial research terms](benchmarks.md#model-and-data-terms). |
| Inspect a blink, eye close-up or jaw movement without a speech model | [Veritas motion mode](guide.md#2-replay-eye-and-mouth-movements) lets you click a trace to seek to the corresponding video frame. |
| Decide whether an interviewee is telling the truth | Neither project verifies a claim. Check the statement against independent evidence. |

Veritas is independently implemented. Interview Scope and the [Astra side-channel examples](https://github.com/sumleo/awesome-astra-side-channel) are design references. Veritas has no OpenAI affiliation and makes no Astra API requests.

## Can a video lie detector use eye movement or blinking?

Veritas reports an estimated blink count, eyelid openness and apparent iris width in pixels. Camera angle, lighting and tracking gaps affect these readings. When someone looks down, a missing measurement can mean the camera lost sight of an eye. The app leaves that gap visible and exports truthfulness as `undetermined`.

## Try the same moment in two ways

1. Open the [McRaven walkthrough](guide.md). Pause at 1.62 seconds and compare the jaw trace with the mouth close-up.
2. Read the visual prediction before checking the audio. The example tracks every sampled frame, yet two of six words differ from the reference.
3. [Check the score](guide.md#4-check-a-prediction). The errors belong to the model. They tell you nothing about the speaker’s credibility.

For a stricter test, the [local benchmark](benchmarks.md#does-the-lip-reader-use-audio) compares identical video frames with and without a tone. This separates audio changes from the effects of re-encoding the video.
