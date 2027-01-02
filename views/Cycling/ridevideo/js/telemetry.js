// Activity file (GPX, TCX or FIT from any watch or app) → one sample per second:
// lat, lon, ele, hr, cad, power, temp, dist, speed, grade, moving.
// Port of the desktop app's telemetry.py.

const R = 6371000;
const rad = d => (d * Math.PI) / 180;
export function hav(la1, lo1, la2, lo2) {
  const p1 = rad(la1), p2 = rad(la2), dp = p2 - p1, dl = rad(lo2 - lo1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
const rolling = (arr, w) => {
  const h = Math.floor(w / 2), out = new Float64Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    let s = 0, n = 0;
    for (let k = Math.max(0, i - h); k <= Math.min(arr.length - 1, i + (w - 1 - h)); k++) { s += arr[k]; n++; }
    out[i] = s / n;
  }
  return out;
};
/** the last recorded value at or before each second (no blending): for cadence and power, where a 0 (coasting)
 *  next to a pedalling value must not turn into a made-up value in between, e.g. 0 and 65 rpm giving 24 rpm */
function hold(grid, xs, ys) {
  const out = new Float64Array(grid.length);
  let j = 0;
  for (let i = 0; i < grid.length; i++) {
    while (j < xs.length - 1 && xs[j + 1] <= grid[i]) j++;
    out[i] = ys[j];
  }
  return out;
}

function interp(grid, xs, ys) {
  const out = new Float64Array(grid.length);
  let j = 0;
  for (let i = 0; i < grid.length; i++) {
    const x = grid[i];
    while (j < xs.length - 2 && xs[j + 1] < x) j++;
    if (x <= xs[0]) out[i] = ys[0];
    else if (x >= xs[xs.length - 1]) out[i] = ys[ys.length - 1];
    else { const f = (x - xs[j]) / (xs[j + 1] - xs[j] || 1); out[i] = ys[j] + (ys[j + 1] - ys[j]) * f; }
  }
  return out;
}

export function parseGPX(text) {
  const doc = new DOMParser().parseFromString(text.trimStart(), 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('This GPX file could not be read.');
  const byTag = (el, name) => [...el.getElementsByTagName('*')].find(e => e.localName === name);
  const trk = [...doc.getElementsByTagName('*')].find(e => e.localName === 'trk');
  const name = (trk && byTag(trk, 'name')?.textContent.trim()) || 'Activity';
  const type = (trk && byTag(trk, 'type')?.textContent.trim()) || '';
  const rows = [];
  let seg = 0, parent = null; // seg = which <trkseg> the point is in
  for (const p of doc.getElementsByTagName('*')) {
    if (p.localName !== 'trkpt') continue;
    if (p.parentNode !== parent) { parent = p.parentNode; seg++; }
    const tEl = byTag(p, 'time');
    if (!tEl) continue;
    const r = { t: Date.parse(tEl.textContent.trim()) / 1000, lat: +p.getAttribute('lat'), lon: +p.getAttribute('lon'), seg };
    const ele = byTag(p, 'ele'); if (ele) r.ele = +ele.textContent;
    for (const e of p.getElementsByTagName('*')) {
      const v = parseFloat(e.textContent); if (!Number.isFinite(v)) continue;
      const k = e.localName.toLowerCase();
      if (k === 'hr') r.hr = v; else if (k === 'cad' || k === 'cadence') r.cad = v;
      else if (k === 'power' || k === 'watts') r.power = v; else if (k === 'atemp') r.temp = v;
    }
    if (Number.isFinite(r.t)) rows.push(r);
  }
  return { name, type, rows };
}

/** a position on earth; 0,0 is what some devices write while they have no GPS */
const okPos = r => Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180 && !(r.lat === 0 && r.lon === 0);

const STRAY = 0.05; // wrong times may cost at most this part of the points; more, and the numbers would be wrong without a word

/** the points in order of time. Normally only repeated times fall out */
function risingTimes(rows) {
  const up = rows.filter((r, i, a) => i === 0 || r.t > a[i - 1].t);
  if (up.every((r, i) => i === 0 || r.t > up[i - 1].t)) return up;
  // parts saved in the wrong order: put them in order
  const runs = [];
  up.forEach((r, i) => { if (i && r.t > up[i - 1].t) runs[runs.length - 1].push(r); else runs.push([r]); });
  runs.sort((a, b) => a[0].t - b[0].t);
  if (runs.every((r, i) => i === 0 || r[0].t > runs[i - 1][runs[i - 1].length - 1].t)) return runs.flat();
  // the clock jumped and came back: the longest row of rising times stays, so one wrong time cannot spoil the points after it
  const ends = [], before = new Int32Array(rows.length); // ends[k] = last point of the best row of k + 1 points
  rows.forEach((r, i) => {
    let a = 0, b = ends.length;
    while (a < b) { const m = (a + b) >> 1; if (rows[ends[m]].t < r.t) a = m + 1; else b = m; }
    before[i] = a ? ends[a - 1] : -1; ends[a] = i;
  });
  const real = new Set(up.map(r => `${r.t},${r.lat},${r.lon}`)).size; // without repeated times and parts saved twice
  if (ends.length < real * (1 - STRAY)) throw new Error('The times in this activity file are mixed up.');
  const out = [];
  for (let i = ends[ends.length - 1]; i >= 0; i = before[i]) out.push(rows[i]);
  return out.reverse();
}

/** leaves out a few points more than a month from all the others (e.g. a first point in 1989, before the clock was set) */
function oneActivity(rows) {
  let best = [0, 0], from = 0;
  for (let i = 1; i <= rows.length; i++) {
    if (i < rows.length && rows[i].t - rows[i - 1].t <= 30 * 86400) continue;
    if (i - from > best[1] - best[0]) best = [from, i];
    from = i;
  }
  const out = best[1] - best[0] >= rows.length * (1 - STRAY) ? rows.slice(...best) : rows;
  if (out.length && out[out.length - 1].t - out[0].t > 90 * 86400) throw new Error('The times in this activity file are mixed up.'); // one sample per second would not fit in memory
  return out;
}

export function buildRide({ name, type = '', rows }) {
  const hasPos = rows.some(okPos); // no: an indoor ride
  if (hasPos) rows = rows.filter(okPos);
  let track = hasPos ? rows : []; // the saved points as they are, for drawing the route (route.js)
  const place = new Map(rows.map((r, i) => [r, i])), inTime = risingTimes(rows);
  if (inTime.some((r, i) => i && place.get(r) < place.get(inTime[i - 1]))) track = [...track].sort((a, b) => a.t - b.t); // parts were in the wrong order: start where the ride started
  rows = oneActivity(inTime);
  // at = the second of the ride each point belongs to; a point with a wrong time gets the one before it
  const good = new Set(rows);
  let at = rows[0]?.t;
  track = track.map(r => ({ t: r.t, lat: r.lat, lon: r.lon, seg: r.seg, at: good.has(r) ? (at = r.t) : at }));
  if (rows.length < 10) throw new Error('The ride file has too few timed points.');
  const has = {};
  for (const k of ['hr', 'cad', 'power', 'ele', 'temp']) has[k] = rows.some(r => Number.isFinite(r[k]));
  const t0 = Math.floor(rows[0].t), t1 = Math.ceil(rows[rows.length - 1].t), n = t1 - t0 + 1;
  const grid = Float64Array.from({ length: n }, (_, i) => t0 + i);
  const col = (k, step = false) => {
    const pts = rows.filter(r => Number.isFinite(r[k]));
    return pts.length ? (step ? hold : interp)(grid, pts.map(r => r.t), pts.map(r => r[k])) : new Float64Array(n).fill(NaN);
  };
  const d = { t: grid, lat: col('lat'), lon: col('lon'), ele: has.ele ? col('ele') : new Float64Array(n), hr: col('hr'), cad: col('cad', true), power: col('power', true), temp: col('temp') };

  // long gaps = paused. Some devices only save a point every 10 to 60 s to spare the battery: there, a pause is a
  // gap much longer than the usual one (same rule as the phone app)
  const gaps = rows.slice(1).map((r, i) => r.t - rows[i].t).sort((a, b) => a - b);
  const pauseAfter = Math.min(120, Math.max(10, 3 * gaps[gaps.length >> 1]));
  const paused = new Uint8Array(n);
  for (let i = 0; i < rows.length - 1; i++) {
    const gap = rows[i + 1].t - rows[i].t;
    if (gap > pauseAfter) { const a = Math.floor(rows[i].t - t0) + 1; for (let k = a; k < a + gap - 1 && k < n; k++) paused[k] = 1; }
  }
  d.paused = paused; // seconds the device saved nothing: their values are filled in, so averages leave them out
  // without GPS (indoor ride): the device's own speed, or else its distance
  const devSpeed = !hasPos && rows.some(r => r.speed > 0) ? col('speed') : null, devDist = hasPos || devSpeed ? null : col('dist');
  const step = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    let s = hasPos ? hav(d.lat[i - 1], d.lon[i - 1], d.lat[i], d.lon[i]) : devSpeed ? devSpeed[i] : devDist[i] - devDist[i - 1];
    if (paused[i] || s < 0 || s > 30 || !Number.isFinite(s)) s = 0;
    step[i] = s;
  }
  d.dist = new Float64Array(n);
  for (let i = 1; i < n; i++) d.dist[i] = d.dist[i - 1] + step[i];
  d.speed = rolling(step.map(s => s * 3.6), 5);
  for (let i = 0; i < n; i++) if (paused[i]) d.speed[i] = 0;
  d.ele = rolling(d.ele, 15);
  const w = 5, g = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const f = Math.min(n - 1, i + w), b = Math.max(0, i - w), dd = d.dist[f] - d.dist[b];
    g[i] = dd > 15 ? ((d.ele[f] - d.ele[b]) / dd) * 100 : 0;
  }
  d.grade = rolling(g, 5).map(v => Math.max(-30, Math.min(30, v)));
  d.moving = Uint8Array.from(d.speed, s => (s > 3 ? 1 : 0));
  has.pos = hasPos;
  return new Ride(name, d, has, n, type, track);
}

