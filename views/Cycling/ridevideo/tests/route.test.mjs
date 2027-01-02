// Route drawing of the Activity story (REL-012). Run: node --test views/Cycling/ridevideo/tests/route.test.mjs
// Every ride here is made up in code; never add a real activity file to this public repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRide } from '../js/telemetry.js';
import { routeShape, routeUpTo } from '../js/route.js';
globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), querySelector: () => null }; // the card's modules expect a page
const { summaryData } = await import('../js/summary.js');

const START = Date.UTC(2026, 11, 27, 6) / 1000, M = 1 / 111195; // one metre in degrees of latitude
const L = en => en;
const at = (x, y, t, more) => ({ t: START + t, lat: 10 + y * M, lon: 20 + (x * M) / Math.cos(10 * Math.PI / 180), ele: 100, ...more });
/** a winding ride: one point per second, 4.8 m/s, with square corners every 300 m */
function winding(n = 4705, step = 4.8) {
  const out = []; let x = 0, y = 0;
  for (let i = 0; i < n; i++) { out.push([x, y]); const leg = Math.floor((i * step) / 300) % 4; if (leg === 0 || leg === 2) x += step; else if (leg === 1) y += step; else y -= step * 0.6; }
  return out;
}
const ride = rows => buildRide({ name: 'Test', rows });
const flat = route => route.flat();
/** how far the drawn line is from the saved points at worst, in parts of the drawing */
function worst(points, route) {
  const la = points.map(p => p.lat), lo = points.map(p => p.lon), k = Math.cos(((Math.min(...la) + Math.max(...la)) / 2) * Math.PI / 180);
  const sx = (Math.max(...lo) - Math.min(...lo)) * k, sy = Math.max(...la) - Math.min(...la), s = Math.max(sx, sy);
  let max = 0;
  for (const p of points) {
    const x = (1 - sx / s) / 2 + ((p.lon - Math.min(...lo)) * k) / s, y = (1 - sy / s) / 2 + (Math.max(...la) - p.lat) / s;
    let d = Infinity;
    for (const piece of route) for (let i = 1; i < piece.length; i++) {
      const [a, b] = [piece[i - 1], piece[i]], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
      const f = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
      d = Math.min(d, Math.hypot(x - a[0] - f * dx, y - a[1] - f * dy));
    }
    max = Math.max(max, d);
  }
  return max;
}
const GAP = 44 * 3600 + 53 * 60;

test('a 44 h 53 m time gap does not change the route, distance, moving time or date', () => {
  const xy = winding(), clean = ride(xy.map(([x, y], i) => at(x, y, i))), gap = ride(xy.map(([x, y], i) => at(x, y, i < 2000 ? i : i + GAP)));
  const a = summaryData(clean, L), b = summaryData(gap, L);
  assert.deepEqual(b.route, a.route);
  assert.equal(b.route.length, 1);
  assert.ok(worst(gap.track, b.route) < 0.002);
  assert.equal(b.date, a.date); assert.equal(a.date, 'SUN 27 DEC 2026');
  const v = (d, k) => d.stats.find(s => s.key === k).value;
  assert.ok(Math.abs(v(a, 'dist') - v(b, 'dist')) < 0.02);
  assert.ok(Math.abs(v(a, 'time') - v(b, 'time')) <= 6);
});

test('both ends and the corners stay', () => {
  const pts = winding().map(([x, y], i) => at(x, y, i)), route = summaryData(ride(pts), L).route;
  const all = routeShape(pts);
  assert.deepEqual(route, all);
  assert.ok(flat(route).length > 50 && flat(route).length <= 600);
  assert.ok(worst([pts[0], pts.at(-1), ...pts], route) < 0.002);
});

test('a long noisy ride stays within the limit of points', () => {
  let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pts = Array.from({ length: 30000 }, (_, i) => at(5000 * Math.cos(i / 900) + 400 * Math.cos(i / 37) + 6 * rnd(), 5000 * Math.sin(i / 700) + 6 * rnd(), i));
  assert.ok(flat(routeShape(pts)).length <= 600);
});

test('a pause at one place keeps one line; a far jump in a long gap or a new segment leaves it open', () => {
  const line = (x0, t0, seg) => Array.from({ length: 200 }, (_, i) => at(x0 + i * 5, 0, t0 + i, { seg }));
  assert.equal(routeShape([...line(0, 0, 1), ...line(1010, 4000, 1)]).length, 1, 'pause');
  assert.equal(routeShape([...line(0, 0, 1), ...line(1400, 240, 1)]).length, 1, 'tunnel');
  assert.equal(routeShape([...line(0, 0, 1), ...line(3000, 4000, 1)]).length, 2, 'moved while not recording');
  assert.equal(routeShape([...line(0, 0, 1), ...line(3000, 210, 2)]).length, 2, 'two segments');
  assert.equal(routeShape([...line(0, 0, 1), ...line(1010, 210, 2)]).length, 1, 'two segments that touch');
});

