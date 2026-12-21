// Reelmetry Pro (private page pro.html): every feature unlocked. Copy of the app before the free-tier lock (PR #14); settings kept apart from the free version.
// Reelmetry (web) — main UI.
import { loadRideFile, ACTIVITY_EXT } from './telemetry.js';
import { SPORTS, detectSport, presetStyle } from './fields.js';
import { drawStamp } from './brand.js';
import { probe, findCandidates, readStampCandidate, resolveSync, applySync, fixEndTimes, STAMP_BOX, fmtNaive, parseNaive } from './sync.js';
import { Overlay, makeLayout, sourceCrop, drawCamera, loadFonts, fmtTime, camera } from './overlay.js';
import { findHighlights, fullSegments, clipOrder } from './highlights.js';
import { autoEdit, spreadMoments, swapMoment, assignFx, rng } from './edit.js';
import { FxComposer, FX_NAMES } from './fx.js';
import { analyseBeats } from './beats.js';
import { renderVideo, pickMime } from './render.js';
import { encodeVideo, prepareTracks, canEncode } from './encode.js';
import { ProOverlay, LOOKS, PLACES, MAP_LOOKS, GAUGES, FIELDS, FIELD_TR, DEFAULT_PREFS, hasPlace, gaugesFor, gaugeFor, applyPrefs, proPreset, shows, loadLookFonts } from './looks.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const L = (en, tr) => (window.I18N ? window.I18N.L(en, tr) : en);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => fmtTime(t).replace(/^0(\d:)/, '$1');
const parseTime = s => { const p = String(s).trim().split(':').map(Number); return !s || p.some(n => !Number.isFinite(n)) ? null : p.reduce((a, b) => a * 60 + b, 0); };
let toastT;
const toast = (m, ms = 3500) => { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); };

// ---------- settings ----------
const DEF = { kind: 'landscape', mode: 'highlights', hlLen: 60, hlClip: 5, tz: -new Date().getTimezoneOffset() / 60, maxHr: 185, stamp: 'off', musicVol: 0.7, camVol: 0.4, showTitle: true, brand: true,
  pace: 'snappy', trans: 'mixed', fxZoom: true, fxShake: true, keepOrder: true, showLabels: false, showData: true, place: {}, ov: DEFAULT_PREFS };
let S = { ...DEF };
try { S = { ...DEF, ...JSON.parse(localStorage.getItem('reelmetry-pro') || '{}') }; } catch {}
S.ov = { ...DEFAULT_PREFS, ...(S.ov || {}) };
S.rot = [0, 90, 180, 270].includes(+S.rot) ? +S.rot : 0; camera.rot = S.rot;
const save = () => { try { localStorage.setItem('reelmetry-pro', JSON.stringify(S)); } catch {} };

// ---------- state ----------
const st = { clips: [], ride: null, rideFile: '', sport: 'cycling', tz: S.tz, offset: 0, cur: 0, overlay: null, layout: null, segs: [], music: null, rendering: null, busy: false,
  seed: (Math.random() * 2 ** 31) | 0, beats: null, banned: [], fx: null, drag: null, hover: false };
/** activity data drawn on the video? (needs an activity file, and the user can turn it off) */
const dataOn = () => !!st.ride && S.showData;
const v = $('#srcVideo'), canvas = $('#preview'), ctx = canvas.getContext('2d');

// ---------- files ----------
async function addFiles(files) {
  const vids = [...files].filter(f => f.type.startsWith('video/') || /\.(mp4|mov|mkv|avi)$/i.test(f.name));
  const gpx = [...files].find(f => ACTIVITY_EXT.test(f.name));
  if (gpx) {
    try {
      st.ride = await loadRideFile(gpx); st.rideFile = gpx.name; st.sport = detectSport(st.ride.type); $('#sportSel').value = st.sport;
      if (!$('#titleIn').value) $('#titleIn').value = st.ride.name;
    }
    catch (e) { toast(e.message, 6000); }
  }
  for (const f of vids) {
    if (st.clips.some(c => c.name === f.name && c.file.size === f.size)) continue;
    try { st.clips.push(await probe(f)); } catch (e) { toast(`${f.name}: ${e.message}`, 6000); }
  }
  for (const c of st.clips) if (!c.cands) await findCandidates(c);
  fixEndTimes(st.clips); // phones that store when recording stopped (Samsung and most Android phones)
  autoSync();
  st.clips.sort((a, b) => (a.startUtc ?? 9e12) - (b.startUtc ?? 9e12));
  refreshFiles();
  showViewer();
}

// optional: read the date/time some cameras print in the corner of the picture
async function readStamps() {
  const todo = st.clips;
  if (!todo.length || st.busy) return;
  const prog = $('#syncProg'), bar = prog.querySelector('.bar'), lbl = prog.querySelector('.lbl');
  prog.hidden = false; st.busy = true; let found = 0;
  for (let k = 0; k < todo.length; k++) {
    const c = todo[k];
    if (await readStampCandidate(c, STAMP_BOX, f => {
      bar.style.width = `${((k + f) / todo.length) * 100}%`;
      lbl.textContent = L(`Reading the date on the video: ${c.name}`, `Videodaki tarih okunuyor: ${c.name}`);
    })) found++;
  }
  prog.hidden = true; st.busy = false;
  toast(found ? L(`Date read on ${found} of ${todo.length} videos.`, `${todo.length} videonun ${found} tanesinde tarih okundu.`)
    : L('No date found on the videos.', 'Videolarda tarih bulunamadı.'));
  autoSync();
}

function autoSync() {
  if (st.ride && st.clips.length) {
    st.tz = resolveSync(st.clips, st.ride, +S.tz);
    S.tz = st.tz; save();
  }
  resync();
}