export class Ride {
  constructor(name, d, has, n, type = '', track = []) { Object.assign(this, { name, d, has, n, type, track }); this.t0 = d.t[0]; this.t1 = d.t[n - 1]; }

  /**
   * Power for a bike ride recorded without a power meter, from speed, slope and rider + bike weight
   * (rolling resistance, climbing, air drag, speeding up; same formula as the phone app 0.8.8).
   * totalKg = null takes the estimate away again. Real power is never touched.
   */
  estimatePower(totalKg) {
    if (this.has.power && !this.powerEstimated) return;
    const { speed, grade, moving } = this.d, n = this.n;
    this.powerEstimated = this.has.power = totalKg != null;
    if (totalKg == null) { this.d.power = new Float64Array(n).fill(NaN); return; }
    const m = Math.min(250, Math.max(30, totalKg)), raw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const v = speed[i] / 3.6;
      if (!moving[i] || !Number.isFinite(v)) continue;
      const b = Math.max(i - 1, 0), f = Math.min(i + 1, n - 1);
      const a = f > b ? Math.min(1, Math.max(-1, (speed[f] - speed[b]) / 3.6 / (f - b))) : 0;
      const th = Math.atan((Number.isFinite(grade[i]) ? grade[i] : 0) / 100);
      const force = m * 9.81 * (0.005 * Math.cos(th) + Math.sin(th)) + 0.5 * 1.2 * 0.32 * v * v + m * a;
      raw[i] = Math.min(2000, Math.max(0, (force * v) / 0.97));
    }
    this.d.power = rolling(raw, 5).map((p, i) => (moving[i] ? Math.round(p) : 0));
  }

  /** values at UTC seconds t (clamped, linear) */
  at(t) {
    const i = Math.max(0, Math.min(this.n - 1, t - this.t0)), lo = Math.floor(i), hi = Math.min(lo + 1, this.n - 1), f = i - lo;
    const v = { idx: i };
    for (const k of ['lat', 'lon', 'ele', 'hr', 'cad', 'power', 'temp', 'dist', 'speed', 'grade']) {
      const a = this.d[k][lo], b = this.d[k][hi];
      v[k] = !Number.isFinite(a) || !Number.isFinite(b) ? NaN : k === 'cad' || k === 'power' ? a : a + (b - a) * f;
    }
    v.t = t;
    return v;
  }

  summary() {
    const d = this.d; let gain = 0, mov = 0, sp = 0, hr = 0, hrN = 0, maxHr = 0, maxSp = 0;
    for (let i = 0; i < this.n; i++) {
      if (i) gain += Math.max(0, d.ele[i] - d.ele[i - 1]);
      if (d.moving[i]) { mov++; sp += d.speed[i]; }
      maxSp = Math.max(maxSp, d.speed[i]);
      if (Number.isFinite(d.hr[i]) && !d.paused[i]) { hr += d.hr[i]; hrN++; maxHr = Math.max(maxHr, d.hr[i]); }
    }
    return {
      name: this.name, start: new Date(this.t0 * 1000), duration: this.t1 - this.t0, moving: mov,
      km: d.dist[this.n - 1] / 1000, gain, maxSpeed: maxSp, avgSpeed: mov ? sp / mov : 0,
      avgHr: hrN ? hr / hrN : null, maxHr: hrN ? maxHr : null,
    };
  }
}

