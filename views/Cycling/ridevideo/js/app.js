// Reelmetry (web) — main UI.
import { loadRideFile, ACTIVITY_EXT } from './telemetry.js';
import { SPORTS, detectSport, presetStyle, titleOf } from './fields.js';
import { probe, findCandidates, readStampCandidate, resolveSync, applySync, fixEndTimes, STAMP_BOX } from './sync.js';
import { Overlay, makeLayout, sourceCrop, loadFonts, fmtTime } from './overlay.js';
import { clipOrder } from './highlights.js';
import { pickReel, leftOut, showLeftOut } from './moments.js';
import { FxComposer } from './fx.js';
import { renderVideo, pickMime } from './render.js';
import { keepAwake } from './awake.js';
import { encodeVideo, prepareTracks, canEncode } from './encode.js';
import { scanClip, brightnessAt, isDarkFrame } from './picture.js';
import { initStory } from './summary-video.js';
import { CARD_LEN } from './summary.js';
import { initGoHome } from './go-home.js';
import { initShare } from './share.js';
import { initLastExport, videoState } from './last-export.js';
import { initStudio, covered, needsCheck } from './studio.js';
import { initUnits } from './units.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const L = (en, tr) => (window.I18N ? window.I18N.L(en, tr) : en);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => fmtTime(t + 0.02).replace(/^0(\d:)/, '$1');
let toastT;
/** messages must also show above an open window (export, story), which otherwise covers the page */
const onTop = el => { if (!el.showPopover) return; el.popover = 'manual'; if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); };
const toast = (m, ms = 3500) => { const el = $('#toast'); el.textContent = m; onTop(el); el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); };

/** plain message with a short reference code; the technical detail only goes to the browser console */
const oops = (en, tr, code, e) => { if (e) console.warn(`[${code}]`, e); toast(`${L(en, tr)} (${L('ref', 'kod')} ${code})`, 7000); };

// ---------- free web version (matches the phone apps' free tier; the rest is Reelmetry Pro in the phone apps) ----------
const FREE_LEN = 15; // seconds of the whole reel, Activity story included
const FREE_CLIPS = [3, 5]; // "short" or "longer" clips
const FREE_SMALL = ['dist', 'elev']; // speed or pace and heart rate are the big numbers
/** free overlay: speed/pace, heart rate, distance, elevation; no map, climb profile or power */
function freeStyle(sport, has) {
  const p = presetStyle(sport, has);
  const big = p.big.filter(k => k !== 'power');
  const small = FREE_SMALL.filter(k => !big.includes(k) && (k !== 'elev' || has.ele));
  if (sport === 'walking' && !big.includes('pace')) small.unshift('pace');
  return { ...p, big, small, map: false, profile: false };
}

// ---------- settings ----------
const DEF = { kind: 'landscape', mode: 'highlights', hlLen: 60, hlClip: 5, tz: -new Date().getTimezoneOffset() / 60, maxHr: 185, stamp: 'off', musicVol: 0.7, camVol: 0.4, showTitle: true, brand: true,
  pace: 'snappy', trans: 'mixed', fxZoom: true, fxShake: true, keepOrder: true, showLabels: false, showData: true, place: {}, story: {} };
let S = { ...DEF };
try { S = { ...DEF, ...JSON.parse(localStorage.getItem('ridevideo') || '{}') }; } catch {}
// settings saved by an earlier version may hold Pro choices: bring them back to the free tier
Object.assign(S, { mode: 'highlights', hlLen: FREE_LEN, showTitle: false, showLabels: false, place: {} });
if (!FREE_CLIPS.includes(+S.hlClip)) S.hlClip = 5;
/** the Pro panel stays folded, and the locked extras hidden, until the visitor has made a first video */
function firstExport() { if (S.exported) return; S.exported = true; save(); document.body.classList.remove('calm'); $('#proCard').open = true; $('#exportDlg').append($('#proCard')); }
S.story = { ...(S.story || {}) }; // what the Activity story shows: { key: false } = left out
const save = () => { try { localStorage.setItem('ridevideo', JSON.stringify(S)); } catch {} };

// ---------- state ----------
const st = { clips: [], ride: null, rideFile: '', sport: 'cycling', tz: S.tz, offset: 0, overlay: null, layout: null, segs: [], music: null, rendering: null, busy: false,
  seed: (Math.random() * 2 ** 31) | 0, beats: null, banned: [], fx: null,
  picture: null, scan: null, darkSpots: new Map() }; // picture: Map clip → per-second liveliness (picture.js)