function resync() {
  applySync(st.clips, st.tz, st.offset, st.ride);
  $('#tzIn').value = st.tz; showOffset();
  refreshSync(); rebuildOverlay(); refreshHighlights();
}

/** offset = whole minutes (number box) + seconds (slider, ±30 s) */
function showOffset(all = true) {
  if (all) { const min = Math.trunc(st.offset / 60); $('#offMin').value = min; $('#offIn').value = st.offset - min * 60; }
  const sign = st.offset < 0 ? '−' : '+', a = Math.abs(st.offset);
  $('#offLbl').textContent = a >= 60 ? `${sign}${Math.floor(a / 60)} min ${(a % 60).toFixed(1)} s` : `${sign}${a.toFixed(1)} s`;
}

function refreshFiles() {
  const rows = st.clips.map(c => `<li><span class="k">${L('VIDEO', 'VİDEO')}</span><span class="nm" title="${esc(c.name)}">${esc(c.name)}</span><span class="meta">${fmt(c.duration)} · ${c.width}×${c.height}</span></li>`);
  if (st.ride) rows.unshift(`<li><span class="k gpx">${esc(st.rideFile.split('.').pop().toUpperCase())}</span><span class="nm">${esc(st.rideFile)}</span><span class="meta">${st.ride.has.hr ? L('with heart rate', 'nabız var') : L('no heart rate', 'nabız yok')}</span></li>`);
  $('#fileList').innerHTML = rows.join('');
  const s = st.ride?.summary();
  $('#stats').hidden = !s;
  $('#sportRow').hidden = !s;
  if (s) $('#stats').innerHTML = [
    [L('Distance', 'Mesafe'), `${s.km.toFixed(1)} km`], [L('Moving', 'Hareket'), fmtTime(s.moving)], [L('Climb', 'Tırmanış'), `${s.gain.toFixed(0)} m`],
    [L('Avg speed', 'Ort. hız'), `${s.avgSpeed.toFixed(1)} km/h`], [L('Avg HR', 'Ort. nabız'), s.avgHr ? `${s.avgHr.toFixed(0)} bpm` : '–'], [L('Max HR', 'Maks. nabız'), s.maxHr ? `${s.maxHr.toFixed(0)} bpm` : '–'],
  ].map(([k, val]) => `<div><small>${k}</small><b>${val}</b></div>`).join('');
  $('#syncCard').hidden = !(st.ride && st.clips.length);
  $('#outCard').hidden = !st.clips.length; // video-only reels work without an activity file
  $('#noDataNote').hidden = !!st.ride; $('#dataChkRow').hidden = !st.ride; $('#ovStyle').hidden = !dataOn(); $('#ovPlace').hidden = !dataOn() || !classicBottom();
  if (dataOn()) drawStylePanel();
  const sel = $('#clipSel');
  sel.hidden = st.clips.length < 2;
  sel.innerHTML = st.clips.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join('');
  sel.value = String(st.cur);
}

const SRC = { 'video file': ['from the video file', 'video dosyasından'], 'file name': ['from the file name', 'dosya adından'],
  'file time': ['from the file time', 'dosya saatinden'], 'date on video': ['from the date on the video', 'videodaki tarihten'], typed: ['typed', 'elle'] };
const srcLabel = s => (SRC[s] ? L(...SRC[s]) : s);

function refreshSync() {
  if (!st.ride) return;
  const head = `<tr><th>${L('Video', 'Video')}</th><th>${L('Start (camera time)', 'Başlangıç (kamera saati)')}</th><th>${L('Covered', 'Kapsanan')}</th></tr>`;
  let anyBad = false;
  $('#clipTable').innerHTML = head + st.clips.map((c, i) => {
    let cov = 0;
    if (c.startUtc != null) cov = Math.max(0, Math.min(c.startUtc + c.duration, st.ride.t1) - Math.max(c.startUtc, st.ride.t0)) / c.duration;
    const bad = cov < 0.05; anyBad ||= bad;
    const val = c.startLocal != null ? fmtNaive(c.startLocal) : '';
    const note = bad ? `<span class="warn">${L('Not inside the activity: type the start time', 'Etkinliğin içinde değil: başlangıç saatini yazın')}</span>`
      : `<span class="ok">${esc(srcLabel(c.source))}</span>`;
    return `<tr><td>${esc(c.name)}</td><td><input data-man="${i}" value="${val}" placeholder="2026-01-31 08:00:00" aria-label="${L('Start time', 'Başlangıç saati')}">${note}</td><td>${c.startUtc == null ? '–' : `${Math.round(cov * 100)}%`}</td></tr>`;
  }).join('');
  $('#stampRow').hidden = !anyBad && !st.clips.some(c => c.cands?.some(x => x.source === 'date on video'));
  $$('[data-man]').forEach(inp => inp.addEventListener('change', () => {
    const c = st.clips[+inp.dataset.man];
    if (!inp.value.trim()) { c.typed = null; return autoSync(); }
    const s = parseNaive(inp.value);
    if (s == null) return toast(L('Use YYYY-MM-DD HH:MM:SS', 'Biçim: YYYY-AA-GG SS:DD:ss'));
    c.typed = s; autoSync();
  }));
}

// ---------- overlay + preview ----------
function rebuildOverlay() {
  const c = st.clips[st.cur];
  if (!c) return;
  const [, , cw, ch] = sourceCrop(c.width, c.height, S.stamp, STAMP_BOX);
  st.layout = makeLayout(S.kind, cw, ch);
  canvas.width = st.layout.W; canvas.height = st.layout.H;
  st.overlay = dataOn() ? new ProOverlay(st.ride, st.layout, { maxHr: +S.maxHr, title: $('#titleIn').value, tzHours: st.tz, prefs: S.ov, sport: st.sport, place: placeFor(S.kind) }) : null;
  st.fx = new FxComposer(st.layout.W, st.layout.H);
  $('#ovSize').value = placeFor(S.kind).s;
}

