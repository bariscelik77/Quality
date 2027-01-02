// Clip probing and clock sync. No on-screen date stamp is needed: each clip's start time is
// taken from the video file itself (the recording time stored inside MP4/MOV files), from the
// file name, or from the file's saved time. Whichever of these lines up with the activity file
// wins. The burned-in camera clock (SJCAM etc.) is still read with Tesseract.js as an optional
// extra, and a start time can always be typed in.
export const STAMP_BOX = [0.665, 0.915, 0.325, 0.075]; // x, y, w, h as fractions of the frame
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const STAMP_RE = /(20\d\d)\D?([01]\d)\D?([0-3]\d)\D*([0-2]\d)\D?([0-5]\d)\D?([0-5]\d)/;
const NAME_RE = /(20\d\d)[_-]?([01]\d)([0-3]\d)[_-]?([0-2]\d)([0-5]\d)([0-5]\d)/;

const once = (el, ev) => new Promise((res, rej) => {
  const ok = () => { el.removeEventListener(ev, ok); el.removeEventListener('error', bad); res(); };
  const bad = () => { el.removeEventListener(ev, ok); el.removeEventListener('error', bad); rej(new Error('This video could not be read by the browser.')); };
  el.addEventListener(ev, ok); el.addEventListener('error', bad);
});

/** "camera clock" times are kept as naive seconds: Date.UTC of the wall-clock reading */
const naive = (y, mo, d, h, mi, s) => Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) / 1000;
export const fmtNaive = s => new Date(s * 1000).toISOString().replace('T', ' ').slice(0, 19);
export const parseNaive = str => {
  const m = String(str).trim().match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)$/);
  return m ? naive(...m.slice(1)) : null;
};

export async function probe(file) {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.playsInline = true;
  v.src = URL.createObjectURL(file);
  await once(v, 'loadedmetadata');
  if (!v.videoWidth) await once(v, 'loadeddata');
  // sound but no picture: usually HEVC (H.265), which not every browser can play
  if (!v.videoWidth) { const url = v.src; v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); throw Object.assign(new Error('This browser cannot show the picture of this video.'), { noPicture: true }); }
  return { file, name: file.name, url: v.src, el: v, duration: v.duration, width: v.videoWidth, height: v.videoHeight,
           startLocal: null, source: '', startUtc: null };
}

let workerP = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the text reader (Tesseract.js). Check your internet connection.')); document.head.appendChild(s); });
}
async function ocrWorker() {
  if (!workerP) workerP = (async () => {
    if (!window.Tesseract) await loadScript(TESS);
    const w = await window.Tesseract.createWorker('eng');
    await w.setParameters({ tessedit_char_whitelist: '0123456789/:-', tessedit_pageseg_mode: '7' });
    return w;
  })();
  return workerP;
}

async function readStampAt(clip, t, box, worker) {
  const v = clip.el;
  v.currentTime = Math.min(Math.max(t, 0), clip.duration - 0.05);
  await once(v, 'seeked');
  const [x, y, w, h] = box;
  const sx = Math.round(clip.width * x), sy = Math.round(clip.height * y);
  const sw = Math.min(clip.width - sx, Math.round(clip.width * w)), sh = Math.min(clip.height - sy, Math.round(clip.height * h));
  const c = document.createElement('canvas'); c.width = sw * 3; c.height = sh * 3;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (const thr of [200, 170, 225, 140]) {
    g.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height), p = img.data;
    for (let i = 0; i < p.length; i += 4) {
      const l = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2], o = l > thr ? 0 : 255; // dark text on white
      p[i] = p[i + 1] = p[i + 2] = o;
    }
    g.putImageData(img, 0, 0);
    const { data } = await worker.recognize(c);
    const m = data.text.replace(/\s/g, '').match(STAMP_RE);
    if (m) { const s = naive(...m.slice(1)); if (Number.isFinite(s)) return s; }
  }
  return null;
}