/** activity data drawn on the video? (needs an activity file, and the user can turn it off) */
const dataOn = () => !!st.ride && S.showData;
const canvas = $('#preview');

// ---------- files ----------
/** reads the activity file; returns null, or what to tell the visitor: [English, Turkish, code, error] */
async function readRide(file) {
  const was = titleOf(st.ride?.name); // the title follows the file, unless it was changed by hand
  try {
    st.ride = await loadRideFile(file); st.rideFile = st.ride.fileName = file.name; st.sport = detectSport(st.ride.type); $('#sportSel').value = st.sport;
    if (!$('#titleIn').value || $('#titleIn').value === was) $('#titleIn').value = titleOf(st.ride.name);
    return null;
  } catch (e) {
    return /use a \.gpx/i.test(e.message) ? ['Please use a GPX, TCX or FIT activity file.', 'Lütfen GPX, TCX veya FIT etkinlik dosyası kullanın.', 'RM-101', e]
      : ['This activity file could not be read. Try exporting it again.', 'Bu etkinlik dosyası okunamadı. Yeniden dışa aktarmayı deneyin.', 'RM-102', e];
  }
}

async function addFiles(files, demo = false) {
  const vids = [...files].filter(f => f.type.startsWith('video/') || /\.(mp4|mov|mkv|avi)$/i.test(f.name));
  const gpx = [...files].find(f => ACTIVITY_EXT.test(f.name));
  if (st.demo && !demo && (vids.length || gpx)) clearFiles(); // never mix the demo ride with the visitor's own files
  if (gpx) { const bad = await readRide(gpx); if (bad) oops(...bad); }
  for (const f of vids) {
    if (st.clips.some(c => c.name === f.name && c.file.size === f.size)) continue;
    try { st.clips.push(await probe(f)); } catch (e) {
      if (e.noPicture) oops('This browser cannot play one of your videos (probably HEVC). Try Edge or Chrome on another computer, or film in H.264 (“Most compatible” on iPhone).', 'Bu tarayıcı videolarınızdan birini oynatamıyor (büyük olasılıkla HEVC). Başka bir bilgisayarda Edge veya Chrome deneyin ya da H.264 ile çekin (iPhone’da “En Uyumlu”).', 'RM-203', e);
      else oops('One video could not be opened by this browser. Try an MP4 file.', 'Bir video bu tarayıcıda açılamadı. MP4 dosyası deneyin.', 'RM-201', e);
    }
  }
  // only videos were chosen on the first screen: offer the activity file before the editor opens
  if (vids.length && st.clips.length && !st.ride && studio.view === 'start') await studio.askActivity(readRide);
  for (const c of st.clips) if (!c.cands) await findCandidates(c);
  fixEndTimes(st.clips); // phones that store when recording stopped (Samsung and most Android phones)
  autoSync();
  sortClips();
  rebuildOverlay(); refreshFiles(); story.refresh();
  studio.P.load(); studio.arrive({ videos: !!vids.length && !!st.clips.length });
  if (vids.length) scanVideos();
}

/** clips in recording order; everything that points to a clip by its number moves along */
function sortClips() {
  const old = [...st.clips], key = c => c.startUtc ?? 9e12;
  st.clips.sort((a, b) => key(a) - key(b));
  const to = i => st.clips.indexOf(old[i]), move = m => new Map([...m].map(([i, x]) => [to(i), x]));
  for (const s of new Set([...st.segs, ...st.banned])) s.clip = to(s.clip);
  if (st.picture) st.picture = move(st.picture);
  st.darkSpots = move(st.darkSpots);
}

/** takes one video out of the project; the file on the visitor's device is not touched */
function removeClip(c) {
  if (!st.clips.includes(c)) return;
  if (!st.ride && st.clips.length === 1) clearFiles(); // nothing left: back to the first screen
  else {
    const old = st.clips, to = i => st.clips.indexOf(old[i]), move = m => new Map([...m].map(([i, x]) => [to(i), x]).filter(([i]) => i >= 0));
    studio.P.pause(); studio.P.reel();
    st.clips = old.filter(x => x !== c);
    for (const s of new Set([...st.segs, ...st.banned])) s.clip = to(s.clip);
    st.segs = st.segs.filter(s => s.clip >= 0); st.banned = st.banned.filter(s => s.clip >= 0);
    if (st.picture) st.picture = move(st.picture);
    st.darkSpots = move(st.darkSpots);
    if (!st.clips.length) { st.scan?.abort(); studio.P.clear(); }
    resync(); refreshFiles();
    // a look at this video may still be running: let it end before the file is let go
    (st.scan?.job ?? Promise.resolve()).finally(() => URL.revokeObjectURL(c.url));
  }
  toast(L(`${c.name} was removed from this project. The file on your device is not deleted.`, `${c.name} bu projeden çıkarıldı. Cihazınızdaki dosya silinmedi.`), 5000);
}

