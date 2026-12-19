# Third-party notices

Original Veritas code is covered by the [MIT License](LICENSE). The following components retain their own terms.

## Auto-AVSR alignment

The reference coordinates and mouth alignment in [web/speech.mjs](web/speech.mjs) are adapted from [Auto-AVSR's MediaPipe preprocessing](https://github.com/mpc001/auto_avsr/tree/main/preparation/detectors/mediapipe), including the mean face reference.

Copyright 2023 Imperial College London (Pingchuan Ma). See the [Apache License 2.0](LICENSES/Apache-2.0.txt).

Veritas computes four reference averages, fits a similarity transform in JavaScript, samples directly into a grayscale Canvas crop and skips decoding if detection fails. Keep these notices and the Apache license with copies of the adapted material.

## Optional research model

The [quantized Auto-AVSR weights and token table](https://huggingface.co/eschmechel/auto-avsr-lrs3-vsr-int8-onnx) are marked **noncommercial research only** by their publisher. Review the [upstream model terms](https://github.com/mpc001/auto_avsr#license) before installing. The MIT license does not grant rights to these assets. They are downloaded separately with the research option and excluded from the Git repository and Docker image layers.

## Other downloads

The installer fetches [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe), the [Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) and, in research mode, the [face detector](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime). Review the applicable licenses and model terms before redistributing these files. Keep private footage and reports outside published packages.
