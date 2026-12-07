/**
 * Ticks 60 times a second. Browsers slow timers and stop animation frames in a background tab, but not timers in
 * a worker, so the host's match keeps its pace when the host looks at another tab.
 */
setInterval(() => postMessage(0), 1000 / 60);
