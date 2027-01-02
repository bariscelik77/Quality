// The editor's frame ("Idea D"), shared by the free page and the Pro page:
//   start  = "What would you like to make?" · reel = preview left, four tools right · story = the ride card on its own.
// Also here because both pages need the same: the strip of moments under the preview, the files and timing list,
// the status line, the crop, and the pop-up windows (export, help).
import { createPlayer, createThumbs } from './player.js';
import { fmtTime, camera } from './overlay.js';
import { fmtNaive, parseNaive } from './sync.js';
import { units } from './units.js';
import { ACTIVITY_EXT } from './telemetry.js';
import { clipOrder } from './highlights.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = t => fmtTime(t + 0.02).replace(/^0(\d:)/, '$1');
const OK = '<svg class="st ok" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.2"/><path d="M6.4 10.3l2.5 2.5 4.8-5.3"/></svg>';
const WARN = '<svg class="st warn" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.2"/><path d="M10 5.6v5.6M10 14v.4"/></svg>';

/** part of a clip that lies inside the activity, 0..1 */
export const covered = (c, ride) => (c.startUtc == null ? 0 : Math.max(0, Math.min(c.startUtc + c.duration, ride.t1) - Math.max(c.startUtc, ride.t0)) / c.duration);
/** no overlap with the activity, and the rider has not said to keep it without stats */
export const needsCheck = (c, ride) => !!ride && !c.noStats && covered(c, ride) < 0.05;

/**
 * x = { st, S, save, L, toast, getSegs, getCard, label, title, after,
 *       removeClip(clip) takes a video out of the project, retime() after a start time was typed, resync() after the shift changed, repick() after a clip's stats were switched,
 *       rebuild() when the format changed, story (from summary-video.js), exportNow(view) }
 */
