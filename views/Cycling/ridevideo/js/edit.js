// Auto edit (idea: Olcay): the app picks the moments, cuts them short (a random mix of
// 0.5 / 0.75 / 1 s, or on the beat of the music), and adds transitions, zoom and shake.
// Also: picking moments when there is no activity file, and swapping one clip for another.
import { findHighlights, score, clipOrder } from './highlights.js';
import { TRANSITIONS } from './fx.js';

/** small seeded random generator, so "Shuffle" gives a new edit and the same seed gives the same one */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pickW = (r, items) => { const tot = items.reduce((a, [, w]) => a + w, 0); let x = r() * tot; for (const [v, w] of items) if ((x -= w) <= 0) return v; return items[items.length - 1][0]; };

export const PACES = { snappy: [0.5, 0.75, 1], calm: [1, 1.5, 2], f05: [0.5], f075: [0.75], f1: [1], f15: [1.5], f2: [2] };
const FIXED = p => /^f\d+$/.test(p); // every clip the same length (Olcay's ask, 20 Dec 2026)

/**
 * Clip lengths adding up to at most `total` seconds.
 * With beats: lengths are whole steps of the beat grid (half beats), so every cut lands on the music.
 * → [{ dur, bar }] (bar = the cut falls on the first beat of a bar)
 */
export function cutLengths(total, pace, r, beats = null) {
  const out = [];
  if (beats?.period > 0 && !FIXED(pace)) {
    const [lo, hi] = pace === 'calm' ? [0.9, 2.2] : [0.4, 1.1], half = beats.period / 2;
    const unit = half >= 0.3 ? half : beats.period; // half beats, unless the music is very fast
    let ks = [];
    for (let k = 1; k <= 16; k++) if (k * unit >= lo - 1e-6 && k * unit <= hi + 1e-6) ks.push(k);
    if (!ks.length) ks = [Math.max(1, Math.round((lo + hi) / 2 / unit))];
    const perBeat = beats.period / unit; // units per beat (2 or 1)
    // whole beats are more common than off-beat cuts
    const items = ks.map(k => [k, k % perBeat === 0 ? 3 : 1.6]);
    let t = 0, u = 0;
    while (true) {
      const k = pickW(r, items), d = k * unit;
      if (t + d > total + 1e-6) {
        const kk = ks.filter(x => t + x * unit <= total + 1e-6);
        if (!kk.length) break;
        out.push({ dur: kk[0] * unit, bar: (u / perBeat) % 4 === 0 }); break;
      }
      out.push({ dur: d, bar: (u / perBeat) % 4 === 0 });
      t += d; u += k;
    }
  } else {
    const opts = PACES[pace] || PACES.snappy;
    let t = 0;
    while (true) {
      const d = opts[Math.floor(r() * opts.length)];
      if (t + d > total + 1e-6) { const left = total - t; if (left >= opts[0] - 1e-6) out.push({ dur: opts.filter(x => x <= left + 1e-6).pop(), bar: false }); break; }
      out.push({ dur: d, bar: false }); t += d;
    }
  }
  return out;
}

/** no activity file: moments spread over all the footage, one per equal slot, at a random point inside it */
export function spreadMoments(clips, durs, r) {
  const parts = clipOrder(clips, true).map(i => ({ i, a: 0.3, b: clips[i].duration - 0.3 })).filter(p => p.b - p.a > 0.6);
  const F = parts.reduce((s, p) => s + p.b - p.a, 0), n = durs.length;
  if (!F || !n) return [];
  const slot = F / n, out = [];
  for (let k = 0; k < n; k++) {
    const dur = durs[k];
    let pos = (k + 0.15 + 0.7 * r()) * slot;
    for (const p of parts) {
      const len = p.b - p.a;
      if (pos <= len) {
        if (len < dur) break;
        const start = Math.min(p.a + pos, p.b - dur), c = clips[p.i];
        out.push({ clip: p.i, start, dur, utc: c.startUtc == null ? null : c.startUtc + start, label: null, hot: false });
        break;
      }
      pos -= len;
    }
  }
  return out;
}

