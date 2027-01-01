// Reelmetry Pro (private page pro.html): every feature unlocked. Copy of the app before the free-tier lock (PR #14); settings kept apart from the free version.
// Reelmetry (web) — main UI.
import { loadRideFile, ACTIVITY_EXT } from './telemetry.js';
import { SPORTS, detectSport, titleOf } from './fields.js';
import { probe, findCandidates, readStampCandidate, resolveSync, applySync, fixEndTimes, STAMP_BOX } from './sync.js';
import { makeLayout, sourceCrop, loadFonts, fmtTime, camera } from './overlay.js';
import { fullSegments, clipOrder } from './highlights.js';
import { swapMoment, assignFx, rng } from './edit.js';
import { pickReel, leftOut, showLeftOut } from './moments.js';
import { FxComposer, FX_NAMES } from './fx.js';
import { analyseBeats } from './beats.js';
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
import { units, initUnits, relabel } from './units.js';
import { initOriginals } from './originals.js';
import { ProOverlay, LOOKS, PLACES, MAP_LOOKS, GAUGES, FIELDS, FIELD_TR, DEFAULT_PREFS, hasPlace, gaugesFor, gaugeFor, applyPrefs, proPreset, shows, loadLookFonts } from './looks.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const L = (en, tr) => (window.I18N ? window.I18N.L(en, tr) : en);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => fmtTime(t + 0.02).replace(/^0(\d:)/, '$1');
const parseTime = s => { const p = String(s).trim().split(':').map(Number); return !s || p.some(n => !Number.isFinite(n)) ? null : p.reduce((a, b) => a * 60 + b, 0); };
let toastT;
/** messages must also show above an open window (export, story), which otherwise covers the page */
const onTop = el => { if (!el.showPopover) return; el.popover = 'manual'; if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); };
const toast = (m, ms = 3500) => { const el = $('#toast'); el.textContent = m; onTop(el); el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); };

// ---------- settings ----------
/** plain message with a short reference code; the technical detail only goes to the browser console */
const oops = (en, tr, code, e) => { if (e) console.warn(`[${code}]`, e); toast(`${L(en, tr)} (${L('ref', 'kod')} ${code})`, 7000); };

const DEF = { kind: 'landscape', mode: 'highlights', hlLen: 60, hlClip: 5, tz: -new Date().getTimezoneOffset() / 60, maxHr: 185, stamp: 'off', musicVol: 0.7, camVol: 0.4, showTitle: true, brand: true,
  pace: 'snappy', trans: 'mixed', fxZoom: true, fxShake: true, keepOrder: true, showLabels: false, showData: true, place: {}, ov: DEFAULT_PREFS, sumCard: true, totalKg: 85, story: {} };
let S = { ...DEF };
try { S = { ...DEF, ...JSON.parse(localStorage.getItem('reelmetry-pro') || '{}') }; } catch {}
S.ov = { ...DEFAULT_PREFS, ...(S.ov || {}), totalKg: +S.totalKg || 85 };
S.rot = [0, 90, 180, 270].includes(+S.rot) ? +S.rot : 0; camera.rot = S.rot;
S.story = { ...(S.story || {}) }; // what the Activity story shows: { key: false } = left out
const save = () => { try { localStorage.setItem('reelmetry-pro', JSON.stringify(S)); } catch {} };

// ---------- state ----------
const st = { clips: [], ride: null, rideFile: '', sport: 'cycling', tz: S.tz, offset: 0, overlay: null, layout: null, segs: [], music: null, rendering: null, busy: false,
  seed: (Math.random() * 2 ** 31) | 0, beats: null, banned: [], fx: null, drag: null, hover: false,
  picture: null, scan: null, darkSpots: new Map(), edited: false }; // picture: Map clip → per-second liveliness (picture.js); edited: clips changed by hand
/** activity data drawn on the video? (needs an activity file, and the user can turn it off) */
const dataOn = () => !!st.ride && S.showData;
const canvas = $('#preview');

// ---------- files ----------
/** reads the activity file; returns null, or what to tell the visitor: [English, Turkish, code, error] */
async function readRide(file) {
  const was = titleOf(st.ride?.name); // the title follows the file, unless it was changed by hand
  try {
    st.ride = await loadRideFile(file); st.rideFile = st.ride.fileName = file.name; st.sport = detectSport(st.ride.type); $('#sportSel').value = st.sport; estimatePower();
    if (!$('#titleIn').value || $('#titleIn').value === was) $('#titleIn').value = titleOf(st.ride.name);
    return null;
  } catch (e) {
    return /use a \.gpx/i.test(e.message) ? ['Please use a GPX, TCX or FIT activity file.', 'Lütfen GPX, TCX veya FIT etkinlik dosyası kullanın.', 'RM-101', e]
      : ['This activity file could not be read. Try exporting it again.', 'Bu etkinlik dosyası okunamadı. Yeniden dışa aktarmayı deneyin.', 'RM-102', e];
  }
}