export function parseTCX(text) {
  const doc = new DOMParser().parseFromString(text.trimStart(), 'application/xml'); // Strava's TCX files can start with spaces
  if (doc.querySelector('parsererror')) throw new Error('This TCX file could not be read.');
  const all = [...doc.getElementsByTagName('*')];
  const act = all.find(e => e.localName === 'Activity');
  const rows = [];
  let seg = 0, parent = null; // seg = which <Track> the point is in
  for (const tp of all) {
    if (tp.localName !== 'Trackpoint') continue;
    if (tp.parentNode !== parent) { parent = tp.parentNode; seg++; }
    const r = { seg };
    for (const e of tp.getElementsByTagName('*')) {
      const k = e.localName, txt = e.textContent.trim();
      if (k === 'Time') r.t = Date.parse(txt) / 1000;
      else if (k === 'LatitudeDegrees') r.lat = +txt;
      else if (k === 'LongitudeDegrees') r.lon = +txt;
      else if (k === 'AltitudeMeters') r.ele = +txt;
      else if (k === 'Value' && e.parentNode.localName === 'HeartRateBpm') r.hr = +txt;
      else if (k === 'Cadence' || k === 'RunCadence') r.cad = +txt;
      else if (k === 'Watts') r.power = +txt;
      else if (k === 'Speed') r.speed = +txt;
      else if (k === 'DistanceMeters') r.dist = +txt;
    }
    // indoor rides have no position: keep their points when they carry data
    if (Number.isFinite(r.t) && ['lat', 'hr', 'cad', 'power', 'speed', 'dist'].some(k => Number.isFinite(r[k]))) rows.push(r);
  }
  return { name: 'Activity', type: act?.getAttribute('Sport') || '', rows };
}

