// Picks the most interesting moments from the ride data. Port of highlights.py.
// A segment = { clip (index), start (s into clip), dur, utc, label }
import { detectSport, fmtPace } from './fields.js';
import { units } from './units.js';

function rank(x, mask) {
  const idx = []; for (let i = 0; i < x.length; i++) if (mask[i]) idx.push(i);
  const out = new Float64Array(x.length);
  if (idx.length < 2) return out;
  idx.sort((a, b) => x[a] - x[b]);
  idx.forEach((i, r) => (out[i] = r / (idx.length - 1)));
  return out;
}

export function score(ride) {
  const d = ride.d, n = ride.n, mov = d.moving;
  const hr = d.hr.map(v => (Number.isFinite(v) ? v : 0));
  const acc = new Float64Array(n);
  for (let i = 0; i < n; i++) acc[i] = Math.max(0, (d.speed[Math.min(n - 1, i + 1)] - d.speed[Math.max(0, i - 1)]) / 2);
  const accS = acc.map((_, i) => (acc[Math.max(0, i - 1)] + acc[i] + acc[Math.min(n - 1, i + 1)]) / 3);
  const p = {
    speed: rank(d.speed, mov), hr: ride.has.hr ? rank(hr, mov) : new Float64Array(n),
    grade: rank(d.grade.map(Math.abs), mov), accel: rank(accS, mov),
  };
  p.total = p.speed.map((s, i) => (mov[i] ? 0.4 * s + 0.25 * p.hr[i] + 0.2 * p.grade[i] + 0.15 * p.accel[i] : 0));
  return p;
}

const mean = (a, i, j) => { let s = 0; for (let k = i; k < j; k++) s += a[k]; return s / Math.max(1, j - i); };

function label(ride, a, b, p, cmax, sp) {
  // the top-speed and max-HR clips are picked (and named) separately, so no "Top"/"Max" claims here
  const d = ride.d;
  const gm = mean(d.grade, a, b);
  if (gm > 3.5) return `Climbing ${Math.max(...d.grade.slice(a, b)).toFixed(0)}%`;
  if (gm < -3.5) return `Descent ${Math.min(...d.grade.slice(a, b)).toFixed(0)}%`;
  const c = { speed: mean(p.speed, a, b), hr: mean(p.hr, a, b), accel: mean(p.accel, a, b) };
  const best = Object.keys(c).reduce((x, y) => (c[y] > c[x] ? y : x));
  if (best === 'hr' && ride.has.hr) return `Heart rate ${mean(d.hr, a, b).toFixed(0)} bpm`;
  if (best === 'accel' && d.speed[b - 1] - d.speed[a] > 3) return 'Sprint';
  return `${sp.pace ? 'Steady' : 'Cruising'} ${sp(mean(d.speed, a, b))}`;
}

/**
 * durs (optional): a length for each clip, in time order (auto edit); otherwise every clip is clipLen long.
 * picture (optional): Map clip index → per-second liveliness of that video (picture.js); mixed half and half
 * with the ride score, and dark seconds are never picked (Android app 0.9.20).
 * Every video gets a fair share of the reel (by its usable length, softened with a square root), and its
 * clips are spread over the whole video; inside that, the best moments win (Android app 0.9.19, Olcay).
 */
