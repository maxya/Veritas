# Code and model boundaries

Original Veritas code is covered by the [MIT License](LICENSE). Third-party components retain their own terms.

The browser alignment in web/speech.mjs adapts the algorithm and four reference averages from [Auto-AVSR preprocessing](https://github.com/mpc001/auto_avsr/tree/main/preparation/detectors/mediapipe), copyright 2023 Imperial College London (Pingchuan Ma), [Apache-2.0](LICENSES/Apache-2.0.txt). Changes include a JavaScript least-squares similarity fit, direct Canvas crop and rejection on missing detections. See [Ma et al., Auto-AVSR](https://github.com/mpc001/auto_avsr).

The optional [quantized visual model and token table](https://huggingface.co/eschmechel/auto-avsr-lrs3-vsr-int8-onnx) are explicitly described by their publisher as **research and noncommercial only**. The upstream project also flags training-data terms. Keep weights out of Git, releases, caches shared with users and container images. Read the model card and upstream terms before installing. A code license does not grant model or footage rights.

The installer fetches [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) and Google-hosted [landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) and [detector](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector) assets. Research mode additionally fetches [ONNX Runtime Web](https://github.com/microsoft/onnxruntime). These downloads retain their respective third-party terms. Review model rights, notices and dependencies before distributing any binaries.

Design references include [Interview Scope](https://github.com/jimclydegm/LieDetectorAstra6.3) and [Awesome Astra Side Channel](https://github.com/sumleo/awesome-astra-side-channel). Neither is a runtime dependency. No OpenAI affiliation or API access is implied.

The MIT license does not cover the video frames from [Admiral McRaven’s commencement address](https://www.youtube.com/watch?v=yaQZFhrW0fU) shown in the documentation or the separately downloaded [RAVDESS dataset](https://zenodo.org/records/1188976).

The optional audio image builds [whisper.cpp v1.9.6](https://github.com/ggml-org/whisper.cpp/tree/v1.9.6) and includes its license at `/app/LICENSES/whisper.cpp.txt`. The installer downloads [ggml-tiny.en.bin](https://huggingface.co/ggerganov/whisper.cpp) separately. Review the [Whisper model card](https://github.com/openai/whisper/blob/main/model-card.md) before using predictions.
