import * as ort from "./assets/ort.wasm.min.mjs";
import { decode } from "./speech.mjs";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = location.origin + "/assets/";
let session, tokens;
self.onmessage = async ({ data: { input, n } }) => {
  try {
    if (!session) {
      tokens = await (await fetch("/assets/tokens.json")).json();
      session = await ort.InferenceSession.create(
        "/assets/lipread_ctc.int8.onnx",
        { executionProviders: ["wasm"] },
      );
    }
    const { log_probs: output } = await session.run({
      video: new ort.Tensor("float32", input, [1, 1, n, 88, 88]),
    });
    if (tokens.length !== 5049 || output.data.length !== n * tokens.length)
      throw Error("Unexpected output shape");
    self.postMessage(decode(output.data, tokens));
  } catch {
    self.postMessage(null);
  }
};