async function addFiles(files) {
  const vids = [...files].filter(f => f.type.startsWith('video/') || /\.(mp4|mov|mkv|avi)$/i.test(f.name));
  const gpx = [...files].find(f => ACTIVITY_EXT.test(f.name));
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
  if (st.edited && vids.length && st.clips.length) toast(L('Your own cuts were kept. Press “Pick again for me” to use the new videos too.', 'Kendi kesmeleriniz korundu. Yeni videoları da kullanmak için “Benim için yeniden seç” düğmesine basın.'), 6000);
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
    if (!st.segs.length) st.edited = false;
    if (!st.clips.length) { st.scan?.abort(); studio.P.clear(); }
    resync(); refreshFiles();
    // a look at this video may still be running: let it end before the file is let go
    (st.scan?.job ?? Promise.resolve()).finally(() => URL.revokeObjectURL(c.url));
  }
  toast(L(`${c.name} was removed from this project. The file on your device is not deleted.`, `${c.name} bu projeden çıkarıldı. Cihazınızdaki dosya silinmedi.`), 5000);
}

/** back to the first screen, with nothing loaded */
function clearFiles() {
  st.rendering?.abort(); st.scan?.abort(); studio.clear(); originals.stop();
  st.clips.forEach(c => URL.revokeObjectURL(c.url));
  Object.assign(st, { clips: [], ride: null, rideFile: '', offset: 0, overlay: null, layout: null, segs: [], banned: [], picture: null, darkSpots: new Map(), edited: false, tzByHand: false });
  $('#titleIn').value = ''; $('#hlList').innerHTML = ''; $('#result').hidden = true; goHome.hide(); share.hide(); $('#trimA').value = '0:00'; $('#trimB').value = '';
  showOffset(); refreshFiles(); story.refresh();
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
    if (st.picture && !st.edited) refreshHighlights(); // clips changed by hand stay as they are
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
    const bad = [];
    for (const s of st.segs.filter(x => !x.off && !x.manual)) { // moments added by hand always stay
      const before = found;
      const mid = s.start + s.dur / 2, times = s.dur <= 1.5 ? [mid] : [s.start + 0.2, mid, s.start + s.dur - 0.2];
      const b = await brightnessAt(st.clips[s.clip], times).catch(() => []);
      b.forEach((x, k) => { if (x && isDarkFrame(x[0], x[1])) { found++; st.darkSpots.set(s.clip, [...(st.darkSpots.get(s.clip) || []), times[k]]); } });
      if (found > before) bad.push(s);
    }
    if (!found) break;
    swapped += found;
    if (!st.edited) { refreshHighlights(); continue; }
    for (const s of bad) { // the list was changed by hand: only swap the dark clips
      const i = st.segs.indexOf(s), alt = swapMoment(st.segs, i, { ride: st.ride, clips: st.clips, banned: st.banned, seed: st.seed + i, picture: pictureMap() });
      st.banned.push(s);
      if (alt) st.segs[i] = alt; else s.off = true;
    }
    drawList();
  }
  if (swapped) toast(L('Dark parts (covered lens, camera at the ground) were left out of the reel.', 'Karanlık kısımlar (kapalı lens, yere bakan kamera) reelden çıkarıldı.'), 5000);
}

/** bike rides without a power meter get estimated power, marked "est." (not e-bikes: the motor's help can't be seen) */
function estimatePower() {
  if (!st.ride) return;
  st.ride.estimatePower(st.sport === 'cycling' && !/e-?_?bik|electric/i.test(st.ride.type) ? +S.totalKg : null);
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
  rebuildOverlay(); keepOrPick(); studio?.refresh();
}

/** after a change that is not about the cuts (timing, a new activity file, music): cuts made by hand stay, others are picked again */
function keepOrPick() {
  if (!st.edited) return refreshHighlights();
  for (const s of st.segs) { const u = st.clips[s.clip].startUtc; s.utc = u == null ? null : u + s.start; }
  drawList();
}

/** offset = whole minutes (number box) + seconds (slider, ±30 s) */
function showOffset(all = true) {
  if (all) { const min = Math.trunc(st.offset / 60); $('#offMin').value = min; $('#offIn').value = st.offset - min * 60; }
  const sign = st.offset < 0 ? '−' : '+', a = Math.abs(st.offset);
  $('#offLbl').textContent = a >= 60 ? `${sign}${Math.floor(a / 60)} min ${(a % 60).toFixed(1)} s` : `${sign}${a.toFixed(1)} s`;
}

function refreshFiles() {
  const has = !!st.ride;
  $('#sportRow').hidden = $('#toStory').hidden = !has; $('#noDataNote').hidden = has; $('#dataChkRow').hidden = !has;
  showOv(ovPart); $('#ovPlace').hidden = !dataOn() || !classicBottom();
  $('#sumEndRow').hidden = !dataOn(); $('#kgRow').hidden = !dataOn() || !st.ride.powerEstimated;
  if (dataOn()) drawStylePanel();
  studio.refresh();
}