/** back to the start screen, with nothing loaded */
function clearFiles() {
  st.rendering?.abort(); st.scan?.abort(); studio.clear();
  st.clips.forEach(c => URL.revokeObjectURL(c.url));
  Object.assign(st, { clips: [], ride: null, rideFile: '', offset: 0, overlay: null, layout: null, segs: [], banned: [], picture: null, darkSpots: new Map(), demo: false, tzByHand: false });
  $('#titleIn').value = ''; $('#hlList').innerHTML = ''; $('#result').hidden = true; goHome.hide(); share.hide();
  showOffset(); refreshFiles(); story.refresh();
}

// ---------- demo ride (img/demo): goes through the same steps as the visitor's own files ----------
const DEMO = { files: ['demo-clip-1.mp4', 'demo-clip-2.mp4', 'demo-clip-3.mp4', 'demo-ride.gpx'], bytes: 10122847 };
async function loadDemo() {
  if (st.loadingDemo) return;
  const prog = $('#demoProg'), bar = prog.querySelector('.bar'), lbl = prog.querySelector('.lbl'), btn = $('#dropDemo');
  st.loadingDemo = true; btn.disabled = true; prog.hidden = false;
  let got = 0;
  const show = () => { const p = Math.min(99, Math.round((got / DEMO.bytes) * 100)); bar.style.width = `${p}%`; lbl.textContent = L(`Loading the demo ride… ${p}%`, `Demo sürüş yükleniyor… %${p}`); };
  show();
  try {
    const files = await Promise.all(DEMO.files.map(async name => {
      const r = await fetch(`img/demo/${name}`);
      if (!r.ok) throw new Error(`demo ${r.status}`);
      const parts = [], rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; show(); }
      return new File(parts, name, { type: name.endsWith('.mp4') ? 'video/mp4' : 'application/gpx+xml' });
    }));
    clearFiles();
    st.demo = true; await addFiles(files, true); st.demo = !!st.clips.length; refreshFiles();
    window.gtag?.('event', 'demo_ride'); // anonymous usage count, no personal data
  } catch (e) { oops('The demo ride could not be loaded. Check your internet connection and try again.', 'Demo sürüş yüklenemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.', 'RM-103', e); }
  finally { st.loadingDemo = false; btn.disabled = false; prog.hidden = true; }
}

// ---------- looking at the picture (movement, camera turns, zooms, dark parts) ----------
/** looks at every video once (key frames), then picks the clips again with the picture mixed in */
function scanVideos() {
  st.scan?.abort();
  const ac = new AbortController(), clips = [...st.clips], prog = $('#scanProg'), bar = prog.querySelector('.bar'), lbl = prog.querySelector('.lbl');
  st.scan = ac; st.picture = null; st.darkSpots = new Map(); // clip numbers change when videos are added
  const job = (async () => {
    const out = new Map(), tot = clips.reduce((a, c) => a + c.duration, 0) || 1;
    let done = 0;
    prog.hidden = false; bar.style.width = '0';
    for (const c of clips) {
      if (ac.signal.aborted) return;
      if (!st.clips.includes(c)) { done += c.duration; continue; } // taken out meanwhile
      const show = f => { const p = Math.round(((done + f * c.duration) / tot) * 100); bar.style.width = `${p}%`;
        lbl.textContent = L(`Looking at your videos… ${p}%`, `Videolarınıza bakılıyor… %${p}`); };
      show(0);
      const sc = await scanClip(c, { onStep: show, signal: ac.signal }).catch(e => { console.warn('[RM-302]', e); return null; });
      if (sc) out.set(c, sc);
      done += c.duration;
    }
    if (ac.signal.aborted) return;
    prog.hidden = true;
    const seen = [...out].map(([c, x]) => [st.clips.indexOf(c), x]).filter(([i]) => i >= 0); // clip numbers as they are now
    st.picture = seen.length ? new Map(seen) : null;
    if (st.picture) refreshHighlights();
  })();
  job.finally(() => { if (st.scan === ac) { st.scan = null; prog.hidden = true; } });
  ac.job = job;
}