function showViewer() {
  if (!st.clips.length) return;
  $('#drop').hidden = true; $('#viewer').hidden = false;
  selectClip(st.cur);
}

function selectClip(i, t = null) {
  st.cur = i; $('#clipSel').value = String(i);
  const c = st.clips[i];
  if (v.src !== c.url) { v.src = c.url; v.addEventListener('loadedmetadata', () => { v.currentTime = t ?? Math.min(c.duration / 2, 300); }, { once: true }); }
  else if (t != null) v.currentTime = t;
  rebuildOverlay();
}

function loop() {
  const c = st.clips[st.cur];
  if (c && st.layout && v.readyState >= 2) {
    const crop = sourceCrop(v.videoWidth, v.videoHeight, S.stamp, STAMP_BOX);
    const seg = S.mode !== 'full' ? st.segs.find(s => !s.off && s.clip === st.cur && v.currentTime >= s.start && v.currentTime < s.start + s.dur) : null;
    // auto edit: the preview shows each clip's zoom and shake (transitions only appear in the rendered video)
    if (seg?.fx && st.fx) st.fx.frame(ctx, v, st.layout, crop, seg, v.currentTime - seg.start, false);
    else drawCamera(ctx, v, st.layout, crop);
    if (!st.overlay) {
      drawStamp(ctx, st.layout.W, st.layout.H); // the logo is always on in the free web version
      $('#nowLbl').innerHTML = st.ride ? L('Activity data is turned off for this video.', 'Bu video için etkinlik verileri kapalı.')
        : L('No activity file: the video will have no numbers. Add a GPX, TCX or FIT file to show them.', 'Etkinlik dosyası yok: videoda rakam olmayacak. Göstermek için GPX, TCX veya FIT dosyası ekleyin.');
    } else if (c.startUtc != null) {
      const t = c.startUtc + v.currentTime;
      st.overlay.draw(ctx, t, segLabel(seg));
      if (st.hover || st.drag) outlineOverlay();
      drawStamp(ctx, st.layout.W, st.layout.H); // the logo is always on in the free web version
      const inRide = t >= st.ride.t0 && t <= st.ride.t1;
      $('#nowLbl').innerHTML = inRide ? L(`Ride time <b>${fmtTime(t - st.ride.t0)}</b> · check that speed and heart rate match the picture`, `Sürüş zamanı <b>${fmtTime(t - st.ride.t0)}</b> · hız ve nabzın görüntüyle uyuştuğunu kontrol edin`)
        : L('This moment is outside the ride data.', 'Bu an sürüş verisinin dışında.');
    } else $('#nowLbl').textContent = L('Waiting for the clock stamp…', 'Saat damgası bekleniyor…');
    $('#timeLbl').textContent = `${fmt(v.currentTime)} / ${fmt(c.duration)}`;
    if (!scrubbing) $('#scrub').value = String(Math.round((v.currentTime / c.duration) * 1000));
  }
  requestAnimationFrame(loop);
}
let scrubbing = false;

// ---------- highlights / auto edit ----------
/** longest highlight video allowed: the synced footage (all footage without an activity file), and never more than 10 minutes */
const LEN_CAP = 600;
function maxLen() {
  const cov = st.ride
    ? st.clips.reduce((a, c) => a + (c.startUtc == null ? 0 : Math.max(0, Math.min(c.startUtc + c.duration, st.ride.t1) - Math.max(c.startUtc, st.ride.t0))), 0)
    : st.clips.reduce((a, c) => a + c.duration, 0);
  return Math.max(5, Math.min(LEN_CAP, Math.floor(cov)));
}
const clampLen = x => Math.round(Math.min(maxLen(), Math.max(5, Number.isFinite(x) && x > 0 ? x : 60)));

/** picks the clips again (settings changed, files changed, or "Shuffle") */
function refreshHighlights() {
  const list = $('#hlList');
  st.segs = []; st.banned = [];
  if (!st.clips.length || (st.ride && !st.clips.some(c => c.startUtc != null))) { list.innerHTML = ''; return; }
  const mx = maxLen(), len = Math.min(+S.hlLen || 60, mx);
  $('#hlLen').max = mx; $('#hlLen').value = len;
  $('#hlMax').textContent = L(`Type any length from 5 s up to ${fmt(mx)} (max)${mx < LEN_CAP ? (st.ride ? ', the synced footage' : ', all the footage') : ''}.`,
    `5 sn ile ${fmt(mx)} (en fazla) arasında istediğiniz uzunluğu yazın${mx < LEN_CAP ? (st.ride ? ' (senkronize görüntü kadar)' : ' (tüm görüntü kadar)') : ''}.`);
  try {
    if (S.mode === 'auto') {
      st.segs = autoEdit({ ride: st.ride, clips: st.clips, sport: st.sport, total: len, pace: S.pace, transition: S.trans, zoom: S.fxZoom, shake: S.fxShake,
        keepOrder: S.keepOrder, seed: st.seed, beats: st.music ? st.beats : null });
    } else if (st.ride) st.segs = findHighlights(st.ride, st.clips, len, +S.hlClip, st.sport);
    else {
      const n = Math.max(1, Math.floor(len / +S.hlClip + 1e-6));
      st.segs = spreadMoments(st.clips, Array(n).fill(+S.hlClip), rng(st.seed));
    }
    if (!st.segs.length) throw new Error(L('The clips are too short for this.', 'Klipler bunun için çok kısa.'));
    drawList();
  } catch (e) { list.innerHTML = `<li class="warn">${esc(e.message)}</li>`; }
  showBeat();
}

