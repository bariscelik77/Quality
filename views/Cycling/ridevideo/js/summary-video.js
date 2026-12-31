// "Activity story": a 6 second video of just the animated ride card, made from the activity file alone,
// no camera video needed (port of the phone app 0.9.21). Used by the free page (basic card) and the Pro page (full card).
// The on/off list decides what the card shows; a reel that ends with the card shows the same.
// "Save as picture" gives the finished card as a PNG, in the same format.
import { summaryData, drawSummary, CARD_LEN, CARD_VIDEO_LEN, STORY_ITEMS } from './summary.js';
import { loadFonts } from './overlay.js';
import { encodeVideo, canEncode } from './encode.js';
import { renderVideo } from './render.js';
import { keepAwake } from './awake.js';
import { initGoHome } from './go-home.js';
import { initShare } from './share.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const SIZES = { vertical: [1080, 1920], landscape: [1920, 1080] };

/**
 * getRide() → the loaded ride or null; getTz() → camera time zone; items = the saved on/off choices, changed here;
 * getTitle(), setTitle(text); changed() after any choice.
 */
export function initStory({ getRide, getTz, items, getTitle, setTitle, changed, full, L, toast, oops, onDone }) {
  const cv = $('#sumPreview'), g = cv.getContext('2d'), prog = $('#sumProg'), out = $('#sumResult'), dlg = $('#storyDlg'), again = $('#sumAgain'), picDlg = $('#picDlg');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shape = 'vertical', data = null, on = false, t0 = 0, busy = null, url = null, running = false, picUrl = null, picFile = null;
  const goHome = initGoHome({ home: '#sumHome', download: '#sumLink', L, toast });
  const share = initShare({ box: '#sumShare', download: '#sumLink', full, L, toast });

  /** what the card shows now (also used for the card at the end of a reel) */
  const card = () => { const r = getRide(); return r ? summaryData(r, L, getTz(), { full, items, title: getTitle() }) : null; };
  const draw = t => { if (!data) return; const [W, H] = SIZES[shape]; g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); drawSummary(g, data, t, W, H); };
  const loop = now => {
    if (!on || !data) { running = false; return; }
    const t = (now - t0) / 1000;
    draw(Math.min(t, CARD_LEN));
    if (t < CARD_LEN) requestAnimationFrame(loop); else running = false; // then the finished card stays
  };
  function play() { t0 = performance.now(); if (!running) { running = true; requestAnimationFrame(loop); } }

  function setShape(s) {
    shape = s;
    const [W, H] = SIZES[s]; cv.width = W / 2; cv.height = H / 2;
    $$('[data-sum]').forEach(b => { b.classList.toggle('on', b.dataset.sum === s); b.setAttribute('aria-pressed', b.dataset.sum === s); });
    if (!running) draw(CARD_LEN);
  }
  function list() {
    const r = getRide();
    if (!r) return;
    const stats = data.stats.map(x => x.key);
    $('#storyItems').innerHTML = STORY_ITEMS.filter(x => x[4](r)).map(([k, en, tr, pro]) => {
      const name = L(en, tr);
      if (pro && !full) return `<button type="button" class="sw locked" data-pro><span>${name}</span><b class="pro">PRO</b></button>`;
      const checked = items[k] ?? (k !== 'power' || stats.includes('power'));
      return `<label class="sw"><span>${name}</span><input type="checkbox" role="switch" data-item="${k}"${checked ? ' checked' : ''}></label>`;
    }).join('');
    $$('#storyItems [data-item]').forEach(c => (c.onchange = () => { items[c.dataset.item] = c.checked; data = card(); draw(CARD_LEN); changed(); }));
  }
  function clearResult() { out.hidden = true; goHome.hide(); share.hide(); $('#sumVideo').removeAttribute('src'); if (url) URL.revokeObjectURL(url); url = null; }

  const fileName = (tall = 'reel') => `${items.date === false ? '' : `${new Date((getRide().t0 + getTz() * 3600) * 1000).toISOString().slice(0, 10)}_`}activity_story_${shape === 'landscape' ? '16x9' : tall}`;

  /** the finished card as a still picture, full size, to download or share */
  async function picture() {
    if (!getRide()) return;
    try {
      await loadFonts();
      data = card();
      const [W, H] = SIZES[shape], c = Object.assign(document.createElement('canvas'), { width: W, height: H });
      drawSummary(c.getContext('2d'), data, CARD_VIDEO_LEN, W, H);
      const blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
      if (picUrl) URL.revokeObjectURL(picUrl);
      picUrl = URL.createObjectURL(blob); picFile = new File([blob], `${fileName('9x16')}.png`, { type: 'image/png' });
      const img = $('#picImg'), a = $('#picLink');
      img.src = picUrl; img.width = W; img.height = H;
      a.href = picUrl; a.download = picFile.name;
      $('#picShare').hidden = !navigator.canShare?.({ files: [picFile] });
      if (!picDlg.open) picDlg.showModal();
    } catch (e) { oops('The picture could not be made. Please try again.', 'Görsel oluşturulamadı. Lütfen tekrar deneyin.', 'RM-613', e); }
  }
  async function sharePicture() {
    try { await navigator.share({ files: [picFile] }); }
    catch (e) { if (e.name !== 'AbortError') { picDlg.close(); oops('The picture could not be shared. Download it instead.', 'Görsel paylaşılamadı. Bunun yerine indirin.', 'RM-614', e); } }
  }

  async function make() {
    if (!dlg.open) dlg.showModal();
    if (busy || !getRide()) return;
    const exact = canEncode();
    if (!exact && !window.MediaRecorder) { dlg.close(); return oops('This browser cannot make videos. Use Chrome or Edge on a computer.', 'Bu tarayıcı video yapamıyor. Bilgisayarda Chrome veya Edge kullanın.', 'RM-611'); }
    const ac = busy = new AbortController(), [W, H] = SIZES[shape], bar = prog.querySelector('.bar'), lbl = prog.querySelector('.lbl');
    const name = fileName();
    data = card(); // the time zone may have changed since the file was added
    clearResult(); again.hidden = true; prog.hidden = false; bar.style.width = '0'; dlg.dataset.busy = '1';
    try {
      const job = { clips: [], segments: [], tracks: new Map(), layout: { W, H }, card: data, cardLen: CARD_VIDEO_LEN, camVol: 0, signal: ac.signal,
        onProgress: p => { bar.style.width = `${p * 100}%`; lbl.textContent = `${L('Making the video', 'Video hazırlanıyor')}… ${Math.round(p * 100)}%`; } };
      const r = await keepAwake(() => (exact ? encodeVideo : renderVideo)(job));
      url = URL.createObjectURL(r.blob);
      $('#sumVideo').src = url;
      const a = $('#sumLink'); a.href = url; a.download = `${name}.${r.ext}`;
      a.textContent = L(`Save video (${r.ext.toUpperCase()})`, `Videoyu kaydet (${r.ext.toUpperCase()})`);
      out.hidden = false; goHome.show(); share.show({ blob: r.blob, name: a.download });
      window.gtag?.('event', 'video_made', { mode: 'summary', shape, seconds: CARD_VIDEO_LEN }); // anonymous usage count, no personal data
      onDone?.();
    } catch (e) {
      if (e.name === 'AbortError') { toast(L('Cancelled.', 'İptal edildi.')); dlg.close(); }
      else { oops('The story could not be made. Please try again.', 'Hikâye oluşturulamadı. Lütfen tekrar deneyin.', 'RM-612', e); again.hidden = false; }
    } finally { busy = null; delete dlg.dataset.busy; prog.hidden = true; }
  }

  $('#sumCancel').onclick = () => busy?.abort();
  $('#sumPlay').onclick = play; $('#sumPic').onclick = picture; $('#picShare').onclick = sharePicture; again.onclick = make;
  $('#storyTitle').oninput = e => { setTitle(e.target.value); data = card(); draw(CARD_LEN); };
  $('#storyTitle').onchange = () => changed();
  $$('[data-sum]').forEach(b => (b.onclick = () => setShape(b.dataset.sum)));
  setShape(shape);

  return {
    card, make,
    show(v) { const was = on; on = v; if (on && !was) { $('#storyTitle').value = getTitle() ?? ''; data = card(); list(); setShape(shape); still ? draw(CARD_LEN) : play(); } },
    /** call when the file, the time zone or the language changed */
    async refresh() {
      const r = getRide();
      data = card();
      if (!r) return;
      $('#storyFile').textContent = r.fileName || '';
      $('#storyTitle').value = getTitle() ?? '';
      list();
      await loadFonts();
      if (on && !running) draw(CARD_LEN);
    },
  };
}