/** gives each segment its transition in, zoom and shake */
export function assignFx(seg, k, o, r, bar = false) {
  let tin;
  if (o.transition === 'none') tin = 'cut';
  else if (o.transition && o.transition !== 'mixed') tin = o.transition;
  // "mixed": few transitions, only where they fit: on a strong beat or a big moment; plain cuts everywhere else
  else if (bar && r() < 0.5) tin = pickW(r, [['flash', 2], ['zoom', 2], ['whip', 1.5]]);
  else if (seg.hot && r() < 0.35) tin = pickW(r, [['zoom', 2], ['fade', 1]]);
  else tin = 'cut';
  if (!TRANSITIONS.includes(tin)) tin = 'cut';
  const zoom = o.zoom && r() < 0.65 ? (r() < 0.55 ? 'in' : 'out') : null;
  const shake = !!o.shake && (seg.hot || bar || r() < 0.18);
  seg.fx = { tin, tlen: seg.dur <= 1.05 ? 0.16 : 0.24, zoom, shake, dir: r() < 0.5 ? 1 : -1, ph: r() * 100 };
  return seg;
}

const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** changes a segment's length, keeping its middle */
function setDur(s, dur) { const c = s.start + s.dur / 2; s.start = Math.max(0, c - dur / 2); if (s.utc != null) s.utc += s.start - (c - s.dur / 2); s.dur = dur; return s; }

/**
 * o = { ride, clips, sport, total, pace, transition, zoom, shake, keepOrder, seed, beats }
 * → segments in playing order, each with .fx
 */
export function autoEdit(o) {
  const r = rng(o.seed);
  const cuts = cutLengths(o.total, o.pace, r, o.beats);
  if (!cuts.length) return [];
  const durs = cuts.map(c => c.dur);
  let segs = o.ride ? findHighlights(o.ride, o.clips, o.total, durs[0], o.sport, { durs }) : spreadMoments(o.clips, durs, r);
  if (!o.keepOrder && segs.length > 2) { const [first, ...rest] = segs; segs = [first, ...shuffle(rest, r)]; }
  // lengths follow the playing order, so beat-synced cuts stay on the beat whatever the order
  segs.forEach((s, k) => { setDur(s, durs[k] ?? s.dur); assignFx(s, k, o, r, cuts[k]?.bar); });
  return segs;
}

/**
 * Another moment for segment i: the best-scoring one (or a random one without data) that doesn't sit on
 * top of the other segments or anything already swapped out. null if nothing is left.
 */
export function swapMoment(segs, i, { ride, clips, banned = [], seed = 1 }) {
  const old = segs[i], dur = old.dur, r = rng(seed);
  const near = (ci, start, gap) => (x => x.clip === ci && Math.abs(x.start - start) < gap);
  const others = segs.filter((x, k) => k !== i);
  const sc = ride ? score(ride).total : null;
  let best = null, bestV = -Infinity;
  // first keep some room around the other clips; if the footage is used up, any spot that doesn't overlap will do
  for (const pad of [1.5, 0.05]) {
  if (best) break;
  for (const ci of clipOrder(clips, !ride)) {
    const c = clips[ci];
    for (let t = 0.3; t + dur <= c.duration - 0.3; t += 0.5) {
      if (others.some(near(ci, t, dur + pad)) || banned.some(near(ci, t, dur * 0.5)) || near(ci, t, dur * 0.5)(old)) continue;
      let v;
      if (sc) {
        if (c.startUtc == null) continue;
        const a = Math.floor(c.startUtc + t - ride.t0), b = Math.ceil(c.startUtc + t + dur - ride.t0);
        if (a < 0 || b > ride.n) continue;
        v = 0; for (let q = a; q < b; q++) v += sc[q]; v = v / Math.max(1, b - a) + r() * 0.08;
      } else v = r();
      if (v > bestV) { bestV = v; best = { clip: ci, start: t }; }
    }
  }
  }
  if (!best) return null;
  const c = clips[best.clip];
  return { ...old, clip: best.clip, start: best.start, utc: c.startUtc == null ? null : c.startUtc + best.start, label: null, hot: false, swapped: true };
}
