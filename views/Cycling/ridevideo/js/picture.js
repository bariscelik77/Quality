// Looks at the picture, like a person editing by eye (port of the Android app 0.9.19 / 0.9.20, idea: Olcay):
// movement compared with the video's usual, new scenes, camera turns and zooms, and dark parts (covered
// lens, pocket, camera at the ground) that should never be picked. Each video is looked at once, on this
// computer, at its key frames only (WebCodecs) or, where that can't be used, by jumping through the video.
// The Android app also finds faces, smiles and head turns; browsers have no built-in face finder, so the
// web version scores movement, camera turns, zooms and new scenes only.
import { openTracks } from './encode.js';

const GW = 64, GH = 36;
/** picture brightness below this counts as dark */
export const DARK_LUMA = 0.08;

/** nearly black, or dark and flat (covered lens); night rides with lights keep enough light or detail */
export const isDarkFrame = (mean, spread) => mean < 0.08 || (mean < 0.16 && spread < 0.05);

const grid = (() => {
  let c = null, g = null;
  return src => {
    if (!c) { c = document.createElement('canvas'); c.width = GW; c.height = GH; g = c.getContext('2d', { willReadFrequently: true }); }
    g.drawImage(src, 0, 0, GW, GH);
    const p = g.getImageData(0, 0, GW, GH).data, out = new Uint8Array(GW * GH);
    let sum = 0, sq = 0;
    for (let i = 0, k = 0; k < out.length; i += 4, k++) {
      const y = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
      out[k] = y; sum += y; sq += y * y;
    }
    const mean = sum / out.length / 255;
    return { g: out, luma: mean, spread: Math.sqrt(Math.max(0, sq / out.length / 65025 - mean * mean)) };
  };
})();

/** compares two brightness grids → [change (0..255), pan (cells, 0 = none), zoom (+1 in, -1 out, 0 none)] */
export function compareGrids(p, g, gw = GW, gh = GH) {
  const cx = gw / 2, cy = gh / 2, margin = 5;
  const diff = (dx, dy, s) => {
    let sum = 0, n = 0;
    for (let y = margin; y < gh - margin; y++) for (let x = margin; x < gw - margin; x++) {
      const sx = Math.trunc((x - cx) / s + cx - dx), sy = Math.trunc((y - cy) / s + cy - dy);
      if (sx < 0 || sy < 0 || sx >= gw || sy >= gh) continue;
      sum += Math.abs(g[y * gw + x] - p[sy * gw + sx]); n++;
    }
    return n ? sum / n : 0;
  };
  const base = diff(0, 0, 1);
  let best = base, bx = 0, by = 0;
  for (let dy = -4; dy <= 4; dy++) for (let dx = -5; dx <= 5; dx++) {
    if (!dx && !dy) continue;
    const d = diff(dx, dy, 1);
    if (d < best) { best = d; bx = dx; by = dy; }
  }
  const zin = diff(0, 0, 1.1), zout = diff(0, 0, 0.9), bestZoom = Math.min(zin, zout);
  const pan = best < base * 0.8 ? Math.hypot(bx, by) : 0;
  const zoom = bestZoom < Math.min(base, best) * 0.8 && base > 4 ? (zin < zout ? 1 : -1) : 0;
  return [base, pan, zoom];
}

function toLooks(frames) {
  let prev = null;
  return frames.map(({ t, g, luma }) => {
    const look = { t, change: -1, pan: 0, zoom: 0, luma };
    if (prev) [look.change, look.pan, look.zoom] = compareGrids(prev, g);
    prev = g;
    return look;
  });
}

/** key frames only, decoded with WebCodecs; null when this file or browser can't do it */
async function keyFrameScan(file, from, to, gap, onStep, signal) {
  if (!('VideoDecoder' in window)) return null;
  const tr = await openTracks(file);
  const vt = tr.video;
  if (!vt) return null;
  const keys = [];
  let last = -Infinity;
  for (const s of vt.samples) {
    if (!s.is_sync) continue;
    const t = s.cts / s.timescale;
    if (t < from - 0.5 || t > to + 0.5 || t - last < gap - 1e-3) continue;
    keys.push(s); last = t;
  }
  if (keys.length < 2) return null;
  const frames = [];
  let err = null;
  const dec = new VideoDecoder({
    output: f => { try { frames.push({ t: f.timestamp / 1e6, ...grid(f) }); } finally { f.close(); } },
    error: e => { err = e; },
  });
  try {
    dec.configure(vt.cfg);
    for (let i = 0; i < keys.length; i += 8) {
      if (signal?.aborted || err) break;
      for (const s of keys.slice(i, i + 8)) {
        const data = new Uint8Array(await file.slice(s.offset, s.offset + s.size).arrayBuffer());
        dec.decode(new EncodedVideoChunk({ type: 'key', timestamp: Math.round((s.cts / s.timescale) * 1e6), data }));
      }
      await dec.flush(); // every chunk is a key frame, so starting again after a flush is fine
      onStep?.(Math.min(1, (i + 8) / keys.length));
    }
  } catch (e) { err = e; }
  finally { if (dec.state !== 'closed') dec.close(); }
  if (err || frames.length < 2) { if (err) console.warn('key-frame scan failed, jumping through the video instead', err); return null; }
  return frames.sort((a, b) => a.t - b.t);
}