// ---------- overlay + preview ----------
function rebuildOverlay() {
  const c = st.clips[0]; // one frame size for the whole video
  if (!c) return;
  const [, , cw, ch] = sourceCrop(c.width, c.height, S.stamp, STAMP_BOX);
  st.layout = makeLayout(S.kind, cw, ch);
  canvas.width = st.layout.W; canvas.height = st.layout.H;
  st.overlay = dataOn() ? new ProOverlay(st.ride, st.layout, { maxHr: +S.maxHr, title: $('#titleIn').value, tzHours: st.tz, prefs: S.ov, sport: st.sport, place: placeFor(S.kind) }) : null;
  st.fx = new FxComposer(st.layout.W, st.layout.H);
  $('#ovSize').value = placeFor(S.kind).s;
  if (dataOn()) drawStylePanel(); // the look previews follow the video format and the turn
}

// ---------- highlights / auto edit ----------
/** the chosen length is the whole video: the moments plus the Activity story at the end, when it is on (Prof, 25 Dec 2026; as in the phone app) */
const storyLen = () => (S.sumCard && dataOn() ? CARD_LEN : 0);
/** longest highlight video allowed: the synced footage (all footage without an activity file) plus the story, and never more than 10 minutes */
const LEN_CAP = 600;
function maxLen() {
  const cov = st.ride
    ? st.clips.reduce((a, c) => a + c.duration * (c.noStats ? 1 : covered(c, st.ride)), 0)
    : st.clips.reduce((a, c) => a + c.duration, 0);
  return Math.max(5, Math.min(LEN_CAP, Math.floor(cov) + storyLen()));
}
const minLen = () => (storyLen() ? 8 : 5);
/** what the clips really give, story included: moments spaced apart are fewer seconds than the footage */
let reach = Infinity, fits = {};
const askLen = () => Math.max(Math.min(minLen(), maxLen()), Math.min(+S.hlLen || 60, maxLen(), Math.floor(reach + 0.05)));
const clampLen = x => { const lim = Math.min(maxLen(), Math.floor(reach + 0.05)); return Math.round(Math.min(lim, Math.max(Math.min(minLen(), lim), Number.isFinite(x) && x > 0 ? x : 60))); };
/** can the videos really fill this length? */
const canLen = len => !st.clips.length || !!fits[len];
function showLens() {
  const len = st.clips.length ? askLen() : +S.hlLen;
  $('#hlLen').value = String(len); if (st.clips.length) $('#hlLen').max = Math.min(maxLen(), Math.floor(reach + 0.05));
  $('#hlLen').min = minLen();
  $$('[data-len]').forEach(b => {
    const ok = canLen(+b.dataset.len);
    b.disabled = !ok; b.title = ok ? '' : L('Not enough footage for this length', 'Bu uzunluk için yeterli görüntü yok');
    b.classList.toggle('on', ok && +b.dataset.len === len);
  });
  showMax();
}

/** the line under the reel length: asked for, and what the reel really is */
function showMax() {
  if (!st.clips.length) return;
  const cuts = st.segs.filter(x => !x.off).reduce((t, x) => t + x.dur, 0), end = endCard() ? CARD_LEN : 0;
  $('#hlMax').textContent = L(`Requested ${fmt(askLen())} • Actual ${fmt(cuts + end)}${end ? ` (${fmt(cuts)} moments + ${fmt(end)} Activity story)` : ''}. Longest with these clips and this moment length: ${fmt(Math.min(maxLen(), reach))}.`,
    `İstenen ${fmt(askLen())} • Gerçek ${fmt(cuts + end)}${end ? ` (${fmt(cuts)} anlar + ${fmt(end)} Etkinlik hikâyesi)` : ''}. Bu klipler ve an uzunluğuyla en fazla: ${fmt(Math.min(maxLen(), reach))}.`);
}

const pickFor = clipLen => pickReel({ ride: st.ride, clips: st.clips, len: Math.max(1, askLen() - storyLen()), clipLen, sport: st.sport, seed: st.seed, picture: pictureMap(), auto: null });
/** videos that got no moment, and the one-press switch that lets them in */
function showFit() {
  const on = S.mode === 'highlights' && !st.edited && st.segs.length > 0;
  showLeftOut($('#fitNote'), on ? leftOut({ clips: st.clips, segs: currentSegs(), usable: (c, i) => (!st.ride || c.noStats || covered(c, st.ride) >= 0.05) && !st.picture?.get(i)?.every(v => v < 0), clipLen: +S.hlClip, lengths: [...$('#hlClip').options].map(x => +x.value), pick: pickFor }) : null,
    L, len => { S.hlClip = len; $('#hlClip').value = String(len); save(); refreshHighlights(); });
}