export function initStudio(x) {
  const { st, S, save, L } = x;
  const thumbs = createThumbs(), canvas = $('#preview');
  const P = createPlayer({ canvas, st, S, getSegs: x.getSegs, getCard: x.getCard, label: x.label, title: x.title, after: x.after, onChange: () => { strip(); transport(); } });
  let view = 'start', pick = null; // pick = the clip whose timing is open

  // ---------- views, tools, windows ----------
  function setView(v) {
    view = v; document.body.dataset.view = v;
    if (v !== 'reel') P.pause();
    const make = $('#exportBtn');
    make.hidden = v === 'start'; make.textContent = v === 'story' ? L('Export story', 'Hikâyeyi dışa aktar') : L('Export video', 'Videoyu dışa aktar');
    $('#proj').hidden = v === 'start'; $('#proj').open = false;
    $$('#proj [data-go]').forEach(b => { b.setAttribute('aria-current', b.dataset.go === v); b.disabled = b.dataset.go === 'story' ? !st.ride : !st.clips.length; });
    x.story?.show(v === 'story');
  }
  function setTab(name) {
    $$('[data-tab]').forEach(b => { const on = b.dataset.tab === name; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); });
    $$('.tab').forEach(t => (t.hidden = t.id !== `tab-${name}`));
    $('.tab-body').scrollTop = 0;
    if (name !== 'files' && pick != null) { pick = null; files(); P.reel(); }
  }
  $$('[data-tab]').forEach(b => (b.onclick = () => setTab(b.dataset.tab)));
  $$('[data-go]').forEach(b => (b.onclick = () => setView(b.dataset.go)));
  $('#exportBtn').onclick = () => { P.pause(); x.exportNow(view); };
  document.addEventListener('click', e => { if (!e.target.closest('#proj')) $('#proj').open = false; });

  const open = id => { const d = $(id); if (!d.open) d.showModal(); };
  $$('dialog').forEach(d => {
    d.addEventListener('cancel', e => { if (d.dataset.busy) e.preventDefault(); }); // a video is being made: Cancel is its own button
    d.addEventListener('click', e => { if (d.dataset.busy) return;
      const r = d.getBoundingClientRect(), out = e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
      if (out || e.target.closest('[data-close]')) d.close();
    });
  });
  $$('[data-help]').forEach(b => (b.onclick = () => open('#infoDlg')));
  // links to the privacy note open the window that holds it (js/signup.js unfolds the note)
  document.addEventListener('click', e => { if (e.target.closest?.('a[href="#privacy"]')) open('#infoDlg'); }, true);
  if (location.hash === '#privacy') open('#infoDlg');

  // ---------- "Add your activity file?": asked once, between choosing videos and the editor ----------
  let asking = null; // { read, done } while the question is open
  /** resolves when an activity file was read, or the visitor goes on without one. read(file) gives null or [en, tr, code, error] */
  function askActivity(read) {
    const n = st.clips.length;
    $('#askSub').textContent = L(`${n} ${n === 1 ? 'video' : 'videos'} added. Add the activity file of the same ride to show speed, heart rate and distance on the video.`,
      `${n} video eklendi. Videoda hız, nabız ve mesafe görünsün isterseniz aynı sürüşün etkinlik dosyasını ekleyin.`);
    $('#askMsg').hidden = true;
    open('#askDlg');
    return new Promise(done => { asking = { read, done }; });
  }
  /** a file chosen or dropped while the question is open; false = no question open */
  function answer(files) {
    if (!asking) return false;
    const file = [...files].find(f => ACTIVITY_EXT.test(f.name)) || files[0], btns = $$('#askDlg button');
    btns.forEach(b => (b.disabled = true));
    asking.read(file).then(bad => {
      if (!bad) return $('#askDlg').close();
      console.warn(`[${bad[2]}]`, bad[3]);
      $('#askMsg').textContent = `${L(bad[0], bad[1])} (${L('ref', 'kod')} ${bad[2]})`; $('#askMsg').hidden = false;
    }).finally(() => btns.forEach(b => (b.disabled = false)));
    return true;
  }
  $('#askPick').onclick = () => $('#askIn').click();
  $('#askSkip').onclick = () => $('#askDlg').close();
  $('#askIn').onchange = e => { if (e.target.files.length) answer([...e.target.files]); e.target.value = ''; };
  $('#askDlg').addEventListener('close', () => { const a = asking; asking = null; a?.done(); });

  // ---------- preview: play, strip of moments, full screen, format, crop ----------
  const playBtn = $('#playBtn'), scrub = $('#scrub'), bar = $('#strip');
  let stripKey = '', scrubbing = false;
  playBtn.onclick = P.toggle;
  function transport() {
    const src = P.mode === 'source', segs = P.segs, n = segs.length;
    playBtn.classList.toggle('playing', P.playing); playBtn.setAttribute('aria-label', P.playing ? L('Pause', 'Duraklat') : L('Play', 'Oynat'));
    bar.hidden = src; $('#srcBar').hidden = !src;
    const same = n && segs.every(s => Math.abs(s.dur - segs[0].dur) < 0.01);
    $('#cutInfo').textContent = src || !n ? '' : S.mode === 'full' ? L('Full video', 'Tüm video')
      : L(`${n} ${n === 1 ? 'moment' : 'moments'}`, `${n} an`) + (same ? ` • ${L(`${+segs[0].dur.toFixed(2)} s each`, `her biri ${+segs[0].dur.toFixed(2)} sn`)}` : '');
    if (src) $('#srcName').textContent = st.clips[P.clip]?.name || '';
  }
  function strip() {
    const segs = P.segs, key = segs.map(s => `${s.clip}:${s.start.toFixed(2)}:${s.dur.toFixed(2)}`).join('|') + `|${!!P.card}|${camera.rot}|${window.I18N?.lang}`;
    if (key === stripKey) return;
    stripKey = key;
    bar.classList.toggle('many', segs.length > 14);
    bar.innerHTML = segs.map((s, i) => `<i class="mom" style="flex-grow:${s.dur}"><b>${i + 1}</b></i>`).join('')
      + (P.card ? `<i class="mom end" style="flex-grow:${Math.min(4, P.clipsLen / 4)}"><b>${L('Story', 'Hikâye')}</b></i>` : '') + '<span class="ph" aria-hidden="true"></span>';
    const step = Math.max(1, Math.ceil(segs.length / 40)); // a long auto edit gets a picture on every second or third moment
    segs.forEach((s, i) => { if (i % step === 0) paint(bar.children[i], s); });
  }
  const paint = async (el, s) => { const u = await thumbs.get(st.clips[s.clip], s.start + s.dur / 2); if (u) el.style.backgroundImage = `url(${u})`; };
  const momentAt = i => { const el = bar.children[i]; return el ? [el.offsetLeft, el.offsetWidth] : [0, 0]; };
  function playhead() {
    if (P.mode === 'source') {
      const c = st.clips[P.clip];
      $('#timeLbl').textContent = `${short(P.time)} / ${short(c.duration)}`;
      if (!scrubbing) scrub.value = String(Math.round((P.time / c.duration) * 1000));
      return;
    }
    const n = P.segs.length, ph = bar.lastElementChild;
    $('#timeLbl').textContent = `${short(P.time)} / ${short(P.total)}`;
    if (!n || !ph) return;
    const k = P.k, [l, w] = momentAt(k), f = k < n ? (P.time - P.offsets[k]) / P.segs[k].dur : (P.time - P.clipsLen) / Math.max(0.1, P.total - P.clipsLen);
    ph.style.transform = `translateX(${(l + w * Math.min(1, Math.max(0, f))).toFixed(1)}px)`;
    [...bar.children].forEach((e, i) => e.classList.toggle('on', i === k));
    if (P.playing && bar.scrollWidth > bar.clientWidth && (l < bar.scrollLeft || l + w > bar.scrollLeft + bar.clientWidth)) bar.scrollLeft = l - 20;
    bar.setAttribute('aria-valuemax', Math.round(P.total)); bar.setAttribute('aria-valuenow', Math.round(P.time)); bar.setAttribute('aria-valuetext', `${short(P.time)}`);
  }
  const stripTime = e => {
    const px = e.clientX - bar.getBoundingClientRect().left + bar.scrollLeft, n = P.segs.length, m = n + (P.card ? 1 : 0);
    for (let i = 0; i < m; i++) {
      const [l, w] = momentAt(i);
      if (px <= l + w || i === m - 1) { const f = Math.min(0.999, Math.max(0, (px - l) / w)); return i < n ? P.offsets[i] + f * P.segs[i].dur : P.clipsLen + f * (P.total - P.clipsLen); }
    }
    return 0;
  };
  bar.addEventListener('pointerdown', e => { if (!P.segs.length) return; P.pause(); scrubbing = true; bar.setPointerCapture(e.pointerId); P.seek(stripTime(e)); });
  bar.addEventListener('pointermove', e => { if (scrubbing && bar.hasPointerCapture(e.pointerId)) P.seek(stripTime(e)); });
  ['pointerup', 'pointercancel'].forEach(ev => bar.addEventListener(ev, () => (scrubbing = false)));
  scrub.oninput = () => { scrubbing = true; P.seek((scrub.value / 1000) * st.clips[P.clip].duration); };
  scrub.onchange = () => (scrubbing = false);
  $('#srcBack').onclick = () => { pick = null; files(); P.reel(); };
  document.addEventListener('keydown', e => {
    if (view !== 'reel' || document.querySelector('dialog[open]') || e.target.matches('input, select, textarea')) return;
    if (e.code === 'Space' && !e.target.closest('button, summary, a')) { e.preventDefault(); P.toggle(); }
    const step = P.mode === 'source' ? 5 : 1;
    if (e.code === 'ArrowLeft') P.seek(P.time - step);
    if (e.code === 'ArrowRight') P.seek(P.time + step);
  });
  $('#fullBtn').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : $('#viewer').requestFullscreen?.().catch(() => {}));

  function showFormat() {
    const tall = S.kind !== 'landscape';
    $$('[data-fmt]').forEach(b => { const on = (b.dataset.fmt === 'tall') === tall; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $$('[data-kind]').forEach(b => { const on = b.dataset.kind === S.kind; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('#framing').hidden = !tall; $('#panRow').hidden = S.kind !== 'vertical-crop'; $('#panIn').value = camera.pan;
  }
  const setKind = k => { S.kind = k; if (k !== 'landscape') S.tall = k; save(); showFormat(); x.rebuild(); };
  $$('[data-fmt]').forEach(b => (b.onclick = () => setKind(b.dataset.fmt === 'tall' ? S.tall || 'vertical-crop' : 'landscape')));
  $$('[data-kind]').forEach(b => (b.onclick = () => setKind(b.dataset.kind)));
  camera.pan = Number.isFinite(S.pan) ? S.pan : 0.5;
  const setPan = p => { camera.pan = S.pan = Math.min(1, Math.max(0, p)); $('#panIn').value = camera.pan; };
  $('#panIn').oninput = e => { setPan(+e.target.value); save(); };
  // drag the picture sideways to choose which part of it fills the tall frame (the numbers have their own drag on the Pro page)
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (S.kind !== 'vertical-crop' || e.defaultPrevented) return;
    drag = { x: e.clientX, pan: camera.pan }; canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const v = P.v, w = canvas.getBoundingClientRect().width, side = camera.rot % 180 !== 0, vw = side ? v.videoHeight : v.videoWidth, vh = side ? v.videoWidth : v.videoHeight;
    const spare = (vw * 16) / (vh * 9) - 1; // how many frame widths are cut away
    if (spare > 0.01) setPan(drag.pan - (e.clientX - drag.x) / w / spare);
  });
  ['pointerup', 'pointercancel'].forEach(ev => canvas.addEventListener(ev, () => { if (drag) { drag = null; save(); } }));

  // ---------- files and timing ----------
  const badClips = () => st.clips.map((c, i) => i).filter(i => needsCheck(st.clips[i], st.ride));
  function status() {
    const el = $('#status'), bad = badClips().length, off = st.clips.filter(c => c.noStats).length, n = st.clips.length - off;
    if (!st.ride) el.innerHTML = `<b>${L('Video only', 'Yalnızca video')}</b> <button type="button" class="link" data-add>+ ${L('Add activity file', 'Etkinlik dosyası ekle')}</button>`;
    else if (bad) el.innerHTML = `${WARN}<b class="warn">${L(`${bad} ${bad === 1 ? 'clip needs' : 'clips need'} a timing check`, `${bad} klibin zamanı kontrol edilmeli`)}</b> <button type="button" class="link" data-check>${L('Check timing', 'Zamanı kontrol et')} ›</button>`;
    else el.innerHTML = `${OK}<b class="ok">${L(`${n} ${n === 1 ? 'clip' : 'clips'} matched`, `${n} klip eşleşti`)}${off ? L(`, ${off} without stats`, `, ${off} rakamsız`) : ''}</b> <button type="button" class="link" data-check>${L('Check timing', 'Zamanı kontrol et')} ›</button>`;
    el.querySelector('[data-add]')?.addEventListener('click', () => $('#gpxIn').click());
    el.querySelector('[data-check]')?.addEventListener('click', () => check());
  }
  /** opens the timing tools on a clip: the one asked for, else the first with a problem, else the one on screen */
  function check(i = badClips()[0] ?? P.clip) {
    pick = i; setTab('files'); files();
    const c = st.clips[i], r = st.ride;
    // start where the clip and the activity overlap, so there are numbers to compare
    const at = r && covered(c, r) > 0 ? (Math.max(c.startUtc, r.t0) + Math.min(c.startUtc + c.duration, r.t1)) / 2 - c.startUtc : c.duration / 2;
    P.source(i, at);
  }
  function files() {
    const r = st.ride, s = r?.summary();
    $('#rideLine').innerHTML = r ? `<b>${esc(st.rideFile)}</b> • ${units.dist(s.km).toFixed(1)} ${units.distUnit} • ${fmtTime(s.moving)}${r.has.hr ? '' : ` • ${L('no heart rate in this file', 'bu dosyada nabız yok')}`}` : L('No activity file: the video has no numbers.', 'Etkinlik dosyası yok: videoda rakam yok.');
    const outTxt = c => L(`Remove ${c.name} from this project`, `${c.name} videosunu projeden çıkar`);
    // listed in recording order, as on the timeline under the preview (st.clips keeps the order the videos were
    // added in after a timing change, so the list must not follow it)
    $('#fileList').innerHTML = clipOrder(st.clips, true).map(i => {
      const c = st.clips[i], bad = needsCheck(c, r), txt = !r ? `${short(c.duration)} • ${c.width}×${c.height}` : c.noStats ? L('Kept without stats', 'Rakamsız kullanılıyor') : bad ? L('No overlap with the activity', 'Etkinlikle örtüşmüyor') : L('Time overlap found', 'Zamanı eşleşti');
      return `<li><button type="button" data-clip="${i}" class="${pick === i ? 'on' : ''}"><i class="pic"></i><span class="nm" title="${esc(c.name)}">${esc(c.name)}<small class="${!r || c.noStats ? '' : bad ? 'warn' : 'ok'}">${txt}</small></span>${!r || c.noStats ? '' : bad ? WARN : OK}</button><button type="button" class="out" data-out="${i}" title="${esc(outTxt(c))}" aria-label="${esc(outTxt(c))}">✕</button></li>`;
    }).join('');
    $$('#fileList [data-clip]').forEach(b => {
      const i = +b.dataset.clip, c = st.clips[i];
      thumbs.get(c, c.duration / 2).then(u => { if (u) b.querySelector('.pic').style.backgroundImage = `url(${u})`; });
      b.onclick = () => (r ? check(i) : P.source(i));
    });
    $$('#fileList [data-out]').forEach(b => (b.onclick = () => {
      const i = +b.dataset.out, at = $$('#fileList .out').indexOf(b);
      pick = null; x.removeClip(st.clips[i]);
      if (st.clips.length) $$('#fileList .out')[Math.min(at, st.clips.length - 1)]?.focus(); // the keyboard stays in the list
    }));
    const c = st.clips[pick], on = !!(r && c);
    if (!c) pick = null;
    $('#adjust').hidden = !on; $('#fileInfo').hidden = on;
    if (!on) return;
    $('#adjName').textContent = L(`Adjust ${c.name}`, `${c.name} zamanı`);
    const inp = $('#adjTime');
    if (document.activeElement !== inp) inp.value = c.startLocal != null ? fmtNaive(c.startLocal) : '';
    const loc = t => fmtNaive(t + st.tz * 3600);
    $('#adjWin').textContent = `${loc(r.t0)} – ${loc(r.t1).slice(11)}`;
    const keep = $('#adjKeep');
    keep.hidden = !c.noStats && !needsCheck(c, r);
    keep.textContent = c.noStats ? L('Show the numbers on this clip again', 'Bu klipte rakamları yeniden göster') : L('Keep this clip without stats', 'Bu klibi rakamsız kullan');
    $('#stampRow').hidden = !badClips().length && !st.clips.some(k => k.cands?.some(q => q.source === 'date on video'));
  }
  $('#adjTime').onchange = e => {
    const c = st.clips[pick];
    if (!c) return;
    const t = e.target.value.trim() ? parseNaive(e.target.value) : null;
    if (e.target.value.trim() && t == null) return x.toast(L('Use YYYY-MM-DD HH:MM:SS', 'Biçim: YYYY-AA-GG SS:DD:ss'));
    c.typed = t; c.noStats = false; e.target.blur(); x.retime(); check(st.clips.indexOf(c));
  };
  $('#adjKeep').onclick = () => { const c = st.clips[pick]; c.noStats = !c.noStats; x.repick(); refresh(); };
  $('#adjDone').onclick = () => { pick = null; files(); P.reel(); };

  /** the line under the preview: only says something when the timing can be compared or the numbers are off */
  function note() {
    const el = $('#nowLbl'), c = st.clips[P.clip];
    let t = '';
    if (c && st.ride && !S.showData) t = L('Activity data is turned off for this video.', 'Bu video için etkinlik verileri kapalı.');
    else if (c?.noStats) t = L(`${c.name} • Stats off`, `${c.name} • Rakamlar kapalı`);
    else if (c && st.ride && P.mode === 'source') {
      const u = c.startUtc == null ? null : c.startUtc + P.clipTime;
      t = u != null && u >= st.ride.t0 && u <= st.ride.t1 ? L(`Ride time ${fmtTime(u - st.ride.t0)}: do speed and heart rate match the picture?`, `Sürüş zamanı ${fmtTime(u - st.ride.t0)}: hız ve nabız görüntüyle uyuşuyor mu?`)
        : L('This moment is outside the ride data.', 'Bu an sürüş verisinin dışında.');
    }
    if (el.textContent !== t) el.textContent = t;
    el.hidden = !t;
  }

  /** call when files, timing or language changed */
  function refresh() {
    if (st.clips.length) { status(); files(); }
    $('#projName').textContent = $('#titleIn').value || st.ride?.name || st.clips[0]?.name || '';
    showFormat(); transport();
    setView(view === 'start' || (view === 'reel' && !st.clips.length) || (view === 'story' && !st.ride) ? (st.clips.length ? 'reel' : st.ride ? 'story' : 'start') : view);
  }
  /** right after files were added: open where the visitor can go on */
  function arrive({ videos }) {
    refresh();
    if (!videos) { if (st.ride && !st.clips.length) setView('story'); else if (badClips().length) check(); return; }
    setView('reel');
    if (badClips().length) check(); else setTab('moments');
  }
  function clear() { P.clear(); thumbs.clear(); pick = null; stripKey = ''; bar.innerHTML = ''; setView('start'); }

  (function loop(now) { if (view === 'reel') { P.frame(now); if (st.clips.length) { playhead(); note(); } } requestAnimationFrame(loop); })(performance.now());
  setView('start'); setTab('files'); showFormat();
  return { P, thumbs, setView, setTab, refresh, arrive, clear, open, check, askActivity, answer, get view() { return view; }, get stats() { return badClips(); } };
}