/** the picture scores, plus any dark spots found by checking the picks (when the scan could not run) */
function pictureMap() {
  if (!st.darkSpots.size) return st.picture;
  const m = new Map(st.picture || []);
  for (const [ci, times] of st.darkSpots) {
    const c = st.clips[ci], a = Float64Array.from(m.get(ci) || new Float64Array(Math.ceil(c.duration)).fill(NaN));
    for (const t of times) for (let k = Math.max(0, Math.floor(t - 1.5)); k <= Math.min(a.length - 1, Math.ceil(t + 1.5)); k++) a[k] = -1;
    m.set(ci, a);
  }
  return m;
}

/** without a picture scan: look at each picked clip and swap dark ones for another moment (Android app 0.9.19) */
async function skipDark() {
  let swapped = 0;
  for (let round = 0; round < 3; round++) {
    let found = 0;
    for (const s of st.segs.filter(x => !x.off)) {
      const mid = s.start + s.dur / 2, times = s.dur <= 1.5 ? [mid] : [s.start + 0.2, mid, s.start + s.dur - 0.2];
      const b = await brightnessAt(st.clips[s.clip], times).catch(() => []);
      b.forEach((x, k) => { if (x && isDarkFrame(x[0], x[1])) { found++; st.darkSpots.set(s.clip, [...(st.darkSpots.get(s.clip) || []), times[k]]); } });
    }
    if (!found) break;
    swapped += found; refreshHighlights();
  }
  if (swapped) toast(L('Dark parts (covered lens, camera at the ground) were left out of the reel.', 'Karanlık kısımlar (kapalı lens, yere bakan kamera) reelden çıkarıldı.'), 5000);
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
    // start from this computer's time zone, unless the camera zone was set by hand in this project
    // (a zone saved from an earlier ride could pull the clips half an hour off)
    st.tz = resolveSync(st.clips, st.ride, st.tzByHand ? st.tz : -new Date().getTimezoneOffset() / 60);
    S.tz = st.tz; save();
  }
  resync();
}

function resync() {
  applySync(st.clips, st.tz, st.offset, st.ride);
  $('#tzIn').value = st.tz; showOffset();
  rebuildOverlay(); refreshHighlights(); studio?.refresh();
}

/** offset = whole minutes (number box) + seconds (slider, ±30 s) */
function showOffset(all = true) {
  if (all) { const min = Math.trunc(st.offset / 60); $('#offMin').value = min; $('#offIn').value = st.offset - min * 60; }
  const sign = st.offset < 0 ? '−' : '+', a = Math.abs(st.offset);
  $('#offLbl').textContent = a >= 60 ? `${sign}${Math.floor(a / 60)} min ${(a % 60).toFixed(1)} s` : `${sign}${a.toFixed(1)} s`;
}

function refreshFiles() {
  const has = !!st.ride;
  $('#demoNote').hidden = !st.demo;
  $('#sportRow').hidden = $('#toStory').hidden = !has; $('#noDataNote').hidden = has; $('#dataChkRow').hidden = !has;
  $('#ovFree').hidden = $('#ovPro').hidden = !dataOn();
  studio.refresh();
}

// ---------- overlay + preview ----------
function rebuildOverlay() {
  const c = st.clips[0]; // one frame size for the whole video
  if (!c) return;
  const [, , cw, ch] = sourceCrop(c.width, c.height, S.stamp, STAMP_BOX);
  st.layout = makeLayout(S.kind, cw, ch);
  canvas.width = st.layout.W; canvas.height = st.layout.H;
  st.overlay = dataOn() ? new Overlay(st.ride, st.layout, { maxHr: +S.maxHr, title: $('#titleIn').value, tzHours: st.tz, style: freeStyle(st.sport, st.ride.has) }) : null;
  st.fx = new FxComposer(st.layout.W, st.layout.H);
}

// ---------- highlights / auto edit ----------
/** the reel length is the whole video: the moments plus the Activity story at the end (Prof, 25 Dec 2026; as in the phone app) */
const storyLen = () => (dataOn() ? CARD_LEN : 0);
/** seconds of moments: what the story leaves free, or all the synced footage (all footage without an activity file) when that is less */
const LEN_CAP = FREE_LEN; // longer reels are Reelmetry Pro
function maxLen() {
  const cov = st.ride
    ? st.clips.reduce((a, c) => a + c.duration * (c.noStats ? 1 : covered(c, st.ride)), 0)
    : st.clips.reduce((a, c) => a + c.duration, 0);
  return Math.max(3, Math.min(LEN_CAP - storyLen(), Math.floor(cov)));
}