/** picks the clips again (settings changed, files changed, or "Shuffle") */
function refreshHighlights() {
  const list = $('#hlList');
  st.segs = []; st.banned = []; st.edited = false; fits = {};
  if (!st.clips.length) { list.innerHTML = ''; showFit(); studio?.P.load(); return; }
  const story = storyLen(), pick = len => pickReel({ ride: st.ride, clips: st.clips, len: Math.max(1, len - story), clipLen: +S.hlClip, sport: st.sport, seed: st.seed, picture: pictureMap(),
      auto: S.mode === 'auto' ? { pace: S.pace, transition: S.trans, zoom: S.fxZoom, shake: S.fxShake, keepOrder: S.keepOrder, beats: st.music && st.beats !== 'busy' ? st.beats : null } : null });
  reach = Infinity;
  try {
    const most = pick(maxLen()), whole = segs => segs.reduce((t, x) => t + x.dur, story);
    reach = most.length ? whole(most) : Infinity;
    st.segs = askLen() >= Math.floor(reach + 0.05) ? most : pick(askLen());
    for (const len of $$('[data-len]').map(b => +b.dataset.len)) fits[len] = len <= maxLen() && (len === askLen() ? whole(st.segs) : whole(pick(len))) >= len - 0.25;
    showLens();
    if (!st.segs.length) throw new Error('too short');
    drawList();
  } catch (e) {
    console.warn('[RM-301]', e);
    const why = /overlap/.test(e.message) ? L('The videos do not overlap the activity data. Check the sync.', 'Videolar etkinlik verisiyle örtüşmüyor. Senkronizasyonu kontrol edin.')
      : L('Could not pick the moments: the clips may be too short.', 'Anlar seçilemedi: klipler çok kısa olabilir.');
    list.innerHTML = `<li class="warn">${esc(why)} (${L('ref', 'kod')} RM-301)</li>`; $('#momSub').textContent = ''; showFit();
    studio?.P.load();
  }
  showBeat();
}

/** the list of moments: a press shows one in the preview; each can be dropped / kept again and swapped for another */
function drawList() {
  const list = $('#hlList'), keep = st.segs.filter(s => !s.off), from = new Set(keep.map(s => s.clip)).size;
  const at = s => (st.ride && s.utc != null && !st.clips[s.clip].noStats ? fmtTime(Math.max(0, s.utc - st.ride.t0)) : fmt(s.start));
  const fxTxt = s => (s.fx ? ` • ${L(...FX_NAMES[s.fx.tin])}${s.fx.zoom ? ' • ' + L(s.fx.zoom === 'in' ? 'zoom in' : 'zoom out', s.fx.zoom === 'in' ? 'yakınlaş' : 'uzaklaş') : ''}${s.fx.shake ? ' • ' + L('shake', 'sarsıntı') : ''}` : '');
  $('#momSub').textContent = L(`${keep.length} ${keep.length === 1 ? 'moment' : 'moments'} from ${from} ${from === 1 ? 'clip' : 'clips'}`, `${from} klipten ${keep.length} an`)
    + (st.segs.length > keep.length ? L(` (${st.segs.length - keep.length} dropped)`, ` (${st.segs.length - keep.length} çıkarıldı)`) : '');
  $('#repick').hidden = !st.edited; showMax(); showFit();
  list.innerHTML = st.segs.map((s, i) => `<li data-i="${i}"${s.off ? ' class="off"' : ''}><button type="button" class="go"><i class="pic"></i><span><b>${esc(s.label ? trLabel(s.label) : st.clips[s.clip].name)}</b><small>${at(s)} • ${+s.dur.toFixed(2)} ${L('s', 'sn')}${fxTxt(s)}</small></span></button>`
    + `<span class="acts"><button type="button" data-act="drop" aria-label="${s.off ? L('Keep', 'Geri al') : L('Drop', 'Çıkar')}" title="${s.off ? L('Keep', 'Geri al') : L('Drop', 'Çıkar')}">${s.off ? '↺' : '✕'}</button>`
      + `<button type="button" data-act="swap" aria-label="${L('Swap for another moment', 'Başka bir anla değiştir')}" title="${L('Swap for another moment', 'Başka bir anla değiştir')}"${s.off ? ' disabled' : ''}>↻</button></span></li>`).join('');
  $$('#hlList li').forEach((li, i) => { if (i < 60) studio?.thumbs.get(st.clips[st.segs[i].clip], st.segs[i].start + st.segs[i].dur / 2).then(u => { if (u) li.querySelector('.pic').style.backgroundImage = `url(${u})`; }); });
  studio?.P.load();
  if (dataOn()) drawStylePanel(); // its pictures follow the first moment
}
function listAction(i, act) {
  const s = st.segs[i];
  st.edited = true;
  if (act === 'drop') { s.off = !s.off; drawList(); return; }
  const alt = swapMoment(st.segs, i, { ride: st.ride, clips: st.clips, banned: st.banned, seed: st.seed + i * 7919 + st.banned.length, picture: pictureMap() });
  if (!alt) return toast(L('No other moment left to swap in.', 'Yerine konacak başka an kalmadı.'));
  st.banned.push(s); st.segs[i] = alt;
  drawList(); showMoment(alt);
}

/** the preview jumps to a moment of the reel */
function showMoment(s) { const P = studio.P; P.reel(); const i = P.segs.indexOf(s); if (i >= 0) P.seek(P.offsets[i] + 0.01); }

