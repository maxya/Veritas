// Only generated markers are read here. No personal pixels leave the page.
export async function audit(browser, origin, { path, reference, vfr, mirrored, rotated }, timeout) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  let blocked = false;
  try {
    await ctx.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      blocked = true;
      return route.abort();
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(timeout);
    await page.goto(origin);
    await page.setInputFiles("#file", path);
    await page.waitForFunction(
      () => document.querySelector("video").readyState >= 2,
    );
    const measure = (variable) => page.evaluate(async ({values, variable}) => {
      const video = document.querySelector("video");
      const ctx = document
        .createElement("canvas")
        .getContext("2d", { willReadFrequently: true });
      const errors = [];
      for (const i of [0, 25, 49, 8, 37, 1, 48]) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error("Seek stalled")), 6000);
          video.onseeked = () => {
            clearTimeout(timer);
            resolve();
          };
          video.currentTime = (i + 0.5) / 25;
        });
        ctx.drawImage(video, 0, 0);
        const pixel = ctx.getImageData(20, 20, 1, 1).data[0];
        const nearest = values.reduce(
          (best, v, j) =>
            Math.abs(v - pixel) < Math.abs(values[best] - pixel) ? j : best,
          0,
        );
        errors.push(nearest - (variable && i % 3 === 1 ? i - 1 : i));
      }
      return errors;
    }, {values: reference, variable});
    const frameErrors = await measure(false);
    async function open(file) {
      await page.setInputFiles("#file", file);
      await page.waitForFunction(() => !document.querySelector("#run").disabled &&
        document.querySelector("video").readyState >= 2);
    }
    await open(vfr);
    const vfrErrors = await measure(true);
    async function orientation(file) {
      await open(file);
      return page.evaluate(() => {
        const v = document.querySelector("video");
        const c = document.createElement("canvas");
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        const g = c.getContext("2d", {willReadFrequently: true});
        g.drawImage(v, 0, 0);
        const bright = (x, y) => g.getImageData(x, y, 1, 1).data[0] > 230;
        return [c.width, c.height, bright(20, 20), bright(c.width - 20, 20),
          bright(20, c.height - 20)];
      });
    }
    const mirror = await orientation(mirrored);
    const rotation = await orientation(rotated);
    // Exercise the real DOM handlers before a seek can complete.
    const cancelled = await page.evaluate(() => {
      document.querySelector("#run").click();
      document.querySelector("#cancel").click();
      return document.querySelector("#save").disabled &&
        document.querySelector("#status").textContent === "Analysis cancelled";
    });
    await page.evaluate(() => document.querySelector("#run").click());
    await open(path);
    const replaced = await page.evaluate(() =>
      document.querySelector("#save").disabled &&
      document.querySelector("#coverage").textContent === "—" &&
      document.querySelector("progress").value === 0);

    if (blocked) throw Error();
    return { frameErrors, vfrErrors, mirror, rotation, cancelled, replaced };
  } finally {
    await ctx.close();
  }
}

// Exercise the actual worker without bypassing face rejection in the app.
// Constant input is a runtime probe only. Never retain or score its text.
export async function runtime(browser, origin, research, timeout, repeats, memory) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  let blocked = false;
  try {
    await ctx.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      blocked = true;
      return route.abort();
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(timeout);
    await page.goto(origin);
    await page.exposeFunction("sampleMemory", memory);
    const result = await page.evaluate(async ({ research, repeats }) => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      const info = {
        wasm: typeof WebAssembly === "object",
        webgl2: !!gl,
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
        synthetic: null,
      };
      if (!research) return info;
      const { infer } = await import("/speech.mjs");
      const n = 50;
      const input = () => new Float32Array(n * 88 * 88).fill(-0.421 / 0.165);
      const controller = new AbortController();
      const cancelled = infer(input(), n, controller.signal);
      controller.abort();
      if (!(await cancelled.then(() => false, e => e.name === "AbortError")))
        throw Error("Abort failed");
      const seconds = [], memoryBytes = [];
      let first;
      for (let i = 0; i < repeats; i++) {
        const x = input();
        const start = performance.now();
        const text = await infer(x, n, new AbortController().signal);
        seconds.push((performance.now() - start) / 1000);
        memoryBytes.push(await window.sampleMemory());
        if (i === 0) first = text;
        if (x.byteLength || text !== first) throw Error("Unstable worker");
      }
      info.synthetic = { frames: n, seconds, memoryBytes, empty: !first.trim(), abortRecovered: true };
      return info;
    }, { research, repeats });
    if (blocked) throw Error();
    return result;
  } finally {
    await ctx.close();
  }
}