/** the line under the reel length */
function showMax() {
  if (!st.clips.length) return;
  const mx = maxLen(), cuts = st.segs.reduce((t, x) => t + x.dur, 0), end = endCard() ? CARD_LEN : 0;
  const short = mx < LEN_CAP - end; // the footage does not fill the reel
  if (cuts && !short) {
    $('#hlMax').textContent = L(`Actual ${fmt(cuts + end)}${end ? ` (${fmt(cuts)} moments + ${fmt(end)} Activity story)` : ''}.`, `Gerçek ${fmt(cuts + end)}${end ? ` (${fmt(cuts)} anlar + ${fmt(end)} Etkinlik hikâyesi)` : ''}.`);
    return;
  }
  $('#hlMax').textContent = short && cuts ? L(`The reel is ${Math.round(cuts + end)} s: ${st.ride ? 'that is all the synced footage' : 'that is all the footage'}.`,
    `Reel ${Math.round(cuts + end)} sn: ${st.ride ? 'senkronize görüntünün tamamı bu kadar' : 'görüntünün tamamı bu kadar'}.`) : '';
}

const pickFor = clipLen => pickReel({ ride: st.ride, clips: st.clips, len: maxLen(), clipLen, sport: st.sport, seed: st.seed, picture: pictureMap(), auto: null });
/** videos that got no moment, and the one-press switch that lets them in */
function showFit() {
  const on = st.segs.length > 0;
  showLeftOut($('#fitNote'), on ? leftOut({ clips: st.clips, segs: currentSegs(), usable: (c, i) => (!st.ride || c.noStats || covered(c, st.ride) >= 0.05) && !st.picture?.get(i)?.every(v => v < 0), clipLen: +S.hlClip, lengths: FREE_CLIPS, pick: pickFor }) : null,
    L, len => { S.hlClip = len; $('#hlClip').value = String(len); save(); refreshHighlights(); });
}

/** picks the clips again (settings changed, files changed, or "Shuffle") */
function refreshHighlights() {
  const list = $('#hlList');
  st.segs = []; st.banned = [];
  if (!st.clips.length) { list.innerHTML = ''; showFit(); studio?.P.load(); return; }
  showMax();
  try {
    st.segs = pickFor(+S.hlClip);
    if (!st.segs.length) throw new Error('too short');
    drawList(); showMax();
  } catch (e) {
    console.warn('[RM-301]', e);
    const why = /overlap/.test(e.message) ? L('The videos do not overlap the activity data. Check the sync.', 'Videolar etkinlik verisiyle örtüşmüyor. Senkronizasyonu kontrol edin.')
      : L('Could not pick the moments: the clips may be too short.', 'Anlar seçilemedi: klipler çok kısa olabilir.');
    list.innerHTML = `<li class="warn">${esc(why)} (${L('ref', 'kod')} RM-301)</li>`; $('#momSub').textContent = ''; showFit();
    studio?.P.load();
  }
}

/** the list of moments: a press shows one in the preview */
function drawList() {
  const list = $('#hlList'), keep = st.segs.filter(s => !s.off), from = new Set(keep.map(s => s.clip)).size;
  const at = s => (st.ride && s.utc != null && !st.clips[s.clip].noStats ? fmtTime(Math.max(0, s.utc - st.ride.t0)) : fmt(s.start));
  $('#momSub').textContent = L(`${keep.length} ${keep.length === 1 ? 'moment' : 'moments'} from ${from} ${from === 1 ? 'clip' : 'clips'}`, `${from} klipten ${keep.length} an`);
  list.innerHTML = st.segs.map((s, i) => `<li data-i="${i}"${s.off ? ' class="off"' : ''}><button type="button" class="go"><i class="pic"></i><span><b>${esc(s.label ? trLabel(s.label) : st.clips[s.clip].name)}</b><small>${at(s)} • ${+s.dur.toFixed(2)} ${L('s', 'sn')}</small></span></button>`
    + '</li>').join('');
  $$('#hlList li').forEach((li, i) => { if (i < 60) studio?.thumbs.get(st.clips[st.segs[i].clip], st.segs[i].start + st.segs[i].dur / 2).then(u => { if (u) li.querySelector('.pic').style.backgroundImage = `url(${u})`; }); });
  showFit();
  studio?.P.load();
}