/** adds the moment at the playhead as a clip (length: the clip setting, or about one beat in an auto edit) */
function addMoment() {
  const P = studio.P, c = st.clips[P.clip];
  if (!c) return;
  const auto = S.mode === 'auto', beat = auto && st.music && st.beats ? st.beats.period : null;
  const dur = auto ? (beat ? beat * Math.max(1, Math.round(0.75 / beat)) : 0.75) : +S.hlClip;
  const start = Math.max(0, Math.min(P.clipTime, c.duration - dur));
  if (st.ride && c.startUtc == null && !c.noStats) return toast(L('This clip is not synced yet.', 'Bu klip henüz senkronize değil.'));
  const seg = { clip: P.clip, start, dur, utc: c.startUtc == null ? null : c.startUtc + start, label: 'Your pick', hot: false, manual: true };
  if (auto) assignFx(seg, st.segs.length, { transition: S.trans, zoom: S.fxZoom, shake: S.fxShake }, rng(st.seed + st.segs.length));
  const order = clipOrder(st.clips, true), key = x => order.indexOf(x.clip) * 1e7 + x.start;
  let at = st.segs.length;
  if (!auto || S.keepOrder) { at = st.segs.findIndex(x => key(x) > key(seg)); if (at < 0) at = st.segs.length; }
  st.segs.splice(at, 0, seg); st.edited = true;
  drawList(); showMoment(seg); studio.setTab('moments');
  toast(L('Added to your reel.', 'Reel’inize eklendi.'));
}

function showBeat() {
  const el = $('#beatInfo');
  if (!el) return;
  el.textContent = !st.music ? L('Tip: add music under Audio and the cuts follow its beat.', 'İpucu: Ses adımından müzik ekleyin, kesmeler ritmine uysun.')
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
  if (S.mode === 'auto' && !st.edited) refreshHighlights();
}

/** the label chip for a segment: always in Highlights, optional in an auto edit */
const segLabel = seg => (!seg ? null : seg.fx ? (S.showLabels ? seg.label : null) : S.mode === 'highlights' ? seg.label : null);

const trLabel = s => (window.I18N?.lang === 'tr' ? s.replace('Rolling out', 'Yola çıkış').replace('Top speed', 'En yüksek hız').replace('Max heart rate', 'En yüksek nabız')
  .replace('Heart rate', 'Nabız').replace('Climbing', 'Tırmanış').replace('Descent', 'İniş').replace('Sprint', 'Sprint').replace('Cruising', 'Seyir')
  .replace('Fastest pace', 'En hızlı tempo').replace('Steady', 'Sabit tempo').replace('Your pick', 'Sizin seçiminiz') : s);

/** where the playhead is on all the clips joined together (for From and To) */
function joinedNow() {
  const P = studio.P;
  let pos = 0;
  for (const i of clipOrder(st.clips, true)) { if (i === P.clip) return pos + P.clipTime; pos += st.clips[i].duration; }
  return 0;
}
/** what the reel is made of now, in playing order */
function currentSegs() {
  if (S.mode !== 'full') return st.segs.filter(x => !x.off);
  return fullSegments(st.clips, parseTime($('#trimA').value) ?? 0, parseTime($('#trimB').value), !st.ride || st.clips.some(c => c.noStats));
}

