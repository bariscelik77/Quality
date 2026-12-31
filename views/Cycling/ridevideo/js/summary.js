// The animated ride summary card at the end of a reel (port of the Android app's free card, 0.9.15):
// the story title and the date slide in, the route draws itself with a moving dot, and four
// numbers count up (distance, moving time, average speed, elevation gain). "Made with Reelmetry"
// fades in last. Free tier: always on. Not used on video-only reels (no ride data).
// full (Pro): also max speed, heart rate and measured power, the climb profile, badges and a small logo (0.9.15).
import { FONT } from './overlay.js';
import { drawMark } from './brand.js';
import { titleOf } from './fields.js';
import { units } from './units.js';

export const CARD_LEN = 4; // seconds on screen at the end of a reel
export const CARD_VIDEO_LEN = 6; // a video of just the card: the animation, then the finished card held (0.9.21)
const ORANGE = '#ff7a3d', BG1 = '#0b0e13', BG2 = '#1a1f29';

const clamp01 = x => Math.max(0, Math.min(1, x));
const easeOut = x => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = x => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const orange = a => `rgba(255,122,61,${a})`, white = a => `rgba(255,255,255,${a})`;

/** everything the card can show: [key, English, Turkish, Pro only, is it in this ride?] (the on/off list of the Activity story) */
export const STORY_ITEMS = [
  ['date', 'Date', 'Tarih', false, () => true],
  ['route', 'Route', 'Rota', false, r => r.d.lat.some(Number.isFinite)],
  ['dist', 'Distance', 'Mesafe', false, () => true],
  ['time', 'Moving time', 'Hareket süresi', false, () => true],
  ['speed', 'Average speed', 'Ortalama hız', false, () => true],
  ['gain', 'Ascent', 'Tırmanış', false, r => r.has.ele],
  ['profile', 'Elevation profile', 'Yükseklik profili', true, r => r.has.ele],
  ['top', 'Top speed', 'En yüksek hız', true, () => true],
  ['hr', 'Average heart rate', 'Ortalama nabız', true, r => r.has.hr],
  ['maxHr', 'Highest heart rate', 'En yüksek nabız', true, r => r.has.hr],
  ['power', 'Average power', 'Ortalama güç', true, r => r.has.power && !r.powerEstimated],
  ['badges', 'Badges', 'Rozetler', true, () => true],
];

/**
 * What the card shows, worked out once from the ride.
 * L(en, tr) picks the page language; tz = hours to add to UTC for the ride's local date.
 * items: { key: false } leaves that part out (keys of STORY_ITEMS); title replaces the ride's own name.
 */