/** the label chip for a segment: always in Highlights, optional in an auto edit */
const segLabel = () => null; // moment labels are Reelmetry Pro

const trLabel = s => (window.I18N?.lang === 'tr' ? s.replace('Rolling out', 'Yola çıkış').replace('Top speed', 'En yüksek hız').replace('Max heart rate', 'En yüksek nabız')
  .replace('Heart rate', 'Nabız').replace('Climbing', 'Tırmanış').replace('Descent', 'İniş').replace('Sprint', 'Sprint').replace('Cruising', 'Seyir')
  .replace('Fastest pace', 'En hızlı tempo').replace('Steady', 'Sabit tempo').replace('Your pick', 'Sizin seçiminiz') : s);


/** what the reel is made of now, in playing order */
const currentSegs = () => st.segs.filter(x => !x.off);

// ---------- render ----------
async function doRender() {
  if (st.rendering) return;
  if (!window.MediaRecorder) return toast(L('This browser cannot record video. Use Chrome or Edge on a computer.', 'Bu tarayıcı video kaydedemiyor. Bilgisayarda Chrome veya Edge kullanın.'), 6000);
  // the picture is still being looked at: wait for it, then check the picks for dark parts if it couldn't run
  $('#renderBtn').disabled = true;
  try {
    if (st.scan) { toast(L('Finishing the look at your videos first…', 'Önce videolarınıza bakma işlemi bitiriliyor…')); await st.scan.job; }
    if (!st.picture && st.segs.length) await skipDark();
  } finally { $('#renderBtn').disabled = false; }
  const segs = st.segs.filter(x => !x.off).map(x => ({ ...x, label: null })); // full-video output is Reelmetry Pro
  if (!segs?.length) return oops('Nothing to render: check the sync.', 'Oluşturulacak bir şey yok: senkronizasyonu kontrol edin.', 'RM-402');
  studio.P.pause();
  const exact = canEncode();
  const mime = exact ? 'video/mp4' : pickMime(), ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const s = st.ride?.summary() || null, startSec = startSeconds();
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
  lastExport.made(S.kind === 'landscape' ? '16:9' : '9:16');
  const ac = new AbortController(); st.rendering = ac;
  const prog = $('#renProg'), bar = prog.querySelector('.bar'), lbl = prog.querySelector('.lbl');
  prog.hidden = false; bar.style.width = '0'; $('#renderBtn').disabled = true; $('#result').hidden = true; goHome.hide(); share.hide(); $('#renderBtn').hidden = true; $('#exportDlg').dataset.busy = '1';
  const total = segs.reduce((a, x) => a + x.dur, 0);
  try {
    const job = {
      clips: st.clips, segments: segs, overlay: st.overlay, summary: s, stampMode: S.stamp, stampBox: STAMP_BOX,
      highlights: true, showTitle: false, brand: true, // title card and music are Reelmetry Pro; the logo is always on
      musicUrl: null, musicVol: 0, camVol: +S.camVol, writable, signal: ac.signal,
      card: endCard(), // ride summary card at the end: always on in the free version
      layout: st.layout, title: $('#titleIn').value, date: titleDate(startSec),
    };
    // preferred: frame-exact WebCodecs encoder; fallback: real-time recording
    const tracks = exact ? await prepareTracks(st.clips, segs) : null;
    let out;
    if (tracks) {
      out = await keepAwake(() => encodeVideo({ ...job, tracks, onProgress: (p, note) => {
        bar.style.width = `${p * 100}%`;
        lbl.textContent = `${L('Rendering', 'Oluşturuluyor')}… ${Math.round(p * 100)}% · ${note || ''}`;
      } }));
    } else {
      if (exact) toast(L('This video format can’t be decoded directly; using real-time recording. Keep this tab in front.', 'Bu video biçimi doğrudan çözülemiyor; gerçek zamanlı kayıt kullanılıyor. Sekmeyi önde tutun.'), 7000);
      out = await keepAwake(() => renderVideo({ ...job, onProgress: p => {
        bar.style.width = `${p * 100}%`;
        const left = (1 - p) * total;
        lbl.textContent = L(`Rendering… ${Math.round(p * 100)}% · ${left > 90 ? Math.round(left / 60) + ' min' : Math.round(left) + ' s'} left`,
          `Oluşturuluyor… %${Math.round(p * 100)} · ${left > 90 ? Math.round(left / 60) + ' dk' : Math.round(left) + ' sn'} kaldı`);
      } }));
    }
    firstExport();
    window.gtag?.('event', 'video_made', { mode: S.mode, shape: S.kind, seconds: Math.round(total) }); // anonymous usage count, no personal data
    goHome.show(!out.saved);
    share.show(out.saved ? {} : { blob: out.blob, name });
    if (out.saved) toast(L('Saved to the file you chose.', 'Seçtiğiniz dosyaya kaydedildi.'), 6000);
    else {
      const url = URL.createObjectURL(out.blob);
      $('#resultVideo').src = url;
      const a = $('#downloadLink'); a.href = url; a.download = name;
      a.textContent = L(`Save video (${out.ext.toUpperCase()}, ${(out.blob.size / 1e6).toFixed(0)} MB)`, `Videoyu kaydet (${out.ext.toUpperCase()}, ${(out.blob.size / 1e6).toFixed(0)} MB)`);
      $('#result').hidden = false;
      toast(L('Done! Preview it, then save it.', 'Hazır! İzleyin, sonra kaydedin.'));
    }
  } catch (e) {
    try { await writable?.abort(); } catch {}
    if (e.name === 'AbortError') toast(L('Render cancelled.', 'İptal edildi.'));
    else oops('The video could not be made. Try again, or use fewer or shorter clips.', 'Video oluşturulamadı. Tekrar deneyin ya da daha az veya daha kısa klip kullanın.', 'RM-401', e);
  } finally {
    st.rendering = null; prog.hidden = true; $('#renderBtn').disabled = false; $('#renderBtn').hidden = !$('#result').hidden; delete $('#exportDlg').dataset.busy;
  }
}