/** the clip list: each row can be dropped / kept again and swapped for another moment */
function drawList() {
  const list = $('#hlList'), keep = st.segs.filter(s => !s.off), tot = keep.reduce((a, s) => a + s.dur, 0);
  const at = s => (st.ride && s.utc != null ? fmtTime(s.utc - st.ride.t0) : `${L('Clip', 'Klip')} ${clipOrder(st.clips, true).indexOf(s.clip) + 1} · ${fmt(s.start)}`);
  const fxTxt = s => (s.fx ? ` <span class="fx">${s.dur.toFixed(2).replace(/0$/, '')} ${L('s', 'sn')} · ${L(...FX_NAMES[s.fx.tin])}${s.fx.zoom ? ' · ' + L(s.fx.zoom === 'in' ? 'zoom in' : 'zoom out', s.fx.zoom === 'in' ? 'yakınlaş' : 'uzaklaş') : ''}${s.fx.shake ? ' · ' + L('shake', 'sarsıntı') : ''}</span>` : '');
  list.innerHTML = `<li class="sum">${L(`${keep.length} clips · ${tot.toFixed(1)} s`, `${keep.length} klip · ${tot.toFixed(1)} sn`)}${st.segs.length > keep.length ? L(` (${st.segs.length - keep.length} dropped)`, ` (${st.segs.length - keep.length} çıkarıldı)`) : ''}</li>`
    + st.segs.map((s, i) => `<li data-i="${i}"${s.off ? ' class="off"' : ''}><span class="at">${at(s)}</span><span class="lb">${esc(trLabel(s.label || ''))}${fxTxt(s)}</span>`
      + `<span class="acts"><button type="button" data-act="drop" title="${s.off ? L('Keep', 'Geri al') : L('Drop', 'Çıkar')}">${s.off ? '↺' : '✕'}</button>`
      + `<button type="button" data-act="swap" title="${L('Swap for another moment', 'Başka bir anla değiştir')}"${s.off ? ' disabled' : ''}>↻</button></span></li>`).join('');
}

function listAction(i, act) {
  const s = st.segs[i];
  if (act === 'drop') { s.off = !s.off; drawList(); return; }
  const alt = swapMoment(st.segs, i, { ride: st.ride, clips: st.clips, banned: st.banned, seed: st.seed + i * 7919 + st.banned.length });
  if (!alt) return toast(L('No other moment left to swap in.', 'Yerine konacak başka an kalmadı.'));
  st.banned.push(s); st.segs[i] = alt;
  drawList(); selectClip(alt.clip, alt.start);
}

/** adds the moment at the playhead as a clip (length: the clip setting, or about one beat in an auto edit) */
function addMoment() {
  const c = st.clips[st.cur];
  if (!c) return;
  const auto = S.mode === 'auto', beat = auto && st.music && st.beats ? st.beats.period : null;
  const dur = auto ? (beat ? beat * Math.max(1, Math.round(0.75 / beat)) : 0.75) : +S.hlClip;
  const start = Math.max(0, Math.min(v.currentTime, c.duration - dur));
  if (st.ride && c.startUtc == null) return toast(L('This clip is not synced yet.', 'Bu klip henüz senkronize değil.'));
  const seg = { clip: st.cur, start, dur, utc: c.startUtc == null ? null : c.startUtc + start, label: 'Your pick', hot: false, manual: true };
  if (auto) assignFx(seg, st.segs.length, { transition: S.trans, zoom: S.fxZoom, shake: S.fxShake }, rng(st.seed + st.segs.length));
  const order = clipOrder(st.clips, true), key = x => order.indexOf(x.clip) * 1e7 + x.start;
  let at = st.segs.length;
  if (!auto || S.keepOrder) { at = st.segs.findIndex(x => key(x) > key(seg)); if (at < 0) at = st.segs.length; }
  st.segs.splice(at, 0, seg);
  drawList();
  toast(L('Added to the clip list.', 'Klip listesine eklendi.'));
}

function showBeat() {
  const el = $('#beatInfo');
  if (!el) return;
  el.textContent = !st.music ? L('Tip: add music below and the cuts follow its beat.', 'İpucu: aşağıdan müzik ekleyin, kesmeler ritmine uysun.')
    : st.beats === 'busy' ? L('Finding the beat…', 'Ritim bulunuyor…')
    : st.beats ? L(`♪ ${Math.round(st.beats.bpm)} BPM: cuts land on the beat`, `♪ ${Math.round(st.beats.bpm)} BPM: kesmeler ritme oturuyor`)
    : L('Could not find a beat in this music; using the length mix.', 'Bu müzikte ritim bulunamadı; uzunluk karışımı kullanılıyor.');
}

async function loadBeats() {
  const m = st.music;
  st.beats = 'busy'; showBeat();
  let b = null;
  try { b = await analyseBeats(m.url); } catch (e) { console.warn('beat detection failed', e); }
  if (st.music !== m) return;
  st.beats = b; showBeat();
  if (S.mode === 'auto') refreshHighlights();
}

/** the label chip for a segment: always in Highlights, optional in an auto edit */
const segLabel = seg => (!seg ? null : seg.fx ? (S.showLabels ? seg.label : null) : S.mode === 'highlights' ? seg.label : null);

