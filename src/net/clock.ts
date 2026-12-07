/** the longest step a tick reports: after a long stall the match catches up a little, not all at once */
export const MAX_DT = 0.25;

/**
 * Calls `fn(dt)` about 60 times a second with the seconds since the last call, from a worker so it keeps going in
 * a background tab; plain setInterval where a worker cannot start. Returns the stop function.
 */
export function startClock(fn: (dt: number) => void): () => void {
  let last = performance.now();
  const tick = () => {
    const now = performance.now(), dt = Math.min(MAX_DT, (now - last) / 1000);
    last = now;
    if (dt > 0) fn(dt);
  };
  try {
    const w = new Worker(new URL('./clockWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = tick;
    return () => w.terminate();
  } catch {
    const id = setInterval(tick, 1000 / 60);
    return () => clearInterval(id);
  }
}
