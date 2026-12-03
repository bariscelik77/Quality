// Reelmetry (web) — main UI.
import { loadRideFile, ACTIVITY_EXT } from './telemetry.js';
import { SPORTS, detectSport, presetStyle } from './fields.js';
import { drawStamp } from './brand.js';
import { probe, findCandidates, readStampCandidate, resolveSync, applySync, STAMP_BOX, fmtNaive, parseNaive } from './sync.js';
import { Overlay, makeLayout, sourceCrop, drawCamera, loadFonts, fmtTime } from './overlay.js';
import { findHighlights, fullSegments } from './highlights.js';
import { renderVideo, pickMime } from './render.js';
import { encodeVideo, prepareTracks, canEncode } from './encode.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const L = (en, tr) => (window.I18N ? window.I18N.L(en, tr) : en);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => fmtTime(t).replace(/^0(\d:)/, '$1');
const parseTime = s => { const p = String(s).trim().split(':').map(Number); return !s || p.some(n => !Number.isFinite(n)) ? null : p.reduce((a, b) => a * 60 + b, 0); };
let toastT;
const toast = (m, ms = 3500) => { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); };

// ---------- settings ----------
const DEF = { kind: 'landscape', mode: 'highlights', hlLen: 60, hlClip: 5, tz: -new Date().getTimezoneOffset() / 60, maxHr: 185, stamp: 'off', musicVol: 0.7, camVol: 0.4, showTitle: true, brand: true };
let S = { ...DEF };
try { S = { ...DEF, ...JSON.parse(localStorage.getItem('ridevideo') || '{}') }; } catch {}
const save = () => { try { localStorage.setItem('ridevideo', JSON.stringify(S)); } catch {} };

// ---------- state ----------
const st = { clips: [], ride: null, rideFile: '', sport: 'cycling', tz: S.tz, offset: 0, cur: 0, overlay: null, layout: null, segs: [], music: null, rendering: null, busy: false };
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
  $('#outCard').hidden = $('#syncCard').hidden;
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
  st.overlay = st.ride ? new Overlay(st.ride, st.layout, { maxHr: +S.maxHr, title: $('#titleIn').value, tzHours: st.tz, style: presetStyle(st.sport, st.ride.has) }) : null;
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
    drawCamera(ctx, v, st.layout, crop);
    if (st.overlay && c.startUtc != null) {
      const t = c.startUtc + v.currentTime, seg = st.segs.find(s => s.clip === st.cur && v.currentTime >= s.start && v.currentTime < s.start + s.dur);
      st.overlay.draw(ctx, t, S.mode === 'highlights' ? seg?.label : null);
      drawStamp(ctx, st.layout.W, st.layout.H); // the logo is always on in the free web version
      const inRide = t >= st.ride.t0 && t <= st.ride.t1;
      $('#nowLbl').innerHTML = inRide ? L(`Ride time <b>${fmtTime(t - st.ride.t0)}</b> · check that speed and heart rate match the picture`, `Sürüş zamanı <b>${fmtTime(t - st.ride.t0)}</b> · hız ve nabzın görüntüyle uyuştuğunu kontrol edin`)
        : L('This moment is outside the ride data.', 'Bu an sürüş verisinin dışında.');
    } else $('#nowLbl').textContent = st.ride ? L('Waiting for the clock stamp…', 'Saat damgası bekleniyor…') : L('Add the activity file (GPX, TCX or FIT).', 'Etkinlik dosyasını ekleyin (GPX, TCX veya FIT).');
    $('#timeLbl').textContent = `${fmt(v.currentTime)} / ${fmt(c.duration)}`;
    if (!scrubbing) $('#scrub').value = String(Math.round((v.currentTime / c.duration) * 1000));
  }
  requestAnimationFrame(loop);
}
let scrubbing = false;

// ---------- highlights ----------
/** longest highlight video allowed: the synced footage, and never more than 10 minutes */
const LEN_CAP = 600;
function maxLen() {
  if (!st.ride) return LEN_CAP;
  const cov = st.clips.reduce((a, c) => a + (c.startUtc == null ? 0 : Math.max(0, Math.min(c.startUtc + c.duration, st.ride.t1) - Math.max(c.startUtc, st.ride.t0))), 0);
  return Math.max(5, Math.min(LEN_CAP, Math.floor(cov)));
}
const clampLen = x => Math.round(Math.min(maxLen(), Math.max(5, Number.isFinite(x) && x > 0 ? x : 60)));