// ---------- render ----------
async function doRender() {
  if (st.rendering) return;
  if (!window.MediaRecorder) return toast(L('This browser cannot record video. Use Chrome or Edge on a computer.', 'Bu tarayıcı video kaydedemiyor. Bilgisayarda Chrome veya Edge kullanın.'), 6000);
  if (S.mode !== 'full') {
    // the picture is still being looked at: wait for it, then check the picks for dark parts if it couldn't run
    $('#renderBtn').disabled = true;
    try {
      if (st.scan) { toast(L('Finishing the look at your videos first…', 'Önce videolarınıza bakma işlemi bitiriliyor…')); await st.scan.job; }
      if (!st.picture && st.segs.length) await skipDark();
    } finally { $('#renderBtn').disabled = false; }
  }
  originals.stop();
  const segs = currentSegs().map(x => ({ ...x, label: segLabel(x) }));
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
      highlights: S.mode !== 'full', showTitle: S.showTitle, brand: true,
      musicUrl: st.music?.url, musicVol: +S.musicVol, camVol: +S.camVol, writable, signal: ac.signal,
      card: endCard(), // ride summary card at the end of a reel
      layout: st.layout, title: $('#titleIn').value, date: titleDate(startSec),
      musicOffset: S.mode === 'auto' && st.beats?.offset ? st.beats.offset : 0,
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
function outlineOverlay(ctx) {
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
/** Overlays in four parts; without activity data only the title part has something to set */
let ovPart = 'look';
function showOv(name) {
  ovPart = name;
  const part = dataOn() ? name : 'title';
  $$('[data-ov]').forEach(b => { b.classList.toggle('on', b.dataset.ov === part); b.setAttribute('aria-pressed', b.dataset.ov === part); b.disabled = !dataOn() && b.dataset.ov !== 'title'; });
  $$('[data-ovp]').forEach(d => (d.hidden = d.dataset.ovp !== part));
}
const classicBottom = () => S.ov.look === 'classic' && S.ov.place === 'bottom';
function setOv(change) {
  S.ov = { ...S.ov, ...change }; save();
  $('#ovPlace').hidden = !dataOn() || !classicBottom();
  rebuildOverlay();
}
/** one look on a frame of the visitor's own video (a drawn scene until that frame is read) */
function drawThumb(cv, look, shot) {
  const Lt = lookLayout(), k = cv.width / Lt.W, g = cv.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, cv.height);
  [[0, '#5d7a99'], [0.45, '#9db0b8'], [0.5, '#5e7a4a'], [1, '#2b2e2c']].forEach(([o, c]) => sky.addColorStop(o, c));
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = sky; g.fillRect(0, 0, cv.width, cv.height);
  if (shot?.pic) g.drawImage(shot.pic, 0, 0, cv.width, cv.height);
  const ov = new ProOverlay(st.ride, Lt, { maxHr: +S.maxHr, prefs: { ...S.ov, look }, sport: st.sport });
  g.setTransform(k, 0, 0, k, 0, 0);
  ov.draw(g, shot?.utc ?? st.ride.t0 + (st.ride.t1 - st.ride.t0) * 0.62);
  g.setTransform(1, 0, 0, 1, 0, 0);
}
function lookLayout() { // the same frame as the video itself
  const c = st.clips[0], [, , cw, ch] = c ? sourceCrop(c.width, c.height, S.stamp, STAMP_BOX) : [0, 0, 1920, 1080];
  return makeLayout(S.kind, cw, ch);
}
/** the frame behind the look previews: the middle of the first moment with ride data */
function lookShot() {
  const s = st.segs.find(x => !x.off && x.utc != null && !st.clips[x.clip]?.noStats), c = s && st.clips[s.clip];
  if (!c || c.startUtc == null) return null;
  const t = s.start + s.dur / 2;
  return { clip: c, t, utc: c.startUtc + t, key: `${c.url}|${t.toFixed(1)}|${S.rot}` };
}
function drawStylePanel() {
  if (!st.ride) return;
  const p = S.ov, grid = $('#lookGrid'), shot = lookShot(), tall = S.kind !== 'landscape';
  grid.classList.toggle('tall', tall);
  const key = [st.rideFile, st.sport, S.maxHr, S.totalKg, units.miles, JSON.stringify({ ...p, look: 0 }), window.I18N?.lang, S.kind, shot?.key].join('|');
  if (grid.dataset.key !== key) {
    grid.innerHTML = LOOKS.map(([k, en, tr]) => `<button type="button" data-look="${k}"><canvas width="${tall ? 270 : 400}" height="${tall ? 480 : 225}"></canvas>${esc(L(en, tr))}</button>`).join('');
    $$('#lookGrid [data-look]').forEach(b => { drawThumb(b.querySelector('canvas'), b.dataset.look); b.onclick = () => setOv({ look: b.dataset.look }); });
    grid.dataset.key = key;
    if (shot && studio) studio.thumbs.frame(shot.clip, shot.t, lookLayout(), tall ? 270 : 400).then(pic => {
      if (pic && grid.dataset.key === key) $$('#lookGrid [data-look]').forEach(b => drawThumb(b.querySelector('canvas'), b.dataset.look, { ...shot, pic }));
    });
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
  setSeg('mode', S.mode);
  $('#hlOpts').hidden = S.mode === 'full'; $('#fullOpts').hidden = S.mode !== 'full';
  $('#autoOpts').hidden = S.mode !== 'auto'; $('#eachRow').hidden = S.mode === 'auto';
  $('#paceSel').value = S.pace; $('#transSel').value = S.trans; $('#fxZoom').checked = S.fxZoom; $('#fxShake').checked = S.fxShake;
  $('#keepOrder').checked = S.keepOrder; $('#showLabels').checked = S.showLabels; $('#showData').checked = S.showData;
  showLens(); $('#hlClip').value = String(S.hlClip);
  $('#maxHr').value = S.maxHr; $('#stampSel').value = S.stamp;
  $('#musicVol').value = S.musicVol; $('#camVol').value = S.camVol; $('#showTitle').checked = S.showTitle; $('#sumEnd').checked = S.sumCard; $('#totalKg').value = S.totalKg;
}

function bind() {
  $('#vidBtn').onclick = $('#storyVidBtn').onclick = () => $('#vidIn').click();
  $('#gpxBtn').onclick = $('#dropGpx').onclick = $('#storyFileBtn').onclick = () => $('#gpxIn').click();
  $('#vidIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#dropAll').onclick = () => $('#allIn').click();
  $('#allIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#gpxIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#resetBtn').onclick = clearFiles;
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || e.target === drop) drop.classList.remove('over'); }));
  document.addEventListener('drop', e => { if (e.dataTransfer?.files?.length && !studio.answer(e.dataTransfer.files)) addFiles(e.dataTransfer.files); });

  $$('[data-mode]').forEach(b => (b.onclick = () => { const was = S.mode; S.mode = b.dataset.mode; save(); applyUI(); if ((was === 'auto') !== (S.mode === 'auto')) refreshHighlights(); else studio.P.load(); }));
  $$('[data-len]').forEach(b => (b.onclick = () => { S.hlLen = clampLen(+b.dataset.len); save(); refreshHighlights(); applyUI(); }));
  const rotLbl = () => ($('#rotLbl').textContent = S.rot ? `${S.rot}°` : '');
  $('#rotBtn').onclick = () => { S.rot = (S.rot + 90) % 360; camera.rot = S.rot; save(); rotLbl(); rebuildOverlay(); };
  rotLbl();
  $$('[data-mode]').forEach(b => (b.onclick = () => { const was = S.mode; S.mode = b.dataset.mode; save(); applyUI(); if ((was === 'auto') !== (S.mode === 'auto')) refreshHighlights(); }));
  $('#tzIn').onchange = e => { st.tz = +e.target.value || 0; st.tzByHand = true; S.tz = st.tz; save(); resync(); };
  $('#offIn').oninput = e => { st.offset = Math.round(+$('#offMin').value || 0) * 60 + +e.target.value; showOffset(false); applySync(st.clips, st.tz, st.offset, st.ride); };
  $('#offIn').onchange = () => resync();
  $('#offMin').onchange = e => { st.offset = (Math.round(+e.target.value) || 0) * 60 + +$('#offIn').value; resync(); };
  $('#stampBtn').onclick = readStamps;
  $('#hlLen').onchange = e => { S.hlLen = clampLen(+e.target.value); save(); refreshHighlights(); applyUI(); };
  $('#hlClip').onchange = e => { S.hlClip = +e.target.value; save(); refreshHighlights(); };
  $('#hlList').onclick = e => {
    const li = e.target.closest('li[data-i]'); if (!li) return;
    const btn = e.target.closest('button[data-act]');
    if (btn) return listAction(+li.dataset.i, btn.dataset.act);
    const s = st.segs[+li.dataset.i];
    s.off ? studio.P.source(s.clip, s.start) : showMoment(s);
  };
  // pick the spot on the original clip first, then add it
  $('#addMoment').onclick = () => { studio.P.source(studio.P.clip, studio.P.clipTime); $('#addHere').focus(); toast(L('Move to the spot you want, then press “Add this moment”.', 'İstediğiniz yere gidin ve “Bu anı ekle” düğmesine basın.'), 5000); };
  $('#addHere').onclick = addMoment;
  $('#repick').onclick = () => refreshHighlights();
  const autoSet = (id, key, prop = 'value') => ($(id).onchange = e => { S[key] = e.target[prop]; save(); refreshHighlights(); });
  autoSet('#paceSel', 'pace'); autoSet('#transSel', 'trans'); autoSet('#fxZoom', 'fxZoom', 'checked'); autoSet('#fxShake', 'fxShake', 'checked'); autoSet('#keepOrder', 'keepOrder', 'checked');
  $('#showLabels').onchange = e => { S.showLabels = e.target.checked; save(); };
  $('#reroll').onclick = () => { st.seed = (st.seed * 48271 + 11) % 2147483647; refreshHighlights(); };
  $('#showData').onchange = e => { S.showData = e.target.checked; save(); rebuildOverlay(); refreshFiles(); keepOrPick(); };
  bindOverlayDrag();
  $$('[data-ov]').forEach(b => (b.onclick = () => showOv(b.dataset.ov)));
  $('#ovMap').onchange = e => setOv({ map: e.target.checked });
  $('#ovMapLook').onchange = e => setOv({ mapLook: e.target.value });
  $('#ovProf').onchange = e => setOv({ profile: e.target.checked });
  $('#ovGraph').onchange = e => setOv({ graph: e.target.checked });
  $('#ovStyleReset').onclick = () => setOv({ ...DEFAULT_PREFS, totalKg: +S.totalKg });
  $('#trimANow').onclick = () => { $('#trimA').value = fmt(joinedNow()); studio.P.load(); };
  $('#trimBNow').onclick = () => { $('#trimB').value = fmt(joinedNow()); studio.P.load(); };
  $('#trimA').onchange = $('#trimB').onchange = () => studio.P.load();
  $('#titleIn').oninput = e => setTitle(e.target.value);
  $('#titleIn').onchange = () => { story.refresh(); studio.P.load(); };
  $('#sportSel').onchange = e => { st.sport = e.target.value; estimatePower(); refreshFiles(); rebuildOverlay(); keepOrPick(); };
  $('#totalKg').onchange = e => { S.totalKg = Math.min(160, Math.max(40, +e.target.value || 85)); e.target.value = S.totalKg; S.ov = { ...S.ov, totalKg: S.totalKg }; save(); estimatePower(); rebuildOverlay(); if (dataOn()) drawStylePanel(); };
  $('#sumEnd').onchange = e => { S.sumCard = e.target.checked; save(); keepOrPick(); applyUI(); };
  $('#showTitle').onchange = e => { S.showTitle = e.target.checked; save(); };
  $('#maxHr').onchange = e => { S.maxHr = +e.target.value || 185; save(); rebuildOverlay(); if (dataOn()) drawStylePanel(); };
  initUnits(S, () => {
    save(); rebuildOverlay(); refreshFiles(); if (dataOn()) drawStylePanel();
    // moments changed by hand stay; only their names change
    if (st.edited) { st.segs.forEach(x => (x.label = relabel(x.label))); drawList(); studio.P.load(); } else if (st.clips.length) refreshHighlights();
    story.refresh();
  });
  $('#stampSel').onchange = e => { S.stamp = e.target.value; save(); rebuildOverlay(); };
  $('#musicVol').oninput = e => { S.musicVol = +e.target.value; save(); pct(); };
  const pct = () => { $('#musicPct').textContent = `${Math.round(S.musicVol * 100)}%`; $('#camPct').textContent = `${Math.round(S.camVol * 100)}%`; studio.P.volume(); };
  $('#camVol').oninput = e => { S.camVol = +e.target.value; save(); pct(); };
  pct();
  $('#musicBtn').onclick = () => $('#musicIn').click();
  $('#musicIn').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    e.target.value = '';
    setMusic({ name: f.name, url: URL.createObjectURL(f) });
  };
  $('#musicClear').onclick = () => {
    if (st.music) URL.revokeObjectURL(st.music.url); st.music = null; st.beats = null; originals.draw(); showMusic();
    studio.P.music(); if (S.mode === 'auto' && !st.edited) refreshHighlights(); else showBeat();
  };
  $('#renderBtn').onclick = doRender;
  $('#renCancel').onclick = () => st.rendering?.abort();
  window.I18N?.on(() => { fillSports(); showMax(); refreshFiles(); if (st.segs.length) drawList(); showBeat(); story.refresh(); originals.draw(); showMusic(); studio.setView(studio.view); });
}

