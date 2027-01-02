// The drawn route of the Activity story and of the map on videos, from the GPS points the device really saved. Never from the one-per-second
// samples: after a long or wrong time gap those are mostly made-up positions, and picking every n-th of them turned
// the route into a few straight lines (REL-012, REL-022).
import { hav } from './telemetry.js';

const GAP = 300;     // seconds without a point before a far jump counts as "not recorded" (shorter: a tunnel, smart recording)
const FAR = 100;     // metres; closer than this the line just goes on
const VISIBLE = 0.02; // and the jump must show: 2% of the drawn route
const DETAIL = 0.001; // how far the drawn line may be from the real one (about 1 pixel in a 1080 video)
const MOST = 600;    // points to draw, about

/** distance from p to the line piece a-b */
function off(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const f = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - f * dx, p[1] - a[1] - f * dy);
}

/** fewer points, same shape (Douglas-Peucker): keeps both ends and every turn bigger than tol */
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length), todo = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop();
    let far = tol, at = -1;
    for (let i = a + 1; i < b; i++) { const d = off(pts[i], pts[a], pts[b]); if (d > far) { far = d; at = i; } }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** leaves out points that hardly moved (standing still), so a long recording stays quick to simplify */
function thin(pts, tol) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const q = out[out.length - 1]; if (Math.hypot(pts[i][0] - q[0], pts[i][1] - q[1]) > tol) out.push(pts[i]); }
  if (pts.length > 1) out.push(pts[pts.length - 1]);
  return out;
}

/**
 * track = the saved points [{ t, lat, lon, seg, at }] in file order → { pieces, w, h, xy }: the route as pieces of
 * [x, y, at] points, 0..1 (north up, true shape, centred), the part of the square it fills, and xy(lat, lon) for any
 * place on it. at = the ride's second of that point. Normally one piece. A new piece starts where the recording was really
 * interrupted: no line is drawn over ground that was not recorded.
 */
export function routeShape(track) {
  if (track.length < 2) return { pieces: [], w: 0, h: 0, xy: () => [0.5, 0.5] };
  const gaps = track.slice(1).map((p, i) => Math.abs(p.t - track[i].t)).sort((a, b) => a - b);
  const long = Math.max(GAP, 3 * gaps[gaps.length >> 1]);
  // a new segment alone is no interruption: many devices start one at every lap. It is one when the jump took clearly
  // longer than usual, or was faster than anyone rides (30 m/s, as in telemetry.js). One-point segments say nothing.
  const usual = 3 * gaps[gaps.length >> 1], size = new Map();
  for (const p of track) size.set(p.seg, (size.get(p.seg) || 0) + 1);
  const cut = (a, b) => {
    const dt = Math.abs(b.t - a.t), far = hav(a.lat, a.lon, b.lat, b.lon);
    return far > FAR && (dt > long || (a.seg !== b.seg && (far > 30 * dt || (dt > usual && size.get(a.seg) > 1 && size.get(b.seg) > 1))));
  };
  let parts = [[track[0]]];
  for (let i = 1; i < track.length; i++) {
    if (cut(track[i - 1], track[i])) parts.push([track[i]]); else parts[parts.length - 1].push(track[i]);
  }
  // a single point far from everything else is no route, and would only make the real one smaller
  if (parts.some(p => p.length > 1)) parts = parts.filter(p => p.length > 1); else parts = [track];

  let la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
  for (const p of parts) for (const { lat, lon } of p) { la0 = Math.min(la0, lat); la1 = Math.max(la1, lat); lo0 = Math.min(lo0, lon); lo1 = Math.max(lo1, lon); }
  const k = Math.cos(((la0 + la1) / 2) * Math.PI / 180);
  const sx = (lo1 - lo0) * k, sy = la1 - la0, sc = 1 / Math.max(sx, sy, 1e-9);
  const ox = (1 - sx * sc) / 2, oy = (1 - sy * sc) / 2;

  const xy = (lat, lon) => [ox + (lon - lo0) * k * sc, oy + (la1 - lat) * sc];

  const out = [];
  for (const p of parts) {
    const pts = p.map(q => [...xy(q.lat, q.lon), q.at ?? q.t]), prev = out[out.length - 1], end = prev?.[prev.length - 1];
    if (end && Math.hypot(pts[0][0] - end[0], pts[0][1] - end[1]) <= VISIBLE) prev.push(...pts); else out.push(pts);
  }
  for (let tol = DETAIL; ; tol *= 1.5) {
    const slim = out.map(p => simplify(thin(p, tol / 2), tol));
    if (tol > 0.02 || slim.reduce((n, p) => n + p.length, 0) <= MOST) return { pieces: slim, w: sx * sc, h: sy * sc, xy };
  }
}

/** the ride's route, worked out once */
export const shapeOf = ride => (ride.shape ??= routeShape(ride.track));

/** places the route in a box, as large as fits: (point of the route) → [x, y] in the box */
export function fitRoute({ w, h }, bx, by, bw, bh) {
  const s = Math.min(bw / Math.max(w, 1e-9), bh / Math.max(h, 1e-9));
  return ([x, y]) => [bx + bw / 2 + (x - 0.5) * s, by + bh / 2 + (y - 0.5) * s];
}

/**
 * Where the rider is at UTC second t, standing at lat, lon → { pieces: the route so far, tip: the rider }, 0..1.
 * In a gap over ground that was not recorded, the rider waits at the last saved point.
 */
export function routeAt({ pieces, xy }, t, lat, lon) {
  const done = [];
  let tip = pieces[0][0];
  for (const p of pieces) {
    if (p[0][2] > t) break;
    const n = p.findIndex(q => q[2] > t);
    done.push(n < 0 ? p : [...p.slice(0, n), (tip = xy(lat, lon))]);
    if (n >= 0) break;
    tip = p[p.length - 1];
  }
  return { pieces: done, tip };
}

/** adds the pieces to the canvas path */
export function tracePath(g, pieces) {
  for (const p of pieces) p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
}

/** the first part of the route, f = 0..1 of its drawn length → { pieces, tip } */
export function routeUpTo(pieces, f) {
  const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  let left = 0;
  for (const p of pieces) for (let i = 1; i < p.length; i++) left += len(p[i - 1], p[i]);
  left *= f;
  const done = [];
  let tip = pieces[0][0];
  for (const p of pieces) {
    const cur = [tip = p[0]];
    done.push(cur);
    for (let i = 1; i < p.length; i++) {
      const l = len(p[i - 1], p[i]);
      if (f < 1 && l >= left) {
        const q = l ? left / l : 0;
        cur.push(tip = [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * q, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * q]);
        return { pieces: done, tip };
      }
      left -= l; cur.push(tip = p[i]);
    }
  }
  return { pieces: done, tip };
}