export function findHighlights(ride, clips, total = 60, clipLen = 6, sport = null, { durs = null, picture = null, rideWeight = 0.5 } = {}) {
  sport = sport || detectSport(ride.type);
  const sp = ['running', 'walking'].includes(sport) ? Object.assign(x => `${fmtPace(units.speed(x))} /${units.distUnit}`, { pace: true }) : x => `${units.speed(x).toFixed(0)} ${units.speedUnit}`;
  // clips can be shorter than a second: scoring works on whole-second windows (L), the cut itself is clipLen long
  clipLen = Math.max(0.25, +clipLen || 1);
  if (durs?.length) clipLen = Math.max(...durs);
  const p = score(ride), s = p.total, n = ride.n, L = Math.max(1, Math.ceil(clipLen));
  const cover = new Int32Array(n).fill(-1);
  clips.forEach((c, ci) => {
    if (c.startUtc == null) return;
    const a = Math.max(0, Math.ceil(c.startUtc - ride.t0) + 1), b = Math.min(n, Math.floor(c.startUtc + c.duration - ride.t0) - 1);
    for (let i = a; i < b; i++) cover[i] = ci;
  });
  let covered = 0; for (let i = 0; i < n; i++) if (cover[i] >= 0) covered++;
  if (covered < L) throw new Error('The videos do not overlap the ride data. Check the sync.');

  // score of each second: ride data, mixed with the picture when the videos were looked at (-1 = dark)
  const sec = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    sec[i] = s[i];
    const ci = cover[i], pic = ci >= 0 ? picture?.get(ci) : null;
    if (!pic) continue;
    const k = Math.floor(ride.t0 + i - clips[ci].startUtc), v = k >= 0 && k < pic.length ? pic[k] : NaN;
    if (v < 0) sec[i] = -1;
    else if (!Number.isNaN(v)) sec[i] = rideWeight * s[i] + (1 - rideWeight) * v;
  }
  const valid = new Uint8Array(n), win = new Float64Array(n).fill(-1);
  for (let i = 0; i + L <= n; i++) {
    if (cover[i] < 0 || cover[i] !== cover[i + L - 1]) continue;
    let acc = 0, dark = false;
    for (let k = i; k < i + L; k++) { if (sec[k] < 0) { dark = true; break; } acc += sec[k]; }
    if (!dark) { valid[i] = 1; win[i] = acc; }
  }
  const cmax = { speed: 0, hr: 0 };
  for (let i = 0; i < n; i++) if (cover[i] >= 0) { cmax.speed = Math.max(cmax.speed, ride.d.speed[i]); if (Number.isFinite(ride.d.hr[i])) cmax.hr = Math.max(cmax.hr, ride.d.hr[i]); }

  // never go over the chosen length: as many whole clips as fit
  const nClips = durs?.length || Math.max(1, Math.floor(total / clipLen + 1e-6)), sep = Math.max(covered >= nClips * L * 3 ? L : 0, Math.floor(covered / (nClips * 2.5))); // short footage: let clips sit closer

  // each video's fair share of the clips, and how far apart its own clips should sit
  const span = new Map();
  for (let i = 0; i < n; i++) if (valid[i]) span.set(cover[i], (span.get(cover[i]) || 0) + 1);
  const weight = new Map([...span].map(([c, v]) => [c, Math.sqrt(Math.max(1, v))]));
  const wsum = [...weight.values()].reduce((a, b) => a + b, 0) || 1;
  const share = new Map([...weight].map(([c, w]) => [c, (nClips * w) / wsum]));
  const spacing = new Map([...span].map(([c, v]) => [c, Math.max(sep, Math.floor((0.4 * v) / Math.max(1, share.get(c))))]));
  const used = new Map([...span.keys()].map(c => [c, 0]));
  const byClip = new Map([...span.keys()].map(c => [c, []]));
  for (let i = 0; i < n; i++) if (valid[i]) byClip.get(cover[i]).push(i);
  const best = new Map();
  for (const [c, list] of byClip) { list.sort((a, b) => win[b] - win[a]); best.set(c, win[list[0]]); }

  const picks = [];
  const clash = (i, gap) => picks.some(([j]) => Math.abs(i - j) < L + gap);
  const take = (i, lab, hot = false) => { picks.push([i, lab, hot]); used.set(cover[i], used.get(cover[i]) + 1); };
  const roomIn = c => used.get(c) < share.get(c) - 0.25 || used.get(c) === 0;
  const peak = key => {
    let pi = -1, pv = -Infinity;
    for (let i = 0; i < n; i++) if (cover[i] >= 0 && Number.isFinite(ride.d[key][i]) && ride.d[key][i] > pv) { pv = ride.d[key][i]; pi = i; }
    let bv = -1, bi = null;
    for (let i = Math.max(0, pi - L + 1); i <= pi; i++) if (valid[i] && !clash(i, sep) && win[i] > bv) { bv = win[i]; bi = i; }
    return bi;
  };

  // the named moments first (roll-out, top speed, max heart rate), as long as their video has room
  for (let i = 0; i < n; i++) if (cover[i] >= 0 && ride.d.moving[i] && valid[i]) { take(i, 'Rolling out'); break; }
  const must = cmax.speed >= 4 ? [['speed', () => `${sp.pace ? 'Fastest pace' : 'Top speed'} ${sp(cmax.speed)}`]] : [];
  if (ride.has.hr) must.push(['hr', () => `Max heart rate ${cmax.hr.toFixed(0)} bpm`]);
  for (const [k, lab] of must) if (picks.length < nClips) { const i = peak(k); if (i != null && roomIn(cover[i])) take(i, lab(), true); }

  // then rounds, each filling the video furthest behind its share first:
  // 1) good moments, well spaced; 2) good moments, closer; 3) any moment, still within each video's share;
  // 4) videos with too few moments leave clips over: the others share them; 5) anything left
  const rounds = [[true, 0.55, true], [false, 0.55, true], [false, 0, true], [false, 0, false], [false, -1, false]];
  for (const [spaced, floorPart, capped] of rounds) {
    const next = new Map([...byClip.keys()].map(c => [c, 0])), open = new Set(byClip.keys());
    while (picks.length < nClips && open.size) {
      const c = [...open].reduce((a, b) => (share.get(a) - used.get(a) >= share.get(b) - used.get(b) ? a : b));
      if (capped && used.get(c) >= share.get(c) - 0.25) break; // every open video has its share
      const floor = floorPart < 0 ? -Infinity : Math.max(1e-6, floorPart * best.get(c)), list = byClip.get(c);
      let got = null;
      for (let k = next.get(c); k < list.length; k++) {
        const i = list[k];
        if (win[i] < floor) break; // best first, so the rest are lower
        if (clash(i, spaced ? spacing.get(c) : sep)) continue;
        next.set(c, k + 1); got = i; break;
      }
      if (got == null) { open.delete(c); continue; }
      const lab = label(ride, got, got + L, p, cmax, sp);
      take(got, lab, /^(Sprint|Descent)/.test(lab));
    }
  }
  return picks.sort((a, b) => a[0] - b[0]).map(([i, lab, hot], k) => {
    const ci = cover[i], utc = ride.t0 + i, dur = durs?.[k] ?? clipLen;
    const off = (L - dur) / 2; // centre the cut in its window
    return { clip: ci, start: utc - clips[ci].startUtc + off, dur, utc: utc + off, label: lab, hot };
  });
}

/** clip indexes in recording order; clips with no known start come last, as added (only kept when there is no activity file) */
export function clipOrder(clips, all = false) {
  const known = clips.map((c, i) => i).filter(i => clips[i].startUtc != null).sort((a, b) => clips[a].startUtc - clips[b].startUtc);
  return all ? [...known, ...clips.map((c, i) => i).filter(i => clips[i].startUtc == null)] : known;
}

/** whole clips in time order, trimmed on the joined timeline (all = also clips with no known start: video-only mode) */
export function fullSegments(clips, trimStart = 0, trimEnd = null, all = false) {
  const order = clipOrder(clips, all);
  const end = trimEnd ?? order.reduce((a, i) => a + clips[i].duration, 0);
  const segs = []; let pos = 0;
  for (const i of order) {
    const c = clips[i], a = Math.max(trimStart - pos, 0), b = Math.min(end - pos, c.duration);
    if (b - a > 0.5) segs.push({ clip: i, start: a, dur: b - a, utc: c.startUtc == null ? null : c.startUtc + a, label: null });
    pos += c.duration;
  }
  return segs;
}