const trLabel = s => (window.I18N?.lang === 'tr' ? s.replace('Rolling out', 'Yola çıkış').replace('Top speed', 'En yüksek hız').replace('Max heart rate', 'En yüksek nabız')
  .replace('Heart rate', 'Nabız').replace('Climbing', 'Tırmanış').replace('Descent', 'İniş').replace('Sprint', 'Sprint').replace('Cruising', 'Seyir')
  .replace('Fastest pace', 'En hızlı tempo').replace('Steady', 'Sabit tempo').replace('Your pick', 'Sizin seçiminiz') : s);

function orderedClips() { return st.clips.map((c, i) => i).filter(i => st.clips[i].startUtc != null).sort((a, b) => st.clips[a].startUtc - st.clips[b].startUtc); }
function joinedNow() {
  let pos = 0;
  for (const i of orderedClips()) { if (i === st.cur) return pos + v.currentTime; pos += st.clips[i].duration; }
  return v.currentTime;
}

// ---------- render ----------
async function doRender() {
  if (st.rendering) return;
  if (!window.MediaRecorder) return toast(L('This browser cannot record video. Use Chrome or Edge on a computer.', 'Bu tarayıcı video kaydedemiyor. Bilgisayarda Chrome veya Edge kullanın.'), 6000);
  let segs;
  if (S.mode !== 'full') segs = st.segs.filter(x => !x.off).map(x => ({ ...x, label: segLabel(x) }));
  else {
    const a = parseTime($('#trimA').value) ?? 0, b = parseTime($('#trimB').value);
    segs = fullSegments(st.clips, a, b, !st.ride);
  }
  if (!segs?.length) return toast(L('Nothing to render: check the sync.', 'Oluşturulacak bir şey yok: senkronizasyonu kontrol edin.'));
  v.pause();
  const exact = canEncode();
  const mime = exact ? 'video/mp4' : pickMime(), ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const s = st.ride?.summary() || null, first = st.clips[clipOrder(st.clips, true)[0]];
  const startSec = s ? s.start.getTime() / 1000 : first?.startUtc ?? first?.file.lastModified / 1000 ?? Date.now() / 1000;
  const d = new Date((startSec + st.tz * 3600) * 1000).toISOString().slice(0, 10);
  const slug = ($('#titleIn').value || 'ride').replace(/[^\w-]+/g, '_').slice(0, 40);
  const name = `${d}_${slug}_${S.mode}_${S.kind === 'landscape' ? '16x9' : 'reel'}.${ext}`;
  let writable = null;
  if (S.mode === 'full' && window.showSaveFilePicker) {
    try {
      const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Video', accept: { [mime.split(';')[0] || 'video/webm']: [`.${ext}`] } }] });
      writable = await h.createWritable();
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  const ac = new AbortController(); st.rendering = ac;
  const prog = $('#renProg'), bar = prog.querySelector('.bar'), lbl = prog.querySelector('.lbl');
  prog.hidden = false; bar.style.width = '0'; $('#renderBtn').disabled = true; $('#result').hidden = true;
  const total = segs.reduce((a, x) => a + x.dur, 0);
  try {
    const job = {
      clips: st.clips, segments: segs, overlay: st.overlay, summary: s, stampMode: S.stamp, stampBox: STAMP_BOX,
      highlights: S.mode !== 'full', showTitle: S.showTitle, brand: true,
      musicUrl: st.music?.url, musicVol: +S.musicVol, camVol: +S.camVol, writable, signal: ac.signal,
      layout: st.layout, title: $('#titleIn').value, date: titleDate(startSec),
      musicOffset: S.mode === 'auto' && st.beats?.offset ? st.beats.offset : 0,
    };
    // preferred: frame-exact WebCodecs encoder; fallback: real-time recording
    const tracks = exact ? await prepareTracks(st.clips, segs) : null;
    let out;
    if (tracks) {
      out = await encodeVideo({ ...job, tracks, onProgress: (p, note) => {
        bar.style.width = `${p * 100}%`;
        lbl.textContent = `${L('Rendering', 'Oluşturuluyor')}… ${Math.round(p * 100)}% · ${note || ''}`;
      } });
    } else {
      if (exact) toast(L('This video format can’t be decoded directly; using real-time recording. Keep this tab in front.', 'Bu video biçimi doğrudan çözülemiyor; gerçek zamanlı kayıt kullanılıyor. Sekmeyi önde tutun.'), 7000);
      out = await renderVideo({ ...job, onProgress: p => {
        bar.style.width = `${p * 100}%`;
        const left = (1 - p) * total;
        lbl.textContent = L(`Rendering… ${Math.round(p * 100)}% · ${left > 90 ? Math.round(left / 60) + ' min' : Math.round(left) + ' s'} left`,
          `Oluşturuluyor… %${Math.round(p * 100)} · ${left > 90 ? Math.round(left / 60) + ' dk' : Math.round(left) + ' sn'} kaldı`);
      } });
    }
    window.gtag?.('event', 'video_made', { mode: S.mode, shape: S.kind, seconds: Math.round(total) }); // anonymous usage count, no personal data
    if (out.saved) toast(L('Saved to the file you chose.', 'Seçtiğiniz dosyaya kaydedildi.'), 6000);
    else {
      const url = URL.createObjectURL(out.blob);
      $('#resultVideo').src = url;
      const a = $('#downloadLink'); a.href = url; a.download = name;
      a.textContent = L(`Download ${out.ext.toUpperCase()} (${(out.blob.size / 1e6).toFixed(0)} MB)`, `${out.ext.toUpperCase()} indir (${(out.blob.size / 1e6).toFixed(0)} MB)`);
      $('#result').hidden = false;
      toast(L('Done! Preview it, then download.', 'Hazır! İzleyin, sonra indirin.'));
    }
  } catch (e) {
    try { await writable?.abort(); } catch {}
    if (e.name === 'AbortError') toast(L('Render cancelled.', 'İptal edildi.'));
    else { console.error(e); toast(`${L('Render failed', 'Oluşturma başarısız')}: ${e.message}`, 8000); }
  } finally {
    st.rendering = null; prog.hidden = true; $('#renderBtn').disabled = false;
  }
}

/** date line for the title card when there is no activity data: "3 Dec 2026" */
function titleDate(sec) {
  const t = new Date((sec + st.tz * 3600) * 1000);
  if (!Number.isFinite(t.getTime())) return '';
  const mon = L('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec', 'Oca Şub Mar Nis May Haz Tem Ağu Eyl Eki Kas Ara').split(' ')[t.getUTCMonth()];
  return `${t.getUTCDate()} ${mon} ${t.getUTCFullYear()}`;
}

// ---------- overlay position and size (drag on the preview) ----------
function placeFor(kind) {
  const p = S.place[kind];
  if (!p || !Number.isFinite(p.x)) S.place[kind] = { x: 0, y: 0, s: 1 };
  return S.place[kind];
}
function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height];
}
function onOverlay(pt) {
  if (!st.overlay) return false;
  const [x, y, w, h] = st.overlay.bandRect();
  return pt[0] >= x && pt[0] <= x + w && pt[1] >= y && pt[1] <= y + h;
}
function outlineOverlay() {
  const [x, y, w, h] = st.overlay.bandRect(), u = st.layout.W / 1280;
  ctx.save(); ctx.setLineDash([12 * u, 8 * u]); ctx.lineWidth = 3 * u; ctx.strokeStyle = 'rgba(255,122,61,.95)';
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4); ctx.restore();
}
/** keep at least a quarter of the overlay on the frame */
function clampPlace(p) {
  const [bx, by, bw, bh] = st.layout.band, { W, H } = st.layout;
  p.s = Math.min(1.3, Math.max(0.5, p.s));
  const hw = (bw * p.s) / 2, hh = (bh * p.s) / 2, cx0 = bx + bw / 2, cy0 = by + bh / 2;
  const cx = Math.min(W + hw / 2, Math.max(-hw / 2, cx0 + p.x * W)), cy = Math.min(H + hh / 2, Math.max(-hh / 2, cy0 + p.y * H));
  p.x = (cx - cx0) / W; p.y = (cy - cy0) / H;
}
function bindOverlayDrag() {
  canvas.addEventListener('pointerdown', e => {
    const pt = canvasPoint(e);
    if (!onOverlay(pt)) return;
    const p = placeFor(S.kind);
    st.drag = { pt, x: p.x, y: p.y }; canvas.setPointerCapture(e.pointerId); e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    const pt = canvasPoint(e);
    if (st.drag) {
      const p = placeFor(S.kind);
      p.x = st.drag.x + (pt[0] - st.drag.pt[0]) / canvas.width; p.y = st.drag.y + (pt[1] - st.drag.pt[1]) / canvas.height;
      clampPlace(p);
    }
    st.hover = onOverlay(pt);
    canvas.style.cursor = st.drag ? 'grabbing' : st.hover ? 'grab' : '';
  });
  const end = () => { if (st.drag) { st.drag = null; save(); } };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { st.hover = false; });
  canvas.addEventListener('wheel', e => {
    if (!onOverlay(canvasPoint(e))) return;
    e.preventDefault();
    const p = placeFor(S.kind); p.s = Math.round((p.s - Math.sign(e.deltaY) * 0.05) * 100) / 100; clampPlace(p);
    $('#ovSize').value = p.s; save();
  }, { passive: false });
  $('#ovSize').oninput = e => { const p = placeFor(S.kind); p.s = +e.target.value; clampPlace(p); save(); };
  $('#ovReset').onclick = () => { S.place[S.kind] = { x: 0, y: 0, s: 1 }; save(); rebuildOverlay(); };
}

