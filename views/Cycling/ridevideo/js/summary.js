// The animated ride summary card at the end of a reel (port of the Android app's free card, 0.9.15):
// "YOUR RIDE", the date and ride name slide in, the route draws itself with a moving dot, and four
// numbers count up (distance, moving time, average speed, elevation gain). "Made with Reelmetry"
// fades in last. Free tier: always on. Not used on video-only reels (no ride data).
import { FONT } from './overlay.js';
import { drawMark } from './brand.js';

export const CARD_LEN = 4; // seconds on screen
const ORANGE = '#ff7a3d', BG1 = '#0b0e13', BG2 = '#1a1f29';

const clamp01 = x => Math.max(0, Math.min(1, x));
const easeOut = x => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = x => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const orange = a => `rgba(255,122,61,${a})`, white = a => `rgba(255,255,255,${a})`;

/**
 * What the card shows, worked out once from the ride.
 * L(en, tr) picks the page language; tz = hours to add to UTC for the ride's local date.
 */
export function summaryData(ride, L, tz = 0) {
  const s = ride.summary();
  const hm = sec => { const m = Math.floor(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}${L('h', 'sa')} ${String(m % 60).padStart(2, '0')}${L('m', 'dk')}` : `${m}${L('m', 'dk')}`; };
  const dec = d => v => v.toFixed(d);
  const stats = [
    { label: L('DISTANCE', 'MESAFE'), value: s.km, unit: 'km', fmt: dec(1) },
    { label: L('MOVING TIME', 'HAREKET SÜRESİ'), value: s.moving, unit: '', fmt: hm },
    { label: L('AVG SPEED', 'ORT. HIZ'), value: s.avgSpeed, unit: 'km/h', fmt: dec(1) },
  ];
  if (ride.has.ele) stats.push({ label: L('ELEVATION GAIN', 'TIRMANIŞ'), value: s.gain, unit: 'm', fmt: v => String(Math.round(v)) });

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
  if (Number.isFinite(la0)) {
    const k = Math.cos(((la0 + la1) / 2) * Math.PI / 180);
    const sx = Math.max((lo1 - lo0) * k, 1e-9), sy = Math.max(la1 - la0, 1e-9), sc = 1 / Math.max(sx, sy);
    const ox = (1 - sx * sc) / 2, oy = (1 - sy * sc) / 2, step = Math.max(1, Math.floor(n / 300));
    for (let i = 0; i < n; i += step) {
      if (!Number.isFinite(d.lat[i]) || !Number.isFinite(d.lon[i])) continue;
      route.push([ox + (d.lon[i] - lo0) * k * sc, oy + (la1 - d.lat[i]) * sc]);
    }
  }
  return { date, title: ride.name || '', stats, route, your: L('YOUR RIDE', 'SÜRÜŞÜNÜZ'), made: L('MADE WITH', ''), after: L('', 'İLE YAPILDI') };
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

  const cols = 2, rows = Math.ceil(data.stats.length / cols), bottom = H - 16 * u;
  let routeBox, statsBox, head, rowH;
  if (portrait) {
    head = [8 * u, 14 * u]; rowH = 16 * u;
    const top = bottom - rows * rowH;
    statsBox = { x: 8 * u, y: top, w: W - 16 * u };
    routeBox = { x: 10 * u, y: 36 * u, w: W - 20 * u, h: top - 6 * u - 36 * u };
  } else {
    routeBox = { x: 6 * u, y: 10 * u, w: W * 0.44, h: 78 * u };
    head = [W * 0.5 + 4 * u, 12 * u];
    const top = 36 * u;
    rowH = Math.min(16 * u, (bottom - top) / Math.max(rows, 1));
    statsBox = { x: W * 0.5 + 4 * u, y: top, w: W - 6 * u - (W * 0.5 + 4 * u) };
  }
  const valueSize = Math.min(8.2 * u, rowH - 6.5 * u);
  const rc = [routeBox.x + routeBox.w / 2, routeBox.y + routeBox.h / 2], rs = Math.min(routeBox.w, routeBox.h);
  const glow = g.createRadialGradient(rc[0], rc[1], 0, rc[0], rc[1], rs * 0.7);
  glow.addColorStop(0, orange(0.16)); glow.addColorStop(1, orange(0));
  g.fillStyle = glow; g.beginPath(); g.arc(rc[0], rc[1], rs * 0.7, 0, Math.PI * 2); g.fill();

  // header slides in from the left
  const hp = easeOut(t / 0.6);
  g.save(); g.translate(-6 * u * (1 - hp), 0);
  text(g, data.your, 3 * u, orange(hp), { weight: 800, spacing: 0.6 * u }).draw(head[0], head[1]);
  text(g, data.date, 6.4 * u, white(hp), { weight: 800 }).draw(head[0], head[1] + 4.6 * u);
  text(g, data.title, 3 * u, white(0.6 * hp), { weight: 500, maxW: W - head[0] - 6 * u }).draw(head[0], head[1] + 12.4 * u);
  g.restore();

  // route: faint full line, then the orange line drawing itself with a glowing dot
  const s = rs, o = [routeBox.x + (routeBox.w - s) / 2, routeBox.y + (routeBox.h - s) / 2];
  const pts = data.route.map(([x, y]) => [o[0] + x * s, o[1] + y * s]);
  if (pts.length > 1) {
    g.lineCap = g.lineJoin = 'round';
    const path = list => { g.beginPath(); list.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
    path(pts); g.strokeStyle = white(0.14 * clamp01(t / 0.4)); g.lineWidth = 0.9 * u; g.stroke();
    const rp = easeInOut((t - 0.3) / 2.1);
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

  // numbers: two columns, each fades up and counts up in turn
  const colW = statsBox.w / cols;
  data.stats.forEach((st, i) => {
    const p = easeOut((t - 0.5 - 0.12 * i) / 1.3);
    if (p <= 0) return;
    const x = statsBox.x + colW * (i % cols), y = statsBox.y + rowH * Math.floor(i / cols) + 2 * u * (1 - p), a = clamp01(p * 1.6);
    g.fillStyle = orange(a); g.beginPath(); g.roundRect ? g.roundRect(x, y + 0.4 * u, 0.6 * u, 2.4 * u, 0.3 * u) : g.rect(x, y + 0.4 * u, 0.6 * u, 2.4 * u); g.fill();
    text(g, st.label, 2.3 * u, white(0.6 * a), { weight: 600, spacing: 0.25 * u }).draw(x + 1.6 * u, y + 0.5 * u);
    const val = text(g, st.fmt(st.value * p), valueSize, white(a), { weight: 800 });
    val.draw(x + 1.6 * u, y + 4 * u);
    if (st.unit) text(g, st.unit, 3 * u, white(0.7 * a), { weight: 600 }).draw(x + 1.6 * u + val.w + 0.8 * u, y + 4 * u + valueSize - 3.4 * u);
  });

  // "MADE WITH (mark) Reelmetry" ("(mark) Reelmetry İLE YAPILDI" in Turkish) fades in last
  const bp = clamp01((t - 2.6) / 0.6);
  if (bp > 0) {
    const bh = 4.6 * u, y = H - (portrait ? 9 : 7) * u - bh, small = { weight: 600, spacing: 0.3 * u };
    const madeW = data.made ? text(g, data.made, 2.2 * u, white(0.55), small).w + 1.6 * u : 0;
    const afterW = data.after ? text(g, data.after, 2.2 * u, white(0.55), small).w + 1.6 * u : 0;
    g.font = `700 ${Math.round(bh * 0.8)}px ${FONT}, "Segoe UI", sans-serif`; if ('letterSpacing' in g) g.letterSpacing = '0px';
    const w1 = g.measureText('Reel').width, w2 = g.measureText('metry').width;
    const total = madeW + bh + 0.8 * u + w1 + w2 + afterW;
    let x = portrait ? (W - total) / 2 : W - 6 * u - total;
    g.globalAlpha = bp;
    if (data.made) { text(g, data.made, 2.2 * u, white(0.55), small).draw(x, y + (bh - 2.2 * u) / 2); x += madeW; }
    drawMark(g, x, y, bh); x += bh + 0.8 * u;
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(bh * 0.8)}px ${FONT}, "Segoe UI", sans-serif`; if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.fillStyle = '#fff'; g.fillText('Reel', x, y + bh / 2);
    g.fillStyle = ORANGE; g.fillText('metry', x + w1, y + bh / 2);
    g.textBaseline = 'top';
    if (data.after) text(g, data.after, 2.2 * u, white(0.55), small).draw(x + w1 + w2 + 1.6 * u, y + (bh - 2.2 * u) / 2);
  }
  g.restore();
}