/** fills clip.startLocal (naive seconds of the first frame) */
export async function detectStart(clip, box = STAMP_BOX, onStep = () => {}) {
  const d = clip.duration, N = 5;
  const times = [Math.min(1, d / 2), ...Array.from({ length: N - 2 }, (_, k) => (d * (k + 1)) / (N - 1)), Math.max(d - 2, 0)];
  const starts = [];
  try {
    const worker = await ocrWorker();
    for (let i = 0; i < times.length; i++) {
      onStep(i / times.length);
      const s = await readStampAt(clip, times[i], box, worker).catch(() => null);
      if (s != null) starts.push(s + 0.5 - times[i]);
    }
  } catch (e) { console.warn(e); }
  if (starts.length) {
    const med = a => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
    const m = med(starts), good = starts.filter(s => Math.abs(s - m) < 5);
    clip.startLocal = med(good); clip.source = `stamp (${good.length}/${times.length})`;
    return clip;
  }
  const n = clip.name.match(NAME_RE);
  if (n) { clip.startLocal = naive(...n.slice(1)); clip.source = 'file name'; return clip; }
  clip.source = 'not found';
  return clip;
}

// ---------- start-time candidates that need no picture reading ----------
const MP4_EPOCH = 2082844800; // seconds from 1904-01-01 to 1970-01-01
const MIN_T = Date.UTC(2005, 0, 1) / 1000, MAX_T = () => Date.now() / 1000 + 2 * 86400;
const sane = t => Number.isFinite(t) && t > MIN_T && t < MAX_T();
const readAt = async (file, pos, len) => new DataView(await file.slice(pos, Math.min(file.size, pos + len)).arrayBuffer());

/** recording time from the MP4/MOV 'mvhd' box (seconds since 1970, as written by the camera) */
export async function mp4CreationTime(file) {
  try {
    let pos = 0;
    for (let guard = 0; pos + 8 <= file.size && guard < 200; guard++) {
      const h = await readAt(file, pos, 16);
      let size = h.getUint32(0); const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
      let hdr = 8;
      if (size === 1) { size = h.getUint32(8) * 2 ** 32 + h.getUint32(12); hdr = 16; }
      else if (size === 0) size = file.size - pos;
      if (size < hdr) return null;
      if (type === 'moov') {
        const m = await readAt(file, pos + hdr, Math.min(size - hdr, 1 << 20));
        for (let o = 0; o + 8 <= m.byteLength;) {
          const sz = m.getUint32(o), ty = String.fromCharCode(m.getUint8(o + 4), m.getUint8(o + 5), m.getUint8(o + 6), m.getUint8(o + 7));
          if (ty === 'mvhd') {
            const ver = m.getUint8(o + 8);
            const raw = ver === 1 ? m.getUint32(o + 12) * 2 ** 32 + m.getUint32(o + 16) : m.getUint32(o + 12);
            const t = raw - MP4_EPOCH;
            return sane(t) ? t : null;
          }
          if (sz < 8) break; o += sz;
        }
        return null;
      }
      pos += size;
    }
  } catch (e) { console.warn(e); }
  return null;
}

/**
 * Fills clip.cands with possible start times. kind: 'utc' = a real moment in time,
 * 'local' = camera wall-clock time, 'either' = could be either (cameras differ).
 */
export async function findCandidates(clip) {
  const c = [];
  const meta = await mp4CreationTime(clip.file);
  // MP4 stores the time the recording started (some cameras: when it was closed, so also try minus the length)
  if (meta != null) {
    c.push({ t: meta, kind: 'either', source: 'video file' });
    c.push({ t: meta - clip.duration, kind: 'either', source: 'video file' });
  }
  const n = clip.name.match(NAME_RE);
  if (n) { const t = naive(...n.slice(1)); if (sane(t)) c.push({ t, kind: 'either', source: 'file name' }); }
  const mod = clip.file.lastModified / 1000;
  if (sane(mod)) c.push({ t: mod - clip.duration, kind: 'utc', source: 'file time' });
  clip.cands = c;
  return clip;
}

/** OCR of the burned-in stamp, added as a candidate (optional; only when the user asks for it) */
export async function readStampCandidate(clip, box = STAMP_BOX, onStep) {
  const tmp = { ...clip, startLocal: null, name: '' };
  await detectStart(tmp, box, onStep);
  if (tmp.startLocal == null) return false;
  clip.cands = [{ t: tmp.startLocal, kind: 'local', source: 'date on video' }, ...(clip.cands || []).filter(x => x.source !== 'date on video')];
  return true;
}