function showMusic() { $('#musicName').textContent = st.music ? `♪ ${st.music.name}` : L('No music yet', 'Henüz müzik yok'); $('#musicClear').hidden = !st.music; }

/** the reel's music: the visitor's own file or one of the Reelmetry Originals */
function setMusic(m) {
  if (st.music) URL.revokeObjectURL(st.music.url);
  st.music = m;
  showMusic();
  originals.stop(); studio.P.music(); loadBeats();
}
const originals = initOriginals({ L, onPick: setMusic, current: () => st.music?.url,
  onError: e => oops('This track could not be played. Check the connection.', 'Bu parça çalınamadı. Bağlantıyı kontrol edin.', 'RM-701', e) });

const goHome = initGoHome({ home: '#homeLink', download: '#downloadLink', L, toast });
const lastExport = initLastExport({ state: () => videoState(S, st, [st.music?.name]), L });
const share = initShare({ box: '#shareBox', download: '#downloadLink', full: true, L, toast });


/** one title for the opening card and the Activity story */
function setTitle(t) { $('#titleIn').value = t; $('#projName').textContent = t || st.ride?.name || st.clips[0]?.name || ''; rebuildOverlay(); }
/** the Activity story of its own, without any video */
const story = initStory({ getRide: () => st.ride, getTz: () => st.tz, items: S.story, getTitle: () => $('#titleIn').value, setTitle, changed: () => { save(); studio.P.load(); }, full: true, L, toast, oops });