// Minimal FIT decoder: record messages (time, position, altitude, HR, cadence, power, temperature, speed, distance) + sport.
const FIT_EPOCH = 631065600; // 1989-12-31 00:00 UTC
const FIT_SPORTS = { 0: 'generic', 1: 'running', 2: 'cycling', 11: 'walking', 12: 'cross_country_skiing', 13: 'alpine_skiing', 14: 'snowboarding', 16: 'mountaineering', 17: 'hiking' };
export function parseFIT(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  const hs = u8[0];
  if (buf.byteLength < 14 || String.fromCharCode(...u8.slice(8, 12)) !== '.FIT') throw new Error('This FIT file could not be read.');
  const end = Math.min(buf.byteLength, hs + dv.getUint32(4, true));
  const defs = {}, rows = [];
  let pos = hs, lastTs = 0, sport = '';
  const read = (o, base, le) => {
    switch (base & 0x1f) {
      case 0x00: case 0x02: case 0x0a: { const v = u8[o]; return v === 0xff ? null : v; }
      case 0x01: { const v = dv.getInt8(o); return v === 0x7f ? null : v; }
      case 0x04: case 0x0b: { const v = dv.getUint16(o, le); return v === 0xffff ? null : v; }
      case 0x03: { const v = dv.getInt16(o, le); return v === 0x7fff ? null : v; }
      case 0x06: case 0x0c: { const v = dv.getUint32(o, le); return v === 0xffffffff ? null : v; }
      case 0x05: { const v = dv.getInt32(o, le); return v === 0x7fffffff ? null : v; }
      default: return null;
    }
  };
  const sizeOk = (size, base) => ({ 0: 1, 1: 1, 2: 1, 10: 1, 3: 2, 4: 2, 11: 2, 5: 4, 6: 4, 12: 4 })[base & 0x1f] === size;
  while (pos < end) {
    const h = u8[pos++];
    let local, ts = null;
    if (h & 0x80) { // compressed timestamp header
      local = (h >> 5) & 3;
      const off = h & 0x1f;
      ts = lastTs + ((off - (lastTs & 0x1f)) & 0x1f);
    } else if (h & 0x40) { // definition message
      local = h & 0x0f;
      const le = u8[pos + 1] === 0, glob = dv.getUint16(pos + 2, le), nf = u8[pos + 4];
      pos += 5;
      const fields = [];
      for (let i = 0; i < nf; i++, pos += 3) fields.push([u8[pos], u8[pos + 1], u8[pos + 2]]);
      let dev = 0;
      if (h & 0x20) { const nd = u8[pos++]; for (let i = 0; i < nd; i++, pos += 3) dev += u8[pos + 1]; }
      defs[local] = { le, glob, fields, dev };
      continue;
    } else local = h & 0x0f;
    const d = defs[local];
    if (!d) throw new Error('This FIT file could not be read (bad structure).');
    const f = {};
    for (const [num, size, base] of d.fields) { f[num] = sizeOk(size, base) ? read(pos, base, d.le) : null; pos += size; }
    pos += d.dev;
    if (f[253] != null) lastTs = f[253];
    if (ts != null && f[253] == null) { f[253] = ts; lastTs = ts; }
    if (d.glob === 12 && f[0] != null && !sport) sport = FIT_SPORTS[f[0]] || '';
    if (d.glob === 18 && f[5] != null && !sport) sport = FIT_SPORTS[f[5]] || '';
    if (d.glob !== 20 || f[253] == null) continue;
    const r = { t: f[253] + FIT_EPOCH };
    if (f[0] != null && f[1] != null) { r.lat = f[0] * (180 / 2 ** 31); r.lon = f[1] * (180 / 2 ** 31); }
    if (f[73] != null || f[6] != null) r.speed = (f[73] ?? f[6]) / 1000;
    if (f[5] != null) r.dist = f[5] / 100;
    if (f[78] != null) r.ele = f[78] / 5 - 500; else if (f[2] != null) r.ele = f[2] / 5 - 500;
    if (f[3] != null) r.hr = f[3];
    if (f[4] != null) r.cad = f[4];
    if (f[7] != null) r.power = f[7];
    if (f[13] != null) r.temp = f[13];
    rows.push(r);
  }
  return { name: 'Activity', type: sport, rows };
}

export const ACTIVITY_EXT = /\.(gpx|tcx|fit)$/i;

export async function loadRideFile(file) {
  const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  let parsed;
  if (/\.fit$/i.test(file.name)) parsed = parseFIT(await file.arrayBuffer());
  else {
    const text = await file.text();
    if (/\.tcx$/i.test(file.name) || text.includes('<TrainingCenterDatabase')) parsed = parseTCX(text);
    else if (/\.gpx$/i.test(file.name) || text.includes('<gpx')) parsed = parseGPX(text);
    else throw new Error('Please use a .gpx, .tcx or .fit activity file.');
  }
  if (parsed.name === 'Activity') parsed.name = base;
  return buildRide(parsed);
}
