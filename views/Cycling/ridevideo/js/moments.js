// Picks the moments when some clips are kept "without stats" (they lie outside the activity, but the rider wants them).
// Those clips get a fair share of the reel on their picture alone; the others are picked with the ride data as always.
import { findHighlights, clipOrder } from './highlights.js';
import { autoEdit, spreadMoments, rng } from './edit.js';

const share = (clips, plain) => { const w = c => Math.sqrt(Math.max(1, c.duration)), all = clips.reduce((a, c) => a + w(c), 0); return clips.reduce((a, c) => a + (plain(c) ? w(c) : 0), 0) / all; };

/** o = { ride, clips, len, clipLen, sport, seed, picture, auto: null | autoEdit's own settings } → segments in playing order */
export function pickMoments(o) {
  const { ride, clips, len, clipLen, sport, seed, picture, auto } = o;
  const n = Math.max(1, Math.floor(len / clipLen + 1e-6));
  const withRide = (cs, total) => (auto ? autoEdit({ ...auto, ride, clips: cs, sport, total, seed, picture }) : findHighlights(ride, cs, total, clipLen, sport, { picture }));
  const plainOnly = (cs, total, s) => (auto ? autoEdit({ ...auto, ride: null, clips: cs, sport, total, seed: s, picture })
    : spreadMoments(cs, Array(Math.max(1, Math.round(total / clipLen))).fill(clipLen), rng(s), picture));
  if (!ride) return auto ? plainOnly(clips, len, seed) : spreadMoments(clips, Array(n).fill(clipLen), rng(seed), picture);
  if (!clips.some(c => c.noStats)) return withRide(clips, len);
  const isPlain = c => !!c.noStats, plain = clips.map(c => (c.noStats ? c : { ...c, duration: 0 })), rest = clips.map(c => (c.noStats ? { ...c, startUtc: null } : c));
  if (clips.every(isPlain)) return plainOnly(clips, len, seed);
  const part = auto ? len * share(clips, isPlain) : clipLen * Math.min(n - 1, Math.max(1, Math.round(n * share(clips, isPlain))));
  if (part <= 0) return withRide(rest, len); // room for one moment only
  const segs = [...withRide(rest, len - part), ...plainOnly(plain, part, seed + 1)];
  if (auto && !auto.keepOrder) return segs;
  const order = clipOrder(clips, true);
  return segs.sort((a, b) => order.indexOf(a.clip) - order.indexOf(b.clip) || a.start - b.start);
}