export function summaryData(ride, L, tz = 0, { full = false, items = {}, title = null } = {}) {
  const on = k => items[k] !== false;
  const s = ride.summary(), int = v => String(Math.round(v));
  const hm = sec => { const m = Math.floor(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}${L('h', 'sa')} ${String(m % 60).padStart(2, '0')}${L('m', 'dk')}` : `${m}${L('m', 'dk')}`; };
  const dec = d => v => v.toFixed(d);
  const stats = [
    { key: 'dist', label: L('DISTANCE', 'MESAFE'), value: units.dist(s.km), unit: units.distUnit, fmt: dec(1) },
    { key: 'time', label: L('MOVING TIME', 'HAREKET SÜRESİ'), value: s.moving, unit: '', fmt: hm },
    { key: 'speed', label: L('AVG SPEED', 'ORT. HIZ'), value: units.speed(s.avgSpeed), unit: units.speedUnit, fmt: dec(1) },
  ];
  if (ride.has.ele) stats.push({ key: 'gain', label: L('ELEVATION GAIN', 'TIRMANIŞ'), value: units.height(s.gain), unit: units.heightUnit, fmt: int });
  if (full) {
    stats.push({ key: 'top', label: L('MAX SPEED', 'MAKS. HIZ'), value: units.speed(s.maxSpeed), unit: units.speedUnit, fmt: dec(1) });
    if (s.avgHr > 0) stats.push({ key: 'hr', label: L('AVG HEART RATE', 'ORT. NABIZ'), value: s.avgHr, unit: 'bpm', fmt: int });
    if (s.maxHr > 0) stats.push({ key: 'maxHr', label: L('MAX HEART RATE', 'MAKS. NABIZ'), value: s.maxHr, unit: 'bpm', fmt: int });
    // left to itself, power only joins when it makes the number of values even (tidy columns)
    if ((items.power ?? stats.length % 2) && ride.has.power && !ride.powerEstimated) {
      const p = [...ride.d.power].filter(Number.isFinite);
      if (p.length) stats.push({ key: 'power', label: L('AVG POWER', 'ORT. GÜÇ'), value: p.reduce((a, b) => a + b, 0) / p.length, unit: 'W', fmt: int });
    }
  }

  const shown = stats.filter(x => on(x.key));

  const t = new Date((ride.t0 + tz * 3600) * 1000);
  const days = L('SUN MON TUE WED THU FRI SAT', 'PAZ PZT SAL ÇAR PER CUM CMT').split(' ');
  const months = L('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC', 'OCA ŞUB MAR NİS MAY HAZ TEM AĞU EYL EKİ KAS ARA').split(' ');
  const date = `${days[t.getUTCDay()]} ${t.getUTCDate()} ${months[t.getUTCMonth()]} ${t.getUTCFullYear()}`;

  // route as 0..1 points (north up, true shape), at most ~300 points
  const d = ride.d, n = ride.n, route = [];
  let la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(d.lat[i]) || !Number.isFinite(d.lon[i])) continue;
    la0 = Math.min(la0, d.lat[i]); la1 = Math.max(la1, d.lat[i]); lo0 = Math.min(lo0, d.lon[i]); lo1 = Math.max(lo1, d.lon[i]);
  }
  if (on('route') && Number.isFinite(la0)) {
    const k = Math.cos(((la0 + la1) / 2) * Math.PI / 180);
    const sx = Math.max((lo1 - lo0) * k, 1e-9), sy = Math.max(la1 - la0, 1e-9), sc = 1 / Math.max(sx, sy);
    const ox = (1 - sx * sc) / 2, oy = (1 - sy * sc) / 2, step = Math.max(1, Math.floor(n / 300));
    for (let i = 0; i < n; i += step) {
      if (!Number.isFinite(d.lat[i]) || !Number.isFinite(d.lon[i])) continue;
      route.push([ox + (d.lon[i] - lo0) * k * sc, oy + (la1 - d.lat[i]) * sc]);
    }
  }
  // climb profile as 0..1 heights over distance, 120 steps (Pro)
  const profile = [];
  if (full && on('profile') && ride.has.ele && d.dist[n - 1] > 0) {
    let e0 = Infinity, e1 = -Infinity, j = 0;
    for (const e of d.ele) if (Number.isFinite(e)) { e0 = Math.min(e0, e); e1 = Math.max(e1, e); }
    for (let k = 0; k <= 120 && Number.isFinite(e0); k++) {
      while (j < n - 1 && d.dist[j] < (d.dist[n - 1] * k) / 120) j++;
      profile.push(e1 - e0 < 1 ? 0.5 : ((Number.isFinite(d.ele[j]) ? d.ele[j] : e0) - e0) / (e1 - e0));
    }
  }
  return { full, profile, badges: full && on('badges') ? rideBadges(s, L) : [], date: on('date') ? date : '', title: (title ?? titleOf(ride.name)).trim(), stats: shown, route, made: L('MADE WITH', ''), after: L('', 'İLE YAPILDI') };
}

/** the same badges at round numbers in miles and feet */
function badgesInMiles(s, L, out) {
  const mi = units.dist(s.km), ft = units.height(s.gain), mph = units.speed(s.maxSpeed);
  if (mi >= 100) out.push(L('Century ride', '100 mil')); else if (s.km >= 100) out.push(L('Metric century', '100 km+')); else if (mi >= 30) out.push('30 mi+');
  if (ft >= 6500) out.push(L('Mountain goat', 'Dağ keçisi')); else if (ft >= 3000) out.push(L('3,000 ft climbed', '3.000 ft tırmanış')); else if (ft >= 1500) out.push(L('Climber', 'Tırmanışçı'));
  if (mph >= 45) out.push('45+ mph'); else if (mph >= 30) out.push(L('30+ mph club', '30+ mph kulübü'));
}

/** achievement badges for the Pro card (at most three, best first; same rules as the phone app) */
function rideBadges(s, L) {
  const out = [];
  if (units.miles) badgesInMiles(s, L, out);
  else {
    if (s.km >= 160) out.push(L('Imperial century', '100 mil')); else if (s.km >= 100) out.push(L('Century ride', '100 km+')); else if (s.km >= 50) out.push('50 km+');
    if (s.gain >= 2000) out.push(L('Mountain goat', 'Dağ keçisi')); else if (s.gain >= 1000) out.push(L('1,000 m climbed', '1.000 m tırmanış')); else if (s.gain >= 500) out.push(L('Climber', 'Tırmanışçı'));
    if (s.maxSpeed >= 70) out.push('70+ km/h'); else if (s.maxSpeed >= 50) out.push(L('50+ km/h club', '50+ km/h kulübü'));
  }
  if (s.moving >= 180 * 60) out.push(L('Endurance', 'Dayanıklılık'));
  if (!out.length && s.km >= 1) out.push(L('Ride done', 'Sürüş tamam'));
  return out.slice(0, 3).map(b => b.toLocaleUpperCase(L('en', 'tr')).replace('KM/H', 'km/h').replace(/KM\+/, 'km+').replace('MPH', 'mph').replace(/M[Iİ]\+/, 'mi+'));
}

function text(g, s, px, color, { weight = 700, spacing = 0, maxW = Infinity } = {}) {
  g.font = `${weight} ${Math.round(px)}px ${FONT}, "Segoe UI", sans-serif`;
  if ('letterSpacing' in g) g.letterSpacing = `${spacing}px`;
  let out = s;
  if (g.measureText(out).width > maxW) { while (out.length > 1 && g.measureText(out + '…').width > maxW) out = out.slice(0, -1); out += '…'; }
  g.fillStyle = color;
  return { draw: (x, y) => g.fillText(out, x, y), w: g.measureText(out).width };
}

/** draws the card at t seconds into its animation, filling the whole W x H frame */
export function drawSummary(g, data, t, W, H) {
  const portrait = H > W, u = Math.min(W, H) / 100;
  g.save();
  g.textBaseline = 'top'; g.textAlign = 'left';
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, BG2); bg.addColorStop(1, BG1);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);

  const cols = !portrait && data.stats.length > 4 ? 3 : 2, rows = Math.ceil(data.stats.length / cols), bottom = H - 16 * u;
  const badgeH = data.badges.length ? 8 * u : 0, hasProfile = data.profile.length > 0, hasRoute = data.route.length > 1;
  let routeBox, statsBox, head, rowH;
  if (portrait) {
    head = [8 * u, 14 * u]; rowH = (rows > 4 ? 13.4 : 16) * u;
    const top = hasRoute ? bottom - rows * rowH - badgeH : (hasProfile ? 66 : 46) * u; // without a route the numbers move up
    if (!hasRoute) rowH = Math.min(24 * u, (bottom - top - badgeH) / Math.max(rows, 1));
    statsBox = { x: 8 * u, y: top, w: W - 16 * u };
    routeBox = hasRoute ? { x: 10 * u, y: 36 * u, w: W - 20 * u, h: top - (hasProfile ? 20 : 6) * u - 36 * u } : { x: 8 * u, y: 36 * u, w: W - 16 * u, h: 0 };
  } else {
    const left = hasRoute || hasProfile ? W * 0.5 + 4 * u : 8 * u; // nothing to draw on the left: the numbers take the whole width
    routeBox = { x: 6 * u, y: (hasRoute ? 10 : 36) * u, w: W * 0.44, h: hasRoute ? (hasProfile ? 66 : 78) * u : 0 };
    head = [left, 12 * u];
    const top = 36 * u;
    rowH = Math.min(16 * u, (bottom - top - badgeH) / Math.max(rows, 1));
    statsBox = { x: left, y: top, w: W - 6 * u - left };
  }
  const valueSize = Math.min(8.2 * u, rowH - 6.5 * u);
  const rc = [routeBox.x + routeBox.w / 2, routeBox.y + routeBox.h / 2], rs = Math.min(routeBox.w, routeBox.h);
  if (hasRoute) {
  const glow = g.createRadialGradient(rc[0], rc[1], 0, rc[0], rc[1], rs * 0.7);
  glow.addColorStop(0, orange(0.16)); glow.addColorStop(1, orange(0));
  g.fillStyle = glow; g.beginPath(); g.arc(rc[0], rc[1], rs * 0.7, 0, Math.PI * 2); g.fill();
  }

  // header slides in from the left
  const hp = easeOut(t / 0.6);
  g.save(); g.translate(-6 * u * (1 - hp), 0);
  // the story title is the heading, above the date; whichever is missing, the other moves up
  const headW = W - head[0] - 6 * u;
  let y = head[1];
  if (data.title && data.date) { text(g, data.title, 3.4 * u, orange(hp), { weight: 800, maxW: headW }).draw(head[0], y); y += 4.9 * u; }
  if (data.title || data.date) {
    const big = data.date || data.title, w = text(g, big, 6.4 * u, '#fff', { weight: 800 }).w;
    text(g, big, Math.max(3.4 * u, 6.4 * u * Math.min(1, headW / w)), white(hp), { weight: 800, maxW: headW }).draw(head[0], y);
  }
  g.restore();

  // route: faint full line, then the orange line drawing itself with a glowing dot
  const s = rs, o = [routeBox.x + (routeBox.w - s) / 2, routeBox.y + (routeBox.h - s) / 2];
  const rp = easeInOut((t - 0.3) / 2.1);
  const pts = data.route.map(([x, y]) => [o[0] + x * s, o[1] + y * s]);
  if (pts.length > 1) {
    g.lineCap = g.lineJoin = 'round';
    const path = list => { g.beginPath(); list.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
    path(pts); g.strokeStyle = white(0.14 * clamp01(t / 0.4)); g.lineWidth = 0.9 * u; g.stroke();
    if (rp > 0) {
      const k = rp * (pts.length - 1), ki = Math.floor(k), nx = pts[Math.min(ki + 1, pts.length - 1)], f = k - ki;
      const tip = [pts[ki][0] + (nx[0] - pts[ki][0]) * f, pts[ki][1] + (nx[1] - pts[ki][1]) * f];
      const done = [...pts.slice(0, ki + 1), tip];
      g.save(); g.filter = `blur(${(1.2 * u).toFixed(1)}px)`; path(done); g.strokeStyle = orange(0.35); g.lineWidth = 2.6 * u; g.stroke(); g.restore();
      path(done); g.strokeStyle = ORANGE; g.lineWidth = 1.1 * u; g.stroke();
      const dot = (p, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(p[0], p[1], r, 0, Math.PI * 2); g.fill(); };
      dot(pts[0], 1.3 * u, '#fff'); dot(pts[0], 0.7 * u, ORANGE);
      dot(tip, 2.6 * u, white(0.18)); dot(tip, 1.4 * u, '#fff');
    }
  }

  // climb profile (Pro): fills left to right with the route
  if (hasProfile) {
    const x = routeBox.x, y = routeBox.y + routeBox.h + 4 * u, w = routeBox.w, h = (hasRoute ? 11 : portrait ? 20 : 30) * u, last = data.profile.length - 1;
    const line = new Path2D(), area = new Path2D();
    data.profile.forEach((p, i) => { const px = x + (w * i) / last, py = y + h - h * (0.1 + 0.9 * p); i ? line.lineTo(px, py) : line.moveTo(px, py); });
    area.addPath(line); area.lineTo(x + w, y + h); area.lineTo(x, y + h); area.closePath();
    g.fillStyle = white(0.06 * clamp01(t / 0.4)); g.fill(area);
    g.save(); g.beginPath(); g.rect(x, y - u, w * rp, h + u); g.clip();
    const fill = g.createLinearGradient(0, y, 0, y + h); fill.addColorStop(0, orange(0.55)); fill.addColorStop(1, orange(0.05));
    g.fillStyle = fill; g.fill(area); g.strokeStyle = ORANGE; g.lineWidth = 0.5 * u; g.stroke(line); g.restore();
  }

  // numbers: two columns (three for Pro on 16:9), each fades up and counts up in turn
  // one size for all of them, small enough that the longest (e.g. "1sa 30dk") stays inside its column
  const colW = statsBox.w / cols, room = colW - 3.2 * u;
  const widest = f => Math.max(...data.stats.map(f), 1);
  const fit = Math.min(1, room / widest(st => text(g, st.fmt(st.value), valueSize, '#fff', { weight: 800 }).w + (st.unit ? 0.8 * u + text(g, st.unit, 3 * u, '#fff', { weight: 600 }).w : 0)));
  const valSize = valueSize * fit, unitSize = 3 * u * fit;
  const labelSize = 2.3 * u * Math.min(1, room / widest(st => text(g, st.label, 2.3 * u, '#fff', { weight: 600, spacing: 0.25 * u }).w));
  data.stats.forEach((st, i) => {
    const p = easeOut((t - 0.5 - 0.12 * i) / 1.3);
    if (p <= 0) return;
    const x = statsBox.x + colW * (i % cols), y = statsBox.y + rowH * Math.floor(i / cols) + 2 * u * (1 - p), a = clamp01(p * 1.6);
    g.fillStyle = orange(a); g.beginPath(); g.roundRect ? g.roundRect(x, y + 0.4 * u, 0.6 * u, 2.4 * u, 0.3 * u) : g.rect(x, y + 0.4 * u, 0.6 * u, 2.4 * u); g.fill();
    text(g, st.label, labelSize, white(0.6 * a), { weight: 600, spacing: 0.25 * u, maxW: colW - 2 * u }).draw(x + 1.6 * u, y + 0.5 * u);
    const val = text(g, st.fmt(st.value * p), valSize, white(a), { weight: 800 });
    val.draw(x + 1.6 * u, y + 4 * u);
    if (st.unit) text(g, st.unit, unitSize, white(0.7 * a), { weight: 600 }).draw(x + 1.6 * u + val.w + 0.8 * u, y + 4 * u + valSize - 1.13 * unitSize);
  });

  // badges (Pro) pop in one after another
  let bx = statsBox.x;
  data.badges.forEach((b, i) => {
    const p = clamp01((t - 2.3 - 0.18 * i) / 0.35), h = 5.6 * u, y = statsBox.y + rowH * rows + 0.5 * u;
    const label = text(g, b, 2.4 * u, '#fff', { weight: 800, spacing: 0.15 * u }), w = label.w + 6.4 * u;
    if (bx + w > statsBox.x + statsBox.w + 2 * u) return;
    if (p > 0) {
      const k = (1 + 0.25 * Math.sin(p * Math.PI) * (1 - p)) * (0.6 + 0.4 * p);
      g.save(); g.translate(bx + w / 2, y + h / 2); g.scale(k, k); g.translate(-w / 2, -h / 2);
      g.beginPath(); g.roundRect(0, 0, w, h, h / 2); g.fillStyle = orange(0.2 * p); g.fill(); g.strokeStyle = orange(p); g.lineWidth = 0.3 * u; g.stroke();
      g.beginPath();
      for (let q = 0; q < 10; q++) { const a = -Math.PI / 2 + (q * Math.PI) / 5, r = (q % 2 ? 0.5 : 1.1) * u; g.lineTo(2.4 * u + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
      g.closePath(); g.fillStyle = orange(p); g.fill();
      text(g, b, 2.4 * u, '#fff', { weight: 800, spacing: 0.15 * u }).draw(4.2 * u, h / 2 - 1.2 * u);
      g.restore();
    }
    bx += w + 2 * u;
  });

  // Pro: just a small logo. Free: "MADE WITH (mark) Reelmetry" ("(mark) Reelmetry İLE YAPILDI" in Turkish) fades in last
  const bp = clamp01((t - 2.6) / 0.6);
  if (bp > 0) {
    const bh = (data.full ? 3 : 4.6) * u, y = H - (portrait ? 9 : 7) * u - bh, small = { weight: 600, spacing: 0.3 * u };
    const made = data.full ? '' : data.made, after = data.full ? '' : data.after;
    const madeW = made ? text(g, made, 2.2 * u, white(0.55), small).w + 1.6 * u : 0;
    const afterW = after ? text(g, after, 2.2 * u, white(0.55), small).w + 1.6 * u : 0;
    g.font = `700 ${Math.round(bh * 0.8)}px ${FONT}, "Segoe UI", sans-serif`; if ('letterSpacing' in g) g.letterSpacing = '0px';
    const w1 = g.measureText('Reel').width, w2 = g.measureText('metry').width;
    const total = madeW + bh + 0.8 * u + w1 + w2 + afterW;
    let x = portrait ? (W - total) / 2 : W - 6 * u - total;
    g.globalAlpha = bp;
    if (made) { text(g, made, 2.2 * u, white(0.55), small).draw(x, y + (bh - 2.2 * u) / 2); x += madeW; }
    drawMark(g, x, y, bh); x += bh + 0.8 * u;
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(bh * 0.8)}px ${FONT}, "Segoe UI", sans-serif`; if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.fillStyle = '#fff'; g.fillText('Reel', x, y + bh / 2);
    g.fillStyle = ORANGE; g.fillText('metry', x + w1, y + bh / 2);
    g.textBaseline = 'top';
    if (after) text(g, after, 2.2 * u, white(0.55), small).draw(x + w1 + w2 + 1.6 * u, y + (bh - 2.2 * u) / 2);
  }
  g.restore();
}