function refreshHighlights() {
  const list = $('#hlList');
  st.segs = [];
  if (!st.ride || !st.clips.some(c => c.startUtc != null)) { list.innerHTML = ''; return; }
  const mx = maxLen(), len = Math.min(+S.hlLen || 60, mx);
  $('#hlLen').max = mx; $('#hlLen').value = len;
  $('#hlMax').textContent = L(`Type any length from 5 s up to ${fmt(mx)} (max)${mx < LEN_CAP ? ', the synced footage' : ''}.`,
    `5 sn ile ${fmt(mx)} (en fazla) arasında istediğiniz uzunluğu yazın${mx < LEN_CAP ? ' (senkronize görüntü kadar)' : ''}.`);
  try {
    st.segs = findHighlights(st.ride, st.clips, len, +S.hlClip, st.sport);
    const tot = st.segs.reduce((a, s) => a + s.dur, 0);
    list.innerHTML = `<li class="sum">${L(`${st.segs.length} clips · ${tot.toFixed(1)} s`, `${st.segs.length} klip · ${tot.toFixed(1)} sn`)}</li>` + st.segs.map((s, i) => `<li data-i="${i}"><span class="at">${fmtTime(s.utc - st.ride.t0)}</span>${esc(trLabel(s.label))}</li>`).join('');
  } catch (e) { list.innerHTML = `<li class="warn">${esc(e.message)}</li>`; }
}
const trLabel = s => (window.I18N?.lang === 'tr' ? s.replace('Rolling out', 'Yola çıkış').replace('Top speed', 'En yüksek hız').replace('Max heart rate', 'En yüksek nabız')
  .replace('Heart rate', 'Nabız').replace('Climbing', 'Tırmanış').replace('Descent', 'İniş').replace('Sprint', 'Sprint').replace('Cruising', 'Seyir')
  .replace('Fastest pace', 'En hızlı tempo').replace('Steady', 'Sabit tempo') : s);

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
  if (S.mode === 'highlights') segs = st.segs;
  else {
    const a = parseTime($('#trimA').value) ?? 0, b = parseTime($('#trimB').value);
    segs = fullSegments(st.clips, a, b);
  }
  if (!segs?.length) return toast(L('Nothing to render: check the sync.', 'Oluşturulacak bir şey yok: senkronizasyonu kontrol edin.'));
  v.pause();
  const exact = canEncode();
  const mime = exact ? 'video/mp4' : pickMime(), ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const s = st.ride.summary(), d = new Date((s.start.getTime() / 1000 + st.tz * 3600) * 1000).toISOString().slice(0, 10);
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
      highlights: S.mode === 'highlights', showTitle: S.showTitle, brand: true,
      musicUrl: st.music?.url, musicVol: +S.musicVol, camVol: +S.camVol, writable, signal: ac.signal,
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

// ---------- UI ----------
function setSeg(attr, val) { $$(`[data-${attr}]`).forEach(b => b.classList.toggle('on', b.dataset[attr] === val)); }
function applyUI() {
  setSeg('kind', S.kind); setSeg('mode', S.mode);
  $('#hlOpts').hidden = S.mode !== 'highlights'; $('#fullOpts').hidden = S.mode !== 'full';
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
  $$('[data-mode]').forEach(b => (b.onclick = () => { S.mode = b.dataset.mode; save(); applyUI(); }));
  $('#tzIn').onchange = e => { st.tz = +e.target.value || 0; S.tz = st.tz; save(); resync(); };
  $('#offIn').oninput = e => { st.offset = Math.round(+$('#offMin').value || 0) * 60 + +e.target.value; showOffset(false); applySync(st.clips, st.tz, st.offset, st.ride); };
  $('#offIn').onchange = () => resync();
  $('#offMin').onchange = e => { st.offset = (Math.round(+e.target.value) || 0) * 60 + +$('#offIn').value; resync(); };
  $('#stampBtn').onclick = readStamps;
  $('#hlLen').onchange = e => { S.hlLen = clampLen(+e.target.value); save(); refreshHighlights(); };
  $('#hlClip').onchange = e => { S.hlClip = +e.target.value; save(); refreshHighlights(); };
  $('#hlList').onclick = e => { const li = e.target.closest('li[data-i]'); if (!li) return; const s = st.segs[+li.dataset.i]; selectClip(s.clip, s.start); };
  $('#trimANow').onclick = () => ($('#trimA').value = fmt(joinedNow()));
  $('#trimBNow').onclick = () => ($('#trimB').value = fmt(joinedNow()));
  $('#titleIn').onchange = () => rebuildOverlay();
  $('#sportSel').onchange = e => { st.sport = e.target.value; rebuildOverlay(); refreshHighlights(); };
  $('#showTitle').onchange = e => { S.showTitle = e.target.checked; save(); };
  $('#maxHr').onchange = e => { S.maxHr = +e.target.value || 185; save(); rebuildOverlay(); };
  $('#stampSel').onchange = e => { S.stamp = e.target.value; save(); rebuildOverlay(); };
  $('#musicVol').oninput = e => { S.musicVol = +e.target.value; save(); };
  $('#camVol').oninput = e => { S.camVol = +e.target.value; save(); };
  $('#musicBtn').onclick = () => $('#musicIn').click();
  $('#musicIn').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    if (st.music) URL.revokeObjectURL(st.music.url);
    st.music = { name: f.name, url: URL.createObjectURL(f) };
    $('#musicName').textContent = f.name; $('#musicClear').hidden = false; e.target.value = '';
  };
  $('#musicClear').onclick = () => { if (st.music) URL.revokeObjectURL(st.music.url); st.music = null; $('#musicName').textContent = ''; $('#musicClear').hidden = true; };
  $('#renderBtn').onclick = doRender;
  $('#renCancel').onclick = () => st.rendering?.abort();
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, select, textarea') || !st.clips.length) return;
    if (e.code === 'Space') { e.preventDefault(); v.paused ? v.play() : v.pause(); }
    if (e.code === 'ArrowLeft') v.currentTime -= 5;
    if (e.code === 'ArrowRight') v.currentTime += 5;
  });
  window.I18N?.on(() => { fillSports(); refreshFiles(); refreshSync(); refreshHighlights(); });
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
  applyUI(); bind(); loadFonts().then(() => rebuildOverlay());
  requestAnimationFrame(loop);
}
init();