test('a device that saves a point every few minutes still gets a route', () => {
  const pts = Array.from({ length: 40 }, (_, i) => at(i * 900, (i % 2) * 500, i * 400));
  assert.equal(routeShape(pts).length, 1);
  assert.ok(routeShape(pts)[0].length >= 38);
});

test('wrong times: clock jumps ahead, falls back, or starts in 1989', () => {
  const xy = winding(1000), base = xy.map(([x, y], i) => at(x, y, i)), ok = ride(base);
  const check = (rows, n = 30) => {
    const r = ride(rows), s = r.summary(), c = ok.summary();
    assert.ok(Math.abs(s.km - c.km) < n / 1000, `${s.km} km, expected ${c.km}`);
    assert.ok(Math.abs(s.moving - c.moving) <= 6);
    assert.equal(summaryData(r, L).date, 'SUN 27 DEC 2026');
    assert.ok(worst(base, summaryData(r, L).route) < 0.002);
  };
  check(base.map((p, i) => (i === 400 ? { ...p, t: p.t + 9e8 } : p)));
  check(base.map((p, i) => (i === 400 ? { ...p, t: p.t - 9e8 } : p)));
  check(base.map((p, i) => (i === 0 ? { ...p, t: 631065600 } : p)));
  check(base.map((p, i) => (i === 999 ? { ...p, t: p.t + 9e8 } : p)));
});

test('repeated times with one wrong time, and a part saved twice, still load', () => {
  const xy = winding(3000), base = xy.map(([x, y], i) => at(x, y, i)), km = ride(base).summary().km;
  const many = ride(base.map((p, i) => (i === 1501 ? { ...p, t: p.t + 20 } : i % 10 === 5 ? { ...p, t: p.t - 1 } : p)));
  assert.ok(Math.abs(many.summary().km - km) < 0.15, `${many.summary().km} ${km}`);
  const two = ride(base.map((p, i) => ({ ...p, t: START + Math.floor(i / 2) + (i === 1501 ? 20 : 0) }))); // two points a second
  assert.ok(two.summary().moving > 1400);
  assert.ok(Math.abs(ride([...base, ...base]).summary().km - km) < 0.02);
});

test('a real gap of ten days keeps both halves', () => {
  const xy = winding(3600), r = ride(xy.map(([x, y], i) => at(x, y, i < 1700 ? i : i + 240 * 3600))), c = ride(xy.map(([x, y], i) => at(x, y, i)));
  assert.ok(Math.abs(r.summary().km - c.summary().km) < 0.02);
  assert.equal(summaryData(r, L).date, 'SUN 27 DEC 2026');
});

test('segments saved in the wrong order count fully; a clock set back in the middle is refused, not halved', () => {
  const xy = winding(2000), base = xy.map(([x, y], i) => at(x, y, i)), c = ride(base);
  const swapped = ride([...base.slice(1000), ...base.slice(0, 1000)]);
  assert.ok(Math.abs(swapped.summary().km - c.summary().km) < 0.02);
  assert.deepEqual(summaryData(swapped, L).route, summaryData(c, L).route);
  assert.throws(() => ride(base.map((p, i) => (i < 1000 ? p : { ...p, t: p.t - 900 }))), /mixed up/);
});

test('laps and one-point segments do not leave holes', () => {
  const loop = Array.from({ length: 360 }, (_, i) => at(2000 * Math.cos(i / 57.3), 2000 * Math.sin(i / 57.3), i * 20, { seg: Math.floor(i / 60) }));
  assert.equal(routeShape(loop).length, 1);
  const tail = [...Array.from({ length: 300 }, (_, i) => at(i * 8, 0, i, { seg: 0 })), ...Array.from({ length: 10 }, (_, i) => at(2400, i * 200, 330 + i * 30, { seg: i + 1 }))];
  assert.equal(routeShape(tail).length, 1);
  assert.ok(worst(tail, routeShape(tail)) < 0.002);
});

test('indoor rides have no route, also when the device writes 0,0', () => {
  for (const pos of [{}, { lat: 0, lon: 0 }]) {
    const r = ride(Array.from({ length: 100 }, (_, i) => ({ t: START + i, hr: 120, ...pos })));
    assert.equal(r.has.pos, false);
    assert.deepEqual(summaryData(r, L).route, []);
  }
});

test('the line draws itself evenly and ends at the finish', () => {
  const pieces = [[[0, 0], [1, 0]], [[2, 0], [2, 3]]];
  assert.deepEqual(routeUpTo(pieces, 0.125).tip, [0.5, 0]);
  assert.deepEqual(routeUpTo(pieces, 0.5), { pieces: [[[0, 0], [1, 0]], [[2, 0], [2, 1]]], tip: [2, 1] });
  assert.deepEqual(routeUpTo(pieces, 1), { pieces, tip: [2, 3] });
});
