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

const seconds = segs => segs.reduce((t, x) => t + x.dur, 0);

/**
 * Lengthens (or trims) the moments until they add up to len, inside their video, the activity and the space between
 * neighbours, and never into a dark second. lastOnly keeps cuts on the beat: the last moment grows, an earlier one only if it can't.
 */
export function fitLength(segs, len, { ride, clips, picture, lastOnly = false, stretch = 1.5 }) {
  const over = seconds(segs) - len;
  if (over > 1e-6) { const k = len / seconds(segs); segs.forEach(s => { s.dur *= k; }); return segs; }
  const most = segs.map(s => Math.max(s.dur * stretch, s.dur + 0.5));
  const grow = (s, i, want) => {
    const c = clips[s.clip], inRide = ride && !c.noStats && c.startUtc != null, end = s.start + s.dur, mates = segs.filter(x => x !== s && x.clip === s.clip);
    let hi = c.duration - 0.05, lo = 0.05;
    if (inRide) { hi = Math.min(hi, ride.t0 + ride.n - 1 - c.startUtc); lo = Math.max(lo, ride.t0 - c.startUtc); }
    for (const x of mates) { if (x.start >= s.start) hi = Math.min(hi, x.start); else lo = Math.max(lo, x.start + x.dur); }
    const pic = picture?.get(s.clip);
    if (pic) {
      for (let q = Math.floor(end); q < hi; q++) if (pic[q] < 0) { hi = Math.max(end, q); break; }
      for (let q = Math.ceil(s.start) - 1; q >= lo; q--) if (pic[q] < 0) { lo = Math.min(s.start, q + 1); break; }
    }
    want = Math.min(want, most[i] - s.dur);
    const right = Math.max(0, Math.min(want, hi - end)), left = Math.max(0, Math.min(want - right, s.start - lo));
    s.start -= left; if (s.utc != null) s.utc -= left;
    s.dur += right + left;
    return right + left;
  };
  let need = -over;
  if (lastOnly) { for (let i = segs.length - 1; i >= 0 && need > 1e-3; i--) need -= grow(segs[i], i, need); return segs; }
  for (let round = 0; round < 12 && need > 1e-3; round++) {
    let got = 0; const part = need / segs.length;
    segs.forEach((s, i) => { got += grow(s, i, part); });
    if (got < 1e-4) break;
    need -= got;
  }
  return segs;
}

/** in short footage moments can run past the end of their video or show the same part twice: cut that off, so the length is real */
function tidy(segs, clips) {
  const short = (s, to) => { s.dur = Math.min(s.dur, to - s.start); };
  for (const s of segs) short(s, clips[s.clip].duration - 0.05);
  const inTime = [...segs].sort((a, b) => a.clip - b.clip || a.start - b.start);
  inTime.forEach((s, i) => { const x = inTime[i + 1]; if (x?.clip === s.clip) short(s, x.start); });
  return segs.filter(s => s.dur >= 0.25);
}

/** pickMoments, with the moments adding up to len exactly whenever the videos allow it */
export function pickReel(o) {
  const n = Math.max(1, Math.round(o.len / o.clipLen)), beats = !!o.auto?.beats;
  const plan = o.auto ? [[1, 1.5]] : [];
  // as many equal moments as come closest to the chosen moment length; when the videos are short, a few more and shorter ones
  if (!o.auto) for (let k = n; k <= n + 4; k++) plan.push([1, 1.25, o.len / k]);
  // still short: moments picked for a longer reel sit closer together, and are then trimmed to this length
  if (!beats) for (const more of [1.15, 1.3, 1.5]) plan.push([more, 1.5, o.auto ? o.clipLen : Math.min(o.clipLen, o.len)]);
  let best = null, why = null;
  for (const [more, stretch, clipLen] of plan) {
    try {
      const segs = fitLength(tidy(pickMoments({ ...o, len: o.len * more, clipLen: clipLen ?? o.clipLen }), o.clips), o.len, { ...o, lastOnly: beats, stretch });
      if (!best || seconds(segs) > seconds(best) + 0.05) best = segs;
      if (seconds(best) >= o.len - 0.05) break;
    } catch (e) { why = why || e; }
  }
  if (!best && why) throw why;
  return best || [];
}

/**
 * Videos that could be in the reel but got no moment, and a shorter moment length that lets more of them in.
 * usable(clip, number) = its timing fits and it is not all dark; lengths = the choices on the page; pick(clipLen) gives the moments for another length.
 * Returns { left, clipLen, more }: left = videos without a moment, clipLen = null when no shorter length helps.
 */
export function leftOut({ clips, segs, usable, clipLen, lengths, pick }) {
  const without = list => { const used = new Set(list.map(s => s.clip)); return clips.filter((c, i) => usable(c, i) && !used.has(i)).length; };
  const left = without(segs);
  let best = { left, clipLen: null, more: 0 };
  if (!left) return best;
  // longest first: the smallest change that brings every video in, else the one that brings in most (never under 2 s)
  for (const len of lengths.filter(x => x < clipLen && x >= 2).sort((a, b) => b - a)) {
    let more = 0;
    try { more = left - without(pick(len)); } catch { /* this length does not fit */ }
    if (more > best.more) best = { left, clipLen: len, more };
    if (best.more === left) break;
  }
  return best;
}

/** the line under "Length of each moment", with its one-press switch; o = what leftOut gave, or null for no line */
export function showLeftOut(el, o, L, use) {
  el.hidden = !o?.left;
  if (el.hidden) return;
  const { left, clipLen, more } = o;
  el.textContent = L(`${left} ${left === 1 ? 'clip' : 'clips'} didn’t fit in this reel. `, `${left} klip bu reele sığmadı. `);
  if (!clipLen) return;
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'link' });
  b.textContent = more === left ? L(`Use ${clipLen} s moments to include ${left === 1 ? 'it' : 'them'}`, `${left === 1 ? 'Eklemek' : 'Hepsini eklemek'} için ${clipLen} sn’lik anlar kullan`)
    : L(`Use ${clipLen} s moments to include ${more} more`, `${more} klip daha eklemek için ${clipLen} sn’lik anlar kullan`);
  b.onclick = () => use(clipLen);
  el.append(b);
}