/** when the ride (or the first video) started */
function startSeconds() {
  const first = st.clips[clipOrder(st.clips, true)[0]];
  return st.ride ? st.ride.t0 : first?.startUtc ?? (first?.file.lastModified ?? Date.now()) / 1000;
}

/** date line for the title card when there is no activity data: "3 Dec 2026" */
function titleDate(sec) {
  const t = new Date((sec + st.tz * 3600) * 1000);
  if (!Number.isFinite(t.getTime())) return '';
  const mon = L('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec', 'Oca Şub Mar Nis May Haz Tem Ağu Eyl Eki Kas Ara').split(' ')[t.getUTCMonth()];
  return `${t.getUTCDate()} ${mon} ${t.getUTCFullYear()}`;
}

// ---------- UI ----------
function applyUI() {
  $('#showData').checked = S.showData;
  $('#hlClip').value = String(S.hlClip);
  $('#maxHr').value = S.maxHr; $('#stampSel').value = S.stamp;
  $('#camVol').value = S.camVol;
}

function bind() {
  $('#vidBtn').onclick = $('#storyVidBtn').onclick = () => $('#vidIn').click();
  $('#dropAll').onclick = () => $('#allIn').click();
  $('#allIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#dropDemo').onclick = loadDemo; $('#demoOff').onclick = clearFiles;
  $('#gpxBtn').onclick = $('#dropGpx').onclick = $('#storyFileBtn').onclick = () => $('#gpxIn').click();
  $('#vidIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#gpxIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#resetBtn').onclick = clearFiles;
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || e.target === drop) drop.classList.remove('over'); }));
  document.addEventListener('drop', e => { if (e.dataTransfer?.files?.length && !studio.answer(e.dataTransfer.files)) addFiles(e.dataTransfer.files); });

  $('#tzIn').onchange = e => { st.tz = +e.target.value || 0; st.tzByHand = true; S.tz = st.tz; save(); resync(); };
  $('#offIn').oninput = e => { st.offset = Math.round(+$('#offMin').value || 0) * 60 + +e.target.value; showOffset(false); applySync(st.clips, st.tz, st.offset, st.ride); };
  $('#offIn').onchange = () => resync();
  $('#offMin').onchange = e => { st.offset = (Math.round(+e.target.value) || 0) * 60 + +$('#offIn').value; resync(); };
  $('#stampBtn').onclick = readStamps;
  $('#hlClip').onchange = e => { S.hlClip = +e.target.value; save(); refreshHighlights(); };
  $('#hlList').onclick = e => {
    const li = e.target.closest('li[data-i]'); if (!li) return;
    const P = studio.P; P.reel();
    const i = P.segs.indexOf(st.segs[+li.dataset.i]);
    if (i >= 0) P.seek(P.offsets[i] + 0.01);
  };
  $('#showData').onchange = e => { S.showData = e.target.checked; save(); rebuildOverlay(); refreshFiles(); refreshHighlights(); };
  $('#sportSel').onchange = e => { st.sport = e.target.value; rebuildOverlay(); refreshHighlights(); };
  $('#maxHr').onchange = e => { S.maxHr = +e.target.value || 185; save(); rebuildOverlay(); };
  initUnits(S, () => { save(); rebuildOverlay(); refreshFiles(); if (st.clips.length) refreshHighlights(); story.refresh(); });
  $('#stampSel').onchange = e => { S.stamp = e.target.value; save(); rebuildOverlay(); };
  const pct = () => { $('#camPct').textContent = `${Math.round(S.camVol * 100)}%`; studio.P.volume(); };
  $('#camVol').oninput = e => { S.camVol = +e.target.value; save(); pct(); };
  pct();
  $('#renderBtn').onclick = doRender;
  $('#renCancel').onclick = () => st.rendering?.abort();
  window.I18N?.on(() => { fillSports(); showMax(); refreshFiles(); if (st.segs.length) drawList(); story.refresh(); studio.setView(studio.view); });
}

