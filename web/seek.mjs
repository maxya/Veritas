// Chromium can expose the preceding decoded image at seeked, even for adjacent
// samples. Allow a full paint cycle before reading the paused video.
export function seekSample(video, time, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => finish(signal.reason);
    const timer = setTimeout(() => finish(Error("Seek timed out")), 6000);
    let animation;
    function finish(error) {
      clearTimeout(timer);
      if (animation != null) cancelAnimationFrame(animation);
      video.onseeked = null;
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    }
    signal.addEventListener("abort", abort);
    video.onseeked = () => {
      if (video.seeking) return;
      video.onseeked = null;
      animation = requestAnimationFrame(() => {
        animation = requestAnimationFrame(() => finish());
      });
    };
    video.currentTime = time;
  });
}