const overlap = (s, d, t0, t1) => Math.max(0, Math.min(s + d, t1) - Math.max(s, t0));

/** the UTC start a candidate means for a given camera time zone; 'either' gives both readings */
const readings = (cand, tz) => cand.kind === 'utc' ? [cand.t] : cand.kind === 'local' ? [cand.t - tz * 3600] : [cand.t, cand.t - tz * 3600];

/** the readings of one clip as labelled options: "source#n#r" = n-th candidate of that source, r-th reading */
function options(clip, tz) {
  const seen = {}, out = [];
  for (const cand of clip.cands || []) {
    const n = (seen[cand.source] = (seen[cand.source] ?? -1) + 1);
    readings(cand, tz).forEach((utc, r) => out.push({ label: `${cand.source}#${n}#${r}`, utc, source: cand.source }));
  }
  return out;
}

/** one clip on its own (used when the chosen reading is missing for it): the first that sits mostly inside the activity, else the one that overlaps most */
function pickAlone(clip, tz, t0, t1) {
  let best = null;
  for (const o of options(clip, tz)) {
    const cov = overlap(o.utc, clip.duration, t0, t1);
    if (cov >= 0.5 * clip.duration) return { ...o, cov };
    if (!best || cov > best.cov) best = { ...o, cov };
  }
  return best;
}

/** a typed time always wins; else the reading chosen for all clips together (clip.rule), else the clip on its own */
function pick(clip, tz, t0, t1) {
  if (clip.typed != null) return { utc: clip.typed - tz * 3600, source: 'typed', cov: overlap(clip.typed - tz * 3600, clip.duration, t0, t1) };
  const o = clip.rule && options(clip, tz).find(x => x.label === clip.rule);
  return o ? { ...o, cov: overlap(o.utc, clip.duration, t0, t1) } : pickAlone(clip, tz, t0, t1);
}

/** which camera a clip probably came from: same kind of file name and same picture size */
const camOf = c => `${String(c.name).replace(/\d+/g, '#')} ${c.width}x${c.height}`;
/** seconds that clips share with each other (one camera films one clip after another, so this should be about 0) */
function pairOverlap(starts, clips) {
  let sum = 0;
  for (let i = 0; i < clips.length; i++) for (let j = i + 1; j < clips.length; j++)
    if (starts[i] != null && starts[j] != null)
      sum += Math.max(0, Math.min(starts[i] + clips[i].duration, starts[j] + clips[j].duration) - Math.max(starts[i], starts[j]));
  return sum;
}

/**
 * Picks the camera time zone (half-hour steps, within ±3 h of the usual zone) and, for each camera, ONE way of
 * reading the start time that is used for all its clips (clip.rule), e.g. "the time in the video file, as camera
 * clock time". Before, each clip took its own reading. When the activity file was a little shorter than the
 * videos, a wrong time zone could then push every clip inside the activity by mixing readings: the numbers were
 * 30 minutes off and the clips were listed out of order (Night Ride, 31 Dec 2026). Now a reading scores by how
 * much of the camera's video lies inside the activity, minus twice the time its clips would share with each
 * other, and a zone far from the usual one has to win clearly.
 */