// ---------- overlay style (the phone app's Pro looks) ----------
const classicBottom = () => S.ov.look === 'classic' && S.ov.place === 'bottom';
function setOv(change) {
  S.ov = { ...S.ov, ...change }; save();
  $('#ovPlace').hidden = !dataOn() || !classicBottom();
  rebuildOverlay(); drawStylePanel();
}
/** a small 9:16 picture of one look with this ride, at about 60% of the ride */
function drawThumb(cv, look) {
  const g = cv.getContext('2d'), Lt = makeLayout('vertical-crop', 1080, 1920), k = cv.width / Lt.W;
  const sky = g.createLinearGradient(0, 0, 0, cv.height);
  [[0, '#5d7a99'], [0.45, '#9db0b8'], [0.5, '#5e7a4a'], [1, '#2b2e2c']].forEach(([o, c]) => sky.addColorStop(o, c));
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = sky; g.fillRect(0, 0, cv.width, cv.height);
  const ov = new ProOverlay(st.ride, Lt, { maxHr: +S.maxHr, prefs: { ...S.ov, look }, sport: st.sport });
  g.setTransform(k, 0, 0, k, 0, 0);
  ov.draw(g, st.ride.t0 + (st.ride.t1 - st.ride.t0) * 0.62);
  g.setTransform(1, 0, 0, 1, 0, 0);
}
function drawStylePanel() {
  if (!st.ride) return;
  const p = S.ov, grid = $('#lookGrid');
  const key = [st.rideFile, st.sport, S.maxHr, JSON.stringify({ ...p, look: 0 }), window.I18N?.lang].join('|');
  if (grid.dataset.key !== key) {
    grid.innerHTML = LOOKS.map(([k, en, tr]) => `<button type="button" data-look="${k}"><canvas width="135" height="240"></canvas>${esc(L(en, tr))}</button>`).join('');
    $$('#lookGrid [data-look]').forEach(b => { drawThumb(b.querySelector('canvas'), b.dataset.look); b.onclick = () => setOv({ look: b.dataset.look }); });
    grid.dataset.key = key;
  }
  $$('#lookGrid [data-look]').forEach(b => b.classList.toggle('on', b.dataset.look === p.look));
  const look = LOOKS.find(x => x[0] === p.look) || LOOKS[0];
  $('#lookHelp').textContent = L(look[3], look[4]);
  $('#placeRow').hidden = !hasPlace(p.look);
  $('#placeSeg').innerHTML = PLACES.map(([k, en, tr]) => `<button type="button" data-place="${k}" class="${p.place === k ? 'on' : ''}">${esc(L(en, tr))}</button>`).join('');
  $$('#placeSeg [data-place]').forEach(b => (b.onclick = () => setOv({ place: b.dataset.place })));
  const preset = proPreset(st.sport, st.ride.has), style = applyPrefs(p, preset, st.ride.has), drawn = [...style.big, ...style.small];
  $('#numsHelp').textContent = L('Up to 6 numbers show at once: the first 2 are the big ones. Numbers your activity file has no data for are skipped.', 'Aynı anda en fazla 6 değer görünür: ilk 2’si büyük olanlardır. Etkinlik dosyanızda verisi olmayan değerler atlanır.')
    + (p.look === 'custom' ? ' ' + L('Pick a gauge for each one.', 'Her biri için bir gösterge seçin.') : '');
  $('#numList').innerHTML = FIELDS.map(([f, , en]) => {
    const on = shows(p, f, preset), big = style.big.includes(f);
    const note = !on ? '' : drawn.includes(f) ? (big ? L('Big', 'Büyük') : '') : L('Not in this file, or more than 6', 'Bu dosyada yok ya da 6’dan fazla');
    const gauge = p.look === 'custom' && on && drawn.includes(f) ? gaugeFor(style, f, big) : null;
    const sel = gauge ? `<select data-gauge="${f}" aria-label="${esc(L('Gauge', 'Gösterge'))}">${gaugesFor(f).map(g => `<option value="${g}"${g === gauge ? ' selected' : ''}>${esc(L(...GAUGES.find(x => x[0] === g).slice(1)))}</option>`).join('')}</select>` : '';
    return `<div class="num${on ? '' : ' off'}"><label class="chk"><input type="checkbox" data-num="${f}"${on ? ' checked' : ''}> <span>${esc(L(en, FIELD_TR[f]))}</span></label>${note ? ` <small>${esc(note)}</small>` : ''}${sel}</div>`;
  }).join('');
  $$('#numList [data-num]').forEach(c => (c.onchange = () => setOv({ show: { ...p.show, [c.dataset.num]: c.checked } })));
  $$('#numList [data-gauge]').forEach(s => (s.onchange = () => setOv({ gauges: { ...p.gauges, [s.dataset.gauge]: s.value } })));
  $('#ovMap').checked = p.map; $('#ovMapLook').hidden = !p.map;
  $('#ovMapLook').innerHTML = MAP_LOOKS.map(([k, en, tr]) => `<option value="${k}"${p.mapLook === k ? ' selected' : ''}>${esc(L(en, tr))}</option>`).join('');
  $('#ovProfRow').hidden = !(p.look === 'classic' || p.look === 'custom'); $('#ovProf').checked = p.profile;
  $('#ovGraphRow').hidden = p.look !== 'broadcast'; $('#ovGraph').checked = !!p.graph;
}