const seekTo = (v, t) => new Promise((res, rej) => {
  const ok = () => { v.removeEventListener('seeked', ok); v.removeEventListener('error', bad); res(); };
  const bad = () => { v.removeEventListener('seeked', ok); v.removeEventListener('error', bad); rej(new Error('seek failed')); };
  v.addEventListener('seeked', ok); v.addEventListener('error', bad);
  v.currentTime = t;
});

async function withVideo(clip, fn) {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = clip.url;
  try {
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; });
    return await fn(v);
  } finally { v.removeAttribute('src'); v.load(); }
}

/** fallback: jump through the video (slower, so fewer looks: at most ~300 per video) */
async function seekScan(clip, from, to, gap, onStep, signal) {
  const step = Math.max(gap, (to - from) / 300), times = [];
  for (let t = from + step / 2; t < to; t += step) times.push(t);
  return withVideo(clip, async v => {
    const frames = [];
    for (let i = 0; i < times.length; i++) {
      if (signal?.aborted) break;
      try { await seekTo(v, Math.min(times[i], clip.duration - 0.05)); frames.push({ t: times[i], ...grid(v) }); } catch {}
      onStep?.((i + 1) / times.length);
    }
    return frames;
  });
}

const cache = new Map();
/**
 * Looks at one video between `from` and `to` (seconds into it), about twice a second (once a second for
 * videos over 10 minutes). → per-second liveliness (see pictureScore), or null when nothing could be read.
 */
export async function scanClip(clip, { from = 0, to = clip.duration, onStep, signal } = {}) {
  const key = `${clip.name}|${clip.file.size}|${clip.file.lastModified}|${from.toFixed(0)}|${to.toFixed(0)}`;
  if (cache.has(key)) return cache.get(key);
  const gap = to - from > 600 ? 1 : 0.5;
  let frames = await keyFrameScan(clip.file, from, to, gap, onStep, signal).catch(e => { console.warn(e); return null; });
  if (!frames && !signal?.aborted) frames = await seekScan(clip, from, to, gap, onStep, signal).catch(e => { console.warn(e); return null; });
  if (signal?.aborted || !frames?.length) return null;
  const score = pictureScore(toLooks(frames), clip.duration);
  cache.set(key, score);
  return score;
}

/**
 * How lively each second of a video looks, 0 to 1. A dark second is -1 (never picked).
 * Seconds the scan didn't reach are NaN.
 */
export function pictureScore(looks, seconds) {
  const n = Math.max(1, Math.ceil(seconds)), out = new Float64Array(n).fill(NaN);
  if (!looks.length) return out;
  looks = [...looks].sort((a, b) => a.t - b.t);
  // movement compared with this video's usual (a bike video always moves a bit)
  const changes = looks.filter(l => l.change >= 0).map(l => l.change).sort((a, b) => a - b);
  const median = changes.length ? changes[Math.floor(changes.length / 2)] : 0;
  const busy = changes.length ? changes[Math.min(changes.length - 1, Math.floor(changes.length * 0.9))] : 0;
  const rank = v => (v < 0 ? 0 : Math.max(0, Math.min(1, (v - median) / Math.max(3, busy - median))));
  const value = looks.map(l => {
    if (l.luma < DARK_LUMA) return -1;
    const motion = rank(l.change);
    let event = 0; // something happens with the camera: a new scene, a turn, a zoom
    if (l.change > 12 && l.change > median * 2.5) event = 1;
    if (l.pan >= 2) event = Math.max(event, 0.7);
    if (l.zoom) event = Math.max(event, 0.8);
    // no face finder in the browser: the phone's 30% for people goes to movement and camera events
    return 0.6 * motion + 0.4 * event;
  });
  for (let s = 0; s < n; s++) {
    let best = NaN, nearest = Infinity, nearestV = NaN;
    for (let i = 0; i < looks.length; i++) {
      const d = looks[i].t - s;
      if (d >= -0.5 && d <= 1) {
        if (value[i] < 0) { best = -1; break; }
        best = Number.isNaN(best) ? value[i] : Math.max(best, value[i]);
      }
      if (Math.abs(d) < nearest) { nearest = Math.abs(d); nearestV = value[i]; }
    }
    if (Number.isNaN(best) && nearest <= 3) best = nearestV; // cameras with few key frames
    out[s] = best;
  }
  return out;
}

/** brightness (mean, spread) at each time in the video; used to check picked clips when there was no scan */
export async function brightnessAt(clip, times) {
  return withVideo(clip, async v => {
    const out = [];
    for (const t of times) {
      try { await seekTo(v, Math.max(0, Math.min(t, clip.duration - 0.05))); const { luma, spread } = grid(v); out.push([luma, spread]); }
      catch { out.push(null); }
    }
    return out;
  });
}