export function resolveSync(clips, ride, preferred) {
  if (!ride) return preferred;
  const zones = Array.from({ length: 53 }, (_, k) => (k - 24) / 2).filter(z => Math.abs(z - preferred) <= 3)
    .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
  const cams = new Map();
  for (const c of clips) { const k = camOf(c); if (!cams.has(k)) cams.set(k, []); cams.get(k).push(c); }
  const total = clips.reduce((a, c) => a + c.duration, 0);
  const margin = d => Math.max(30, 0.02 * d); // a later option has to be clearly better, so near ties keep the usual zone and the first reading
  // moving every clip by whole half hours can fit more video inside a ride that started late or ended early,
  // so another zone than the usual one must be worth it: 20% of the video length for each hour away, and 10% more
  // for a half-hour zone (only a few countries use them) unless the usual zone is one
  const away = tz => 0.2 * total * Math.abs(tz - preferred) + (tz % 1 && !(preferred % 1) ? 0.1 * total : 0);
  /** best reading for one camera's clips at one zone: { rule, score, cov } */
  const bestFor = (list, tz) => {
    const labels = [];
    for (const c of list) for (const o of options(c, tz)) if (!labels.includes(o.label)) labels.push(o.label);
    const len = list.reduce((a, c) => a + c.duration, 0);
    let best = null;
    for (const rule of [...labels, null]) {
      const starts = list.map(c => {
        if (c.typed != null) return c.typed - tz * 3600;
        const o = rule && options(c, tz).find(x => x.label === rule);
        return (o || pickAlone(c, tz, ride.t0, ride.t1))?.utc ?? null;
      });
      const cov = list.reduce((a, c, i) => a + (starts[i] == null ? 0 : overlap(starts[i], c.duration, ride.t0, ride.t1)), 0);
      const score = cov - 2 * pairOverlap(starts, list);
      if (!best || score > best.score + margin(len)) best = { rule, score, cov };
    }
    return best;
  };
  let best = null;
  for (const tz of zones) {
    const per = [...cams.values()].map(list => [list, bestFor(list, tz)]);
    const cov = per.reduce((a, [, b]) => a + b.cov, 0), score = per.reduce((a, [, b]) => a + b.score, 0) - away(tz);
    if (cov > 0 && (!best || score > best.score + margin(total))) best = { tz, score, per };
  }
  if (!best) { for (const c of clips) c.rule = null; return preferred; }
  for (const [list, b] of best.per) for (const c of list) c.rule = b.rule;
  return best.tz;
}

export function applySync(clips, tz, offset = 0, ride = null) {
  for (const c of clips) {
    const p = pick(c, tz, ride?.t0 ?? -Infinity, ride?.t1 ?? Infinity);
    c.base = p ? p.utc : null; c.source = p ? p.source : '';
    c.startUtc = c.base == null ? null : c.base + offset;
    c.startLocal = c.base == null ? null : c.base + tz * 3600; // shown in the table as camera-clock time
  }
}

// ---------- recording times that are really the END of the recording (port of the Android app 0.9.19) ----------
// Samsung and most Android phones write the moment recording STOPPED into the video file, where other
// cameras write when it started. Read as a start, every video looks one video-length too late: the numbers
// are off and, with several videos, their clips overlap and the reel plays out of order (Olcay, 21 Dec 2026).

/** distance of `sec` from the nearest whole half hour (time zones), within 14.5 hours */
const zoneStep = sec => (Math.abs(sec) > 14.5 * 3600 ? Infinity : Math.abs(sec - 1800 * Math.round(sec / 1800)));
const metaOf = c => c.cands?.find(x => x.source === 'video file');
/** keep only the "stored time minus the length" reading of the video file's time, and try it first */
function useEndReading(c) {
  const m = metaOf(c);
  c.cands = [{ t: m.t - c.duration, kind: 'either', source: 'video file' }, ...c.cands.filter(x => x.source !== 'video file')];
  c.endFixed = true;
}

/** finds videos whose stored time is the end of the recording, by the file name or by how the videos overlap; safe to call again */
export function fixEndTimes(clips) {
  const undecided = [];
  for (const c of clips) {
    const m = metaOf(c);
    if (c.endFixed || !m || c.duration < 5) continue;
    const n = c.name.match(NAME_RE);
    if (!n) { undecided.push(c); continue; }
    // the file name is the start in local time; the stored time may be UTC, so ignore whole time zones
    const diff = m.t - naive(...n.slice(1));
    if (zoneStep(diff) > 3 && zoneStep(diff - c.duration) <= 3) useEndReading(c);
  }
  // no file name to compare with: if the videos overlap each other when the times are read as starts,
  // but line up when read as ends, they are ends
  if (undecided.length >= 2) {
    const asStart = pairOverlap(undecided.map(c => metaOf(c).t), undecided);
    const asEnd = pairOverlap(undecided.map(c => metaOf(c).t - c.duration), undecided);
    if (asStart > 2 && asEnd < asStart * 0.25) undecided.forEach(useEndReading);
  }
}