// ---------- UI ----------
function setSeg(attr, val) { $$(`[data-${attr}]`).forEach(b => b.classList.toggle('on', b.dataset[attr] === val)); }
function applyUI() {
  setSeg('kind', S.kind); setSeg('mode', S.mode);
  $('#hlOpts').hidden = S.mode === 'full'; $('#fullOpts').hidden = S.mode !== 'full';
  $('#autoOpts').hidden = S.mode !== 'auto'; $('#eachRow').hidden = S.mode === 'auto';
  $('#paceSel').value = S.pace; $('#transSel').value = S.trans; $('#fxZoom').checked = S.fxZoom; $('#fxShake').checked = S.fxShake;
  $('#keepOrder').checked = S.keepOrder; $('#showLabels').checked = S.showLabels; $('#showData').checked = S.showData;
  $('#hlLen').value = String(S.hlLen); $('#hlClip').value = String(S.hlClip);
  $('#maxHr').value = S.maxHr; $('#stampSel').value = S.stamp;
  $('#musicVol').value = S.musicVol; $('#camVol').value = S.camVol; $('#showTitle').checked = S.showTitle;
}

function bind() {
  $('#vidBtn').onclick = $('#dropVid').onclick = () => $('#vidIn').click();
  $('#gpxBtn').onclick = $('#dropGpx').onclick = () => $('#gpxIn').click();
  $('#vidIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#gpxIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || e.target === drop) drop.classList.remove('over'); }));
  document.addEventListener('drop', e => { if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); });

  $('#playBtn').onclick = () => (v.paused ? v.play() : v.pause());
  v.onplay = () => ($('#playBtn').textContent = '❚❚'); v.onpause = () => ($('#playBtn').textContent = '▶');
  const scrub = $('#scrub');
  scrub.oninput = () => { scrubbing = true; const c = st.clips[st.cur]; if (c) v.currentTime = (scrub.value / 1000) * c.duration; };
  scrub.onchange = () => (scrubbing = false);
  $('#clipSel').onchange = e => selectClip(+e.target.value);
  $$('[data-kind]').forEach(b => (b.onclick = () => { S.kind = b.dataset.kind; save(); applyUI(); rebuildOverlay(); }));
  const rotLbl = () => ($('#rotLbl').textContent = S.rot ? `${S.rot}°` : '');
  $('#rotBtn').onclick = () => { S.rot = (S.rot + 90) % 360; camera.rot = S.rot; save(); rotLbl(); rebuildOverlay(); };
  rotLbl();
  $$('[data-mode]').forEach(b => (b.onclick = () => { const was = S.mode; S.mode = b.dataset.mode; save(); applyUI(); if ((was === 'auto') !== (S.mode === 'auto')) refreshHighlights(); }));
  $('#tzIn').onchange = e => { st.tz = +e.target.value || 0; S.tz = st.tz; save(); resync(); };
  $('#offIn').oninput = e => { st.offset = Math.round(+$('#offMin').value || 0) * 60 + +e.target.value; showOffset(false); applySync(st.clips, st.tz, st.offset, st.ride); };
  $('#offIn').onchange = () => resync();
  $('#offMin').onchange = e => { st.offset = (Math.round(+e.target.value) || 0) * 60 + +$('#offIn').value; resync(); };
  $('#stampBtn').onclick = readStamps;
  $('#hlLen').onchange = e => { S.hlLen = clampLen(+e.target.value); save(); refreshHighlights(); };
  $('#hlClip').onchange = e => { S.hlClip = +e.target.value; save(); refreshHighlights(); };
  $('#hlList').onclick = e => {
    const li = e.target.closest('li[data-i]'); if (!li) return;
    const btn = e.target.closest('button[data-act]');
    if (btn) return listAction(+li.dataset.i, btn.dataset.act);
    const s = st.segs[+li.dataset.i]; selectClip(s.clip, s.start);
  };
  $('#addMoment').onclick = addMoment;
  const autoSet = (id, key, prop = 'value') => ($(id).onchange = e => { S[key] = e.target[prop]; save(); refreshHighlights(); });
  autoSet('#paceSel', 'pace'); autoSet('#transSel', 'trans'); autoSet('#fxZoom', 'fxZoom', 'checked'); autoSet('#fxShake', 'fxShake', 'checked'); autoSet('#keepOrder', 'keepOrder', 'checked');
  $('#showLabels').onchange = e => { S.showLabels = e.target.checked; save(); };
  $('#reroll').onclick = () => { st.seed = (st.seed * 48271 + 11) % 2147483647; refreshHighlights(); };
  $('#showData').onchange = e => { S.showData = e.target.checked; save(); refreshFiles(); rebuildOverlay(); };
  bindOverlayDrag();
  $('#ovMap').onchange = e => setOv({ map: e.target.checked });
  $('#ovMapLook').onchange = e => setOv({ mapLook: e.target.value });
  $('#ovProf').onchange = e => setOv({ profile: e.target.checked });
  $('#ovGraph').onchange = e => setOv({ graph: e.target.checked });
  $('#ovStyleReset').onclick = () => setOv({ ...DEFAULT_PREFS });
  $('#trimANow').onclick = () => ($('#trimA').value = fmt(joinedNow()));
  $('#trimBNow').onclick = () => ($('#trimB').value = fmt(joinedNow()));
  $('#titleIn').onchange = () => rebuildOverlay();
  $('#sportSel').onchange = e => { st.sport = e.target.value; rebuildOverlay(); refreshHighlights(); if (dataOn()) drawStylePanel(); };
  $('#showTitle').onchange = e => { S.showTitle = e.target.checked; save(); };
  $('#maxHr').onchange = e => { S.maxHr = +e.target.value || 185; save(); rebuildOverlay(); if (dataOn()) drawStylePanel(); };
  $('#stampSel').onchange = e => { S.stamp = e.target.value; save(); rebuildOverlay(); };
  $('#musicVol').oninput = e => { S.musicVol = +e.target.value; save(); };
  $('#camVol').oninput = e => { S.camVol = +e.target.value; save(); };
  $('#musicBtn').onclick = () => $('#musicIn').click();
  $('#musicIn').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    if (st.music) URL.revokeObjectURL(st.music.url);
    st.music = { name: f.name, url: URL.createObjectURL(f) };
    $('#musicName').textContent = f.name; $('#musicClear').hidden = false; e.target.value = '';
    loadBeats();
  };
  $('#musicClear').onclick = () => {
    if (st.music) URL.revokeObjectURL(st.music.url); st.music = null; st.beats = null; $('#musicName').textContent = ''; $('#musicClear').hidden = true;
    if (S.mode === 'auto') refreshHighlights(); else showBeat();
  };
  $('#renderBtn').onclick = doRender;
  $('#renCancel').onclick = () => st.rendering?.abort();
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, select, textarea') || !st.clips.length) return;
    if (e.code === 'Space') { e.preventDefault(); v.paused ? v.play() : v.pause(); }
    if (e.code === 'ArrowLeft') v.currentTime -= 5;
    if (e.code === 'ArrowRight') v.currentTime += 5;
  });
  window.I18N?.on(() => { fillSports(); refreshFiles(); refreshSync(); if (st.segs.length) drawList(); showBeat(); });
}

function fillSports() {
  const sel = $('#sportSel'), v = sel.value || st.sport;
  sel.innerHTML = Object.entries(SPORTS).map(([k, [en, tr]]) => `<option value="${k}">${L(en, tr)}</option>`).join('');
  sel.value = v;
}

function init() {
  const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || !window.MediaRecorder || !('requestVideoFrameCallback' in HTMLVideoElement.prototype);
  $('#deviceNote').hidden = !mobile;
  $('#tzIn').value = st.tz;
  fillSports();
  applyUI(); bind(); Promise.all([loadFonts(), loadLookFonts()]).then(() => rebuildOverlay());
  requestAnimationFrame(loop);
}
init();
