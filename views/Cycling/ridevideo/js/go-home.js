// "Back to home" button shown once a video is made (free page and Pro page). Leaving the page drops a video
// that only lives in the browser, so the first press reminds the person to download it; a second press leaves.
const $ = s => document.querySelector(s);
const waiting = new Set(); // download links whose video has not been downloaded yet

/** home, download: selectors of the two links; returns show(downloadable) and hide() */
export function initGoHome({ home, download, L, toast }) {
  const link = $(home), dl = $(download);
  let warned = false;
  dl.addEventListener('click', () => waiting.delete(dl));
  link.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || !waiting.size || warned) return; // a new tab keeps this page open
    e.preventDefault();
    warned = true;
    toast(L('Your video is not downloaded yet. Download it first, or press again to leave without it.',
      'Videonuz henüz indirilmedi. Önce indirin ya da videosuz çıkmak için tekrar basın.'), 6000);
  });
  return {
    show(downloadable = true) { warned = false; if (downloadable) waiting.add(dl); link.hidden = false; },
    hide() { waiting.delete(dl); link.hidden = true; },
  };
}
