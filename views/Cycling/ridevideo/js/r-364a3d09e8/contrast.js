// Keeps white stats readable on a bright picture (sky, snow, sea): measures how light the frame is behind
// each text and gives the text a soft dark halo there. Dark pictures stay as they were.
const COLS = 32, ROWS = 32, EVERY = 0.25, SMOOTH = 0.4; // seconds of ride time between measurements, and to ease in

const small = document.createElement('canvas'); small.width = COLS; small.height = ROWS;
const sg = small.getContext('2d', { willReadFrequently: true });
const goal = new Float32Array(COLS * ROWS), now = new Float32Array(COLS * ROWS);
let on = false, fresh = false, canvas = null, readT = NaN, lastT = NaN;

/** start of the stats of one frame at ride time t; the picture is measured when the first text is drawn */
export function beginStats(t) { on = true; fresh = true; beginStats.t = t; }
export function endStats() { on = false; }

function measure(g) {
  fresh = false;
  const t = beginStats.t, step = Math.abs(t - lastT), cut = canvas !== g.canvas || !(step < 1); // another picture: no easing
  if (cut || !(Math.abs(t - readT) < EVERY)) {
    sg.drawImage(g.canvas, 0, 0, COLS, ROWS);
    const d = sg.getImageData(0, 0, COLS, ROWS).data;
    for (let i = 0; i < goal.length; i++) goal[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    readT = t;
  }
  const k = cut ? 1 : 1 - Math.exp(-step / SMOOTH);
  for (let i = 0; i < now.length; i++) now[i] += (goal[i] - now[i]) * k;
  canvas = g.canvas; lastT = t;
}

/** 0 (dark enough) … 1 (very bright) behind the box x, y, w, h, given in the current drawing coordinates */
export function glare(g, x, y, w, h) {
  if (!on) return 0;
  if (fresh) measure(g);
  const m = g.getTransform(), a = m.transformPoint({ x, y }), b = m.transformPoint({ x: x + w, y: y + h });
  const col = v => Math.min(COLS - 1, Math.max(0, Math.floor((v / g.canvas.width) * COLS))), row = v => Math.min(ROWS - 1, Math.max(0, Math.floor((v / g.canvas.height) * ROWS)));
  let top = 0;
  for (let r = row(a.y); r <= row(b.y); r++) for (let c = col(a.x); c <= col(b.x); c++) top = Math.max(top, now[r * COLS + c]);
  return Math.min(1, Math.max(0, (top - 0.4) / 0.35));
}

/** the halo itself: call with font, alignment and baseline already set, before the text is drawn */
export function halo(g, s, x, y, size, strength) {
  if (strength <= 0.02) return;
  const k = Math.hypot(g.getTransform().a, g.getTransform().b); // shadows ignore the drawing scale
  g.save();
  g.shadowOffsetX = g.shadowOffsetY = 0;
  g.fillStyle = `rgba(0,0,0,${0.55 * strength})`;
  g.shadowColor = `rgba(0,0,0,${0.9 * strength})`;
  g.shadowBlur = Math.max(6, size * 0.55) * k; g.fillText(s, x, y);
  g.shadowBlur = Math.max(3, size * 0.18) * k; g.fillText(s, x, y);
  g.restore();
}
