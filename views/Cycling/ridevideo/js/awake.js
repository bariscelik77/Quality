// Keeps the screen (and so the computer) awake while a video is being made. Not every browser can; the work goes on anyway.
export async function keepAwake(work) {
  let lock = null, done = false;
  const ask = async () => {
    if (done || document.visibilityState !== 'visible') return;
    try { const l = await navigator.wakeLock?.request('screen'); if (done) l?.release(); else lock = l; } catch { /* battery saver, or not allowed */ }
  };
  document.addEventListener('visibilitychange', ask); // the browser drops the lock when the tab is hidden
  ask();
  try { return await work(); } finally {
    done = true; document.removeEventListener('visibilitychange', ask);
    lock?.release().catch(() => {});
  }
}
