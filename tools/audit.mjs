// Only generated markers are read here. No personal pixels leave the page.
export async function audit(browser, origin, { path, reference }, timeout) {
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
    const errors = await page.evaluate(async (values) => {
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
        errors.push(nearest - i);
      }
      return errors;
    }, reference);
    if (blocked) throw Error();
    return errors;
  } finally {
    await ctx.close();
  }
}