const goHome = initGoHome({ home: '#homeLink', download: '#downloadLink', L, toast });
const lastExport = initLastExport({ state: () => videoState(S, st), L });
const share = initShare({ box: '#shareBox', download: '#downloadLink', full: false, L, toast });


/** one title for the opening card and the Activity story */
function setTitle(t) { $('#titleIn').value = t; $('#projName').textContent = t || st.ride?.name || st.clips[0]?.name || ''; rebuildOverlay(); }
/** the Activity story of its own, without any video */
const story = initStory({ getRide: () => st.ride, getTz: () => st.tz, items: S.story, getTitle: () => $('#titleIn').value, setTitle, changed: () => { save(); studio.P.load(); }, full: false, L, toast, oops, onDone: firstExport });

/** the ride card a reel ends with, or null */
const endCard = () => (dataOn() ? story.card() : null);

let studio = null;

/** the export window: what will be made, and what will be left out */
function openExport(view) {
  if (view === 'story') return story.make();
  const P = studio.P;
  P.reel();
  const n = P.segs.length, bad = st.clips.filter(c => needsCheck(c, st.ride)).length, { W, H } = st.layout;
  const rows = [[L('Format', 'Biçim'), `${S.kind === 'landscape' ? '16:9' : '9:16'} • ${W}×${H}`],
    [L('Length', 'Uzunluk'), `${fmt(P.total)}${P.card ? L(` (${fmt(P.total - CARD_LEN)} moments + ${fmt(CARD_LEN)} Activity story)`, ` (${fmt(P.total - CARD_LEN)} anlar + ${fmt(CARD_LEN)} Etkinlik hikâyesi)`) : ''}`],
    [L('Moments', 'Anlar'), String(n)],
    [L('Activity stats', 'Etkinlik verileri'), dataOn() ? L('On', 'Açık') : L('Off', 'Kapalı')]];
  $('#exSum').innerHTML = rows.map(([k, x]) => `<dt>${k}</dt><dd>${esc(x)}</dd>`).join('');
  $('#exWarn').hidden = !bad;
  $('#exWarn').textContent = L(`${bad} ${bad === 1 ? 'clip is' : 'clips are'} left out: no overlap with the activity. Use Check timing, or keep it without stats.`, `${bad} klip dışarıda kaldı: etkinlikle örtüşmüyor. Zamanı kontrol edin ya da rakamsız kullanın.`);
  if (!st.rendering) { $('#renderBtn').hidden = false; $('#renderBtn').disabled = !n; } // a finished video stays here until the next one is started
  lastExport.check();
  studio.open('#exportDlg');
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
  document.body.classList.toggle('calm', !S.exported); $('#proCard').open = !!S.exported;
  fillSports();
  studio = initStudio({ st, S, save, L, toast, story, getSegs: currentSegs, getCard: endCard, label: segLabel,
    title: () => null,
    after: null,
    removeClip, retime: autoSync, resync, repick: refreshHighlights, rebuild: rebuildOverlay, exportNow: openExport });
  applyUI(); bind(); refreshFiles(); loadFonts().then(() => rebuildOverlay());
  if (location.hash === '#demo') loadDemo();
}
init();