/** the ride card a reel ends with, or null */
const endCard = () => (S.mode !== 'full' && S.sumCard && dataOn() ? story.card() : null);

let studio = null;

/** the export window: what will be made, and what will be left out */
function openExport(view) {
  if (view === 'story') return story.make();
  const P = studio.P;
  P.reel();
  const n = P.segs.length, bad = st.clips.filter(c => needsCheck(c, st.ride)).length, { W, H } = st.layout;
  const rows = [[L('Format', 'Biçim'), `${S.kind === 'landscape' ? '16:9' : '9:16'} • ${W}×${H}`],
    [L('Length', 'Uzunluk'), `${fmt(P.total)}${P.card ? L(` (${fmt(P.total - CARD_LEN)} moments + ${fmt(CARD_LEN)} Activity story)`, ` (${fmt(P.total - CARD_LEN)} anlar + ${fmt(CARD_LEN)} Etkinlik hikâyesi)`) : ''}`],
    [L('Moments', 'Anlar'), S.mode === 'full' ? L('Full video', 'Tüm video') : String(n)],
    [L('Activity stats', 'Etkinlik verileri'), dataOn() ? L('On', 'Açık') : L('Off', 'Kapalı')],
    [L('Music', 'Müzik'), st.music?.name || L('None', 'Yok')]];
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
  fillSports();
  studio = initStudio({ st, S, save, L, toast, story, getSegs: currentSegs, getCard: endCard, label: segLabel,
    title: () => (S.showTitle ? { text: $('#titleIn').value, date: titleDate(startSeconds()), summary: st.ride?.summary() || null } : null),
    after: g => { if (st.overlay && (st.hover || st.drag)) outlineOverlay(g); },
    removeClip, retime: autoSync, resync, repick: () => (st.edited ? drawList() : refreshHighlights()), rebuild: rebuildOverlay, exportNow: openExport });
  applyUI(); bind(); showMusic(); refreshFiles(); Promise.all([loadFonts(), loadLookFonts()]).then(() => rebuildOverlay());
}
init();
