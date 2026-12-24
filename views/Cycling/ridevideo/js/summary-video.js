// "Ride summary video": a 6 second video of just the animated ride card, made from the activity file alone,
// no camera video needed (port of the phone app 0.9.21). Used by the free page (basic card) and the Pro page (full card).
import { summaryData, drawSummary, CARD_LEN, CARD_VIDEO_LEN } from './summary.js';
import { loadFonts } from './overlay.js';
import { encodeVideo, canEncode } from './encode.js';
import { renderVideo } from './render.js';
import { keepAwake } from './awake.js';
import { initGoHome } from './go-home.js';

const $ = s => document.querySelector(s);
const SIZES = { vertical: [1080, 1920], landscape: [1920, 1080] };

/** getRide() → the loaded ride or null; getTz() → camera time zone; returns refresh(), to call when files or language change */
export function initSummaryVideo({ getRide, getTz, full, L, toast, oops, onDone }) {
  const card = $('#sumCard'), cv = $('#sumPreview'), g = cv.getContext('2d'), btn = $('#sumBtn'), prog = $('#sumProg'), out = $('#sumResult');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shape = 'vertical', data = null, seen = false, t0 = 0, busy = null, url = null;
  const goHome = initGoHome({ home: '#sumHome', download: '#sumLink', L, toast });

  const draw = t => { const [W, H] = SIZES[shape]; g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); drawSummary(g, data, t, W, H); };
  const loop = now => {
    if (!seen || !data) return;
    if (!busy) draw(still ? CARD_LEN : ((now - t0) / 1000) % CARD_VIDEO_LEN); // rests while a video is being made
    if (!still) requestAnimationFrame(loop);
  };
  const play = () => { t0 = performance.now(); requestAnimationFrame(loop); };
  new IntersectionObserver(e => { const was = seen; seen = e[e.length - 1].isIntersecting; if (seen && !was) play(); }).observe(cv);

  function setShape(s) {
    shape = s;
    const [W, H] = SIZES[s]; cv.width = W / 3; cv.height = H / 3; cv.classList.toggle('wide', W > H);
    document.querySelectorAll('[data-sum]').forEach(b => { b.classList.toggle('on', b.dataset.sum === s); b.setAttribute('aria-pressed', b.dataset.sum === s); });
    t0 = performance.now();
    if (data) draw(still ? CARD_LEN : 0);
  }
  function clearResult() { out.hidden = true; goHome.hide(); $('#sumVideo').removeAttribute('src'); if (url) URL.revokeObjectURL(url); url = null; }

  async function make() {
    if (busy || !data) return;
    const exact = canEncode();
    if (!exact && !window.MediaRecorder) return oops('This browser cannot make videos. Use Chrome or Edge on a computer.', 'Bu tarayıcı video yapamıyor. Bilgisayarda Chrome veya Edge kullanın.', 'RM-611');
    const ac = busy = new AbortController(), [W, H] = SIZES[shape], bar = prog.querySelector('.bar'), lbl = prog.querySelector('.lbl');
    const name = `${new Date((getRide().t0 + getTz() * 3600) * 1000).toISOString().slice(0, 10)}_ride_summary_${shape === 'landscape' ? '16x9' : 'reel'}`;
    data = summaryData(getRide(), L, getTz(), { full }); // the time zone may have changed since the file was added
    clearResult(); btn.disabled = true; prog.hidden = false; bar.style.width = '0';
    try {
      const job = { clips: [], segments: [], tracks: new Map(), layout: { W, H }, card: data, cardLen: CARD_VIDEO_LEN, camVol: 0, signal: ac.signal,
        onProgress: p => { bar.style.width = `${p * 100}%`; lbl.textContent = `${L('Making the video', 'Video hazırlanıyor')}… ${Math.round(p * 100)}%`; } };
      const r = await keepAwake(() => (exact ? encodeVideo : renderVideo)(job));
      url = URL.createObjectURL(r.blob);
      $('#sumVideo').src = url;
      const a = $('#sumLink'); a.href = url; a.download = `${name}.${r.ext}`;
      a.textContent = L(`Download ${r.ext.toUpperCase()}`, `${r.ext.toUpperCase()} indir`);
      out.hidden = false; goHome.show();
      window.gtag?.('event', 'video_made', { mode: 'summary', shape, seconds: CARD_VIDEO_LEN }); // anonymous usage count, no personal data
      onDone?.();
      toast(L('Your ride summary is ready.', 'Sürüş özetiniz hazır.'));
    } catch (e) {
      if (e.name === 'AbortError') toast(L('Cancelled.', 'İptal edildi.'));
      else oops('The summary video could not be made. Please try again.', 'Özet videosu oluşturulamadı. Lütfen tekrar deneyin.', 'RM-612', e);
    } finally { busy = null; prog.hidden = true; btn.disabled = false; if (seen) play(); }
  }

  btn.onclick = make;
  $('#sumCancel').onclick = () => busy?.abort();
  document.querySelectorAll('[data-sum]').forEach(b => (b.onclick = () => setShape(b.dataset.sum)));
  setShape(shape);

  return async function refresh() {
    const ride = getRide();
    card.hidden = !ride;
    if (!ride) return;
    await loadFonts();
    const first = !data;
    data = summaryData(ride, L, getTz(), { full });
    if (!busy) clearResult();
    if (first || seen) play();
  };
}
