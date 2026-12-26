// Reelmetry Pro overlay looks for the private Pro web page (pro.html).
// Port of the phone app's overlay (reelmetry-mobile: lib/src/overlay/overlay_painter.dart,
// overlay_prefs.dart and lib/src/ride/sports.dart), drawn on a 2D canvas.
// "Classic" at the bottom keeps the web app's own overlay (with move and resize); every other look is drawn here.
import { Overlay } from './overlay.js';
import { units } from './units.js';
import { beginStats, endStats, glare, halo } from './contrast.js';
import { fmtPace, cadenceMultiplier, detectSport } from './fields.js';

const FONT = 'Inter, Roboto, "Segoe UI", system-ui, sans-serif';
const ORANGE = '#ff7a3d', WHITE = '#fff', W70 = 'rgba(255,255,255,.7)';
const ZONES = [[0.6, '#8e9aaf', 'Z1'], [0.7, '#3fa9f5', 'Z2'], [0.8, '#43c46b', 'Z3'], [0.9, '#f5a623', 'Z4'], [9.99, '#f0453a', 'Z5']];
const POWER_ZONES = [[0.55, '#8e9aaf'], [0.75, '#3fa9f5'], [0.9, '#43c46b'], [1.05, '#f5c04a'], [1.2, '#f07a1a'], [99, '#f0453a']];
const hrZone = (hr, max) => { const f = hr / Math.max(max, 1); const z = ZONES.find(z => f < z[0]) || ZONES[4]; return [z[1], z[2]]; };
const hex = (c, a) => { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const fin = Number.isFinite;

// ---------------------------------------------------------------- choices (same names as the phone app)
/** numbers on the Overlay style panel, in order: [key, short, label, needs channel] */
export const FIELDS = [
  ['speed', 'SPEED', 'Speed', null], ['pace', 'PACE', 'Pace', null], ['hr', 'BPM', 'Heart rate', 'hr'], ['power', 'POWER', 'Power (watts)', 'power'],
  ['cad', 'CADENCE', 'Cadence', 'cad'], ['dist', 'DIST', 'Distance', null], ['elev', 'ELEV', 'Altitude', 'ele'], ['grade', 'SLOPE', 'Slope', 'ele'],
  ['time', 'TIME', 'Elapsed time', null], ['temp', 'TEMP', 'Temperature', 'temp'],
];
const F = Object.fromEntries(FIELDS.map(([k, short, label, needs]) => [k, { short, label, needs }]));
export const FIELD_TR = { speed: 'Hız', pace: 'Tempo', hr: 'Nabız', power: 'Güç (watt)', cad: 'Kadans', dist: 'Mesafe', elev: 'Rakım', grade: 'Eğim', time: 'Geçen süre', temp: 'Sıcaklık' };

/** looks in the order the phone app offers them; [key, EN name, TR name, EN help, TR help] */
export const LOOKS = [
  ['arcs', 'Twin arcs', 'İkiz yaylar', 'Speed and cadence on arcs in the bottom corners, power bar at the top.', 'Alt köşelerde yaylarda hız ve kadans, üstte güç çubuğu.'],
  ['cards', 'Glass cards', 'Cam kartlar', 'A big card for speed and small cards for the other numbers.', 'Hız için büyük bir kart, diğer değerler için küçük kartlar.'],
  ['ribbon', 'Elevation ribbon', 'Rakım şeridi', 'The climb profile across the bottom with the slope above it and numbers below.', 'Altta tırmanış profili, üstünde eğim, altında değerler.'],
  ['bold', 'Bold sport', 'Kalın spor', 'Big italic speed with the other numbers stacked on the right.', 'Büyük italik hız, diğer değerler sağda üst üste.'],
  ['cockpit', 'Cockpit dial', 'Kokpit kadranı', 'A big speedometer in the middle with heart rate and cadence rings beside it.', 'Ortada büyük bir hız göstergesi, yanında nabız ve kadans halkaları.'],
  ['line', 'Minimal line', 'Minimal çizgi', 'One big thin number, a progress line and small numbers under it.', 'Tek büyük ince rakam, ilerleme çizgisi ve altında küçük değerler.'],
  ['broadcast', 'Broadcast', 'Yayın', 'TV style: live graph at the top, numbers down both sides, arcs in the corners and time in zones. Best for horizontal reels.', 'TV tarzı: üstte canlı grafik, iki yanda değerler, köşelerde yaylar ve bölgelerde süre. Yatay reel için en iyisi.'],
  ['classic', 'Classic', 'Klasik', 'Big numbers bottom left, map bottom right. At the bottom you can drag it on the preview to move it.', 'Büyük rakamlar sol altta, harita sağ altta. Alttayken önizlemede sürükleyerek taşıyabilirsiniz.'],
  ['dial', 'Dial', 'Kadran', 'Every number in a round dial.', 'Her değer yuvarlak bir kadranda.'],
  ['minimal', 'Minimal', 'Minimal', 'Every number in a small pill.', 'Her değer küçük bir hapta.'],
  ['custom', 'Your gauges', 'Sizin göstergeleriniz', 'Pick a gauge for each number, at the bottom or down one side.', 'Her değer için bir gösterge seçin, altta ya da bir yanda.'],
];
export const hasPlace = look => ['classic', 'dial', 'minimal', 'custom'].includes(look);
export const PLACES = [['bottom', 'Bottom', 'Alt'], ['left', 'Left side', 'Sol taraf'], ['right', 'Right side', 'Sağ taraf']];
export const MAP_LOOKS = [['auto', 'Match the look', 'Görünüme uygun'], ['box', 'Box', 'Kutu'], ['card', 'Glass card', 'Cam kart'], ['circle', 'Circle', 'Daire'],
  ['noBox', 'No box', 'Kutusuz'], ['whiteLine', 'White line', 'Beyaz çizgi'], ['trail', 'Progress trail', 'İlerleme izi']];
export const GAUGES = [['number', 'Number', 'Rakam'], ['boldItalic', 'Bold italic', 'Kalın italik'], ['thinLine', 'Thin line', 'İnce çizgi'], ['card', 'Glass card', 'Cam kart'],
  ['pill', 'Pill', 'Hap'], ['dial', 'Dial', 'Kadran'], ['ring', 'Ring', 'Halka'], ['arc', 'Arc', 'Yay'], ['speedometer', 'Speedometer', 'Hız göstergesi'], ['bar', 'Bar', 'Çubuk'],
  ['graph', 'Live graph', 'Canlı grafik'], ['zones', 'Zone bar', 'Bölge çubuğu'], ['histogram', 'Time in zones', 'Bölgelerde süre'], ['chip', 'Chip', 'Etiket'],
  ['wedge', 'Wedge', 'Kama'], ['gainLoss', 'Gain and loss', 'Tırmanış ve iniş'], ['wkg', 'W/kg', 'W/kg'], ['progress', 'Ride progress', 'Sürüş ilerlemesi']];
/** gauges that make sense for a number */
export const gaugesFor = f => GAUGES.map(g => g[0]).filter(g => {
  switch (g) {
    case 'zones': case 'histogram': return f === 'hr' || f === 'power';
    case 'wedge': return f === 'grade';
    case 'gainLoss': return f === 'elev';
    case 'wkg': return f === 'power';
    case 'progress': return f === 'dist';
    case 'graph': return f !== 'time' && f !== 'dist';
    case 'dial': case 'ring': case 'arc': case 'speedometer': case 'bar': return f !== 'time';
    default: return true;
  }
});

// the phone app's presets: for cycling power and cadence come first among the small numbers (Pro)
const PRESETS = {
  cycling: { big: ['hr', 'speed'], small: ['dist', 'power', 'cad', 'grade', 'elev', 'time'] },
  running: { big: ['hr', 'pace'], small: ['dist', 'elev', 'cad', 'time', 'grade', 'temp'] },
  walking: { big: ['hr', 'dist'], small: ['pace', 'elev', 'grade', 'time', 'temp'] },
  skiing: { big: ['speed', 'hr'], small: ['elev', 'grade', 'dist', 'time', 'temp'] },
  other: { big: ['hr', 'speed'], small: ['dist', 'elev', 'time'] },
};
const avail = (has, f) => !F[f].needs || !!has[F[f].needs];
export function proPreset(sport, has) {
  const p = PRESETS[sport] || PRESETS.other;
  let big = p.big.filter(f => avail(has, f));
  if (!big.length) big = ['speed'];
  big = big.slice(0, 2);
  return { sport, big, small: p.small.filter(f => avail(has, f) && !big.includes(f)) };
}

/** Pro default (the phone app's): Twin arcs at the bottom, sport's usual numbers, map and climb profile on */
export const DEFAULT_PREFS = { look: 'arcs', place: 'bottom', show: {}, gauges: {}, map: true, mapLook: 'auto', profile: true, graph: false };
export const shows = (p, f, preset) => p.show[f] ?? (preset.big.includes(f) || preset.small.includes(f));

/** the ride's style with these choices applied: at most 2 big and 4 small numbers, only numbers the ride has */
export function applyPrefs(p, preset, has) {
  const on = f => avail(has, f) && shows(p, f, preset);
  const big = preset.big.filter(on), small = preset.small.filter(f => on(f) && !big.includes(f));
  for (const [f] of FIELDS) if (p.show[f] === true && on(f) && !big.includes(f) && !small.includes(f)) small.push(f);
  if (!big.length && small.length) big.push(small.shift());
  return { ...preset, big: big.slice(0, 2), small: [...big.slice(2), ...small].slice(0, 4), map: p.map, profile: p.profile,
    gauge: p.look, place: p.place, graph: !!p.graph, gauges: p.gauges, mapLook: p.mapLook, riderKg: Math.max(30, (p.totalKg || 85) - 9) }; // the rider without the bike (about 9 kg), for W/kg
}

export const gaugeFor = (style, f, big) => style.gauge === 'custom' ? (style.gauges[f] || (big ? 'dial' : 'pill'))
  : style.gauge === 'dial' ? 'dial' : style.gauge === 'minimal' ? 'pill' : 'number';

/** fonts for the Pro looks (the phone app uses a plain sans: Inter on the web) */
export async function loadLookFonts() {
  try { await Promise.all(['300', '400', '600', '700', '800', '900'].map(w => document.fonts.load(`${w} 40px Inter`))); } catch {}
}

// ---------------------------------------------------------------- the overlay
/** Same interface as the web Overlay (draw, bandRect, drawTitle), so preview and render use it as is. */
export class ProOverlay {
  constructor(ride, L, { maxHr = 185, title = '', tzHours = 0, prefs = DEFAULT_PREFS, sport, place } = {}) {
    sport = sport || detectSport(ride.type);
    this.ride = ride; this.L = L; this.maxHr = maxHr;
    this.style = applyPrefs(prefs, proPreset(sport, ride.has), ride.has);
    this.cadMul = ride.has.cad ? cadenceMultiplier(sport, ride.d.cad) : 1;
    const s = this.style;
    // Classic at the bottom: the web app's own band (it can be moved and resized on the preview)
    this.web = new Overlay(ride, L, { maxHr, title, tzHours, place: s.gauge === 'classic' && s.place === 'bottom' ? place : { x: 0, y: 0, s: 1 },
      style: { sport, big: s.big, small: s.small, map: s.map, profile: s.profile } });
    this.classic = s.gauge === 'classic' && s.place === 'bottom';
    this.n = ride.n; this.d = ride.d;
    this.ranges = {};
  }

  bandRect() { return this.classic ? this.web.bandRect() : [-1, -1, 0, 0]; }
  drawTitle(g, summary, alpha) { this.web.drawTitle(g, summary, alpha); }

  draw(g, t, label) {
    if (this.classic) return this.web.draw(g, t, label);
    const v = this.ride.at(t);
    v.index = v.idx;
    this.g = g; this.w = this.L.W; this.h = this.L.H;
    beginStats(t);
    g.save();
    switch (this.style.gauge) {
      case 'arcs': this.paintArcs(v); break;
      case 'line': this.paintLine(v); break;
      case 'cards': this.paintCards(v); break;
      case 'bold': this.paintBold(v); break;
      case 'ribbon': this.paintRibbon(v); break;
      case 'cockpit': this.paintCockpit(v); break;
      case 'broadcast': this.paintBroadcast(v); break;
      default: this.paintTiles(v);
    }
    g.restore();
    endStats();
  }

  // ---------- helpers ----------
  get unit() { return Math.min(this.w, (this.h * 16) / 9) / 100; }
  get dd() { return this.unit * (this.h > this.w ? 1 : 0.62); }
  has(ch) { return !!this.ride.has[ch]; }

  /** a laid-out text: width, height (= size) and paint(x, y) with (x, y) its top left, like Flutter's TextPainter */
  lay(s, size, col, weight, { italic = false, spacing = 0 } = {}) {
    const g = this.g;
    const f = `${italic ? 'italic ' : ''}${weight} ${size}px ${FONT}`;
    g.font = f; g.letterSpacing = `${spacing}px`;
    const width = g.measureText(s).width;
    g.letterSpacing = '0px';
    return {
      width, height: size,
      paint: (x, y) => {
        g.save(); g.font = f; g.letterSpacing = `${spacing}px`; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
        const bright = glare(g, x, y, width, size);
        halo(g, s, x, y + size * 0.8, size, bright);
        if (bright > 0.3 && col === W70) col = WHITE; // see-through white is lost on a bright sky
        g.shadowColor = 'rgba(0,0,0,.53)'; g.shadowBlur = Math.max(2, size * 0.06); g.shadowOffsetY = Math.max(1, size * 0.02);
        g.fillStyle = col; g.fillText(s, x, y + size * 0.8); g.restore();
      },
    };
  }
  fieldText(f, v) {
    const n = (x, d = 0) => (fin(x) ? x.toFixed(d) : '--');
    switch (f) {
      case 'hr': return [n(v.hr), 'BPM'];
      case 'speed': return [n(units.speed(v.speed)), units.speedUnit.toUpperCase()];
      case 'pace': return [fmtPace(units.speed(v.speed)), `/${units.distUnit.toUpperCase()}`];
      case 'dist': return [n(units.dist(v.dist / 1000), 2), units.distUnit.toUpperCase()];
      case 'elev': return [n(units.height(v.ele)), units.heightUnit.toUpperCase()];
      case 'grade': return [fin(v.grade) && Math.abs(v.grade) >= 0.5 ? `${v.grade > 0 ? '+' : ''}${v.grade.toFixed(0)}` : '0', '%'];
      case 'time': { const s = Math.max(0, Math.floor(v.t - this.ride.t0)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60, two = x => String(x).padStart(2, '0');
        return [h ? `${h}:${two(m)}:${two(r)}` : `${two(m)}:${two(r)}`, '']; }
      case 'power': return [n(v.power), this.ride.powerEstimated ? 'W EST.' : 'W'];
      case 'cad': return [n(fin(v.cad) ? v.cad * this.cadMul : NaN), this.cadMul > 1 ? 'SPM' : 'RPM'];
      case 'temp': return [n(v.temp), '°C'];
    }
    return ['', ''];
  }
  rect(x, y, w, h, col) { this.g.fillStyle = col; this.g.fillRect(x, y, w, h); }
  rrect(x, y, w, h, r, col, stroke = 0) {
    const g = this.g; g.beginPath(); g.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.max(0, Math.min(r, w / 2, h / 2)));
    if (stroke) { g.strokeStyle = col; g.lineWidth = stroke; g.stroke(); } else { g.fillStyle = col; g.fill(); }
  }
  circle(x, y, r, col, stroke = 0) {
    const g = this.g; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    if (stroke) { g.strokeStyle = col; g.lineWidth = stroke; g.stroke(); } else { g.fillStyle = col; g.fill(); }
  }
  arc(cx, cy, r, start, sweep, col, width) {
    const g = this.g; g.beginPath(); g.arc(cx, cy, Math.max(0, r), start, start + sweep);
    g.strokeStyle = col; g.lineWidth = width; g.lineCap = 'round'; g.stroke();
  }
  line(x0, y0, x1, y1, col, width) { const g = this.g; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.strokeStyle = col; g.lineWidth = width; g.lineCap = 'butt'; g.stroke(); }
  /** a soft dark band behind numbers at the top, only as strong as the sky is bright */
  topShade(strength, y1) {
    if (strength <= 0.02) return;
    const g = this.g, gr = g.createLinearGradient(0, 0, 0, y1);
    gr.addColorStop(0, `rgba(0,0,0,${0.34 * strength})`); gr.addColorStop(0.55, `rgba(0,0,0,${0.25 * strength})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, this.w, y1);
  }
  shade(share) {
    const { g, w, h } = this, y = h * (1 - share), gr = g.createLinearGradient(0, y, 0, h);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.6)'); g.fillStyle = gr; g.fillRect(0, y, w, h * share);
  }
  heart(cx, cy, s, col) {
    const g = this.g; g.beginPath(); g.moveTo(cx, cy + s * 0.9);
    g.bezierCurveTo(cx - s * 1.6, cy - s * 0.1, cx - s * 0.7, cy - s * 1.3, cx, cy - s * 0.45);
    g.bezierCurveTo(cx + s * 0.7, cy - s * 1.3, cx + s * 1.6, cy - s * 0.1, cx, cy + s * 0.9);
    g.fillStyle = col; g.fill();
  }

  /** numbers to draw (big first), only those the ride has; speed or pace leads */
  get fields() {
    const out = [...this.style.big, ...this.style.small].filter(f => avail(this.ride.has, f));
    const hero = out.find(f => f === 'speed' || f === 'pace');
    if (hero && out[0] !== hero) { out.splice(out.indexOf(hero), 1); out.unshift(hero); }
    return out;
  }
  static nameOf(f) { return { hr: 'HEART', dist: 'DIST', elev: 'ELEV', grade: 'SLOPE', cad: 'CAD' }[f] || F[f].short; }
  first(f) { return F[f].label.split(' ')[0].toUpperCase(); }
  progress(v) { return Math.min(1, Math.max(0, v.index / Math.max(this.n - 1, 1))); }
  valueColor(f, v) { return f === 'hr' && this.has('hr') ? hrZone(v.hr, this.maxHr)[0] : f === 'power' ? '#ffb27a' : WHITE; }
  series(f) { const d = this.d; return { hr: d.hr, speed: d.speed, pace: d.speed, elev: d.ele, grade: d.grade, power: d.power, cad: d.cad, temp: d.temp }[f] || null; }
  gradeText(v) { return !fin(v.grade) ? '-- %' : `${v.grade >= 0 ? '+' : '-'}${Math.abs(v.grade).toFixed(1)}%`; }

  get ftp() {
    if (this._ftp != null) return this._ftp;
    const p = this.d.power, n = p.length, win = Math.min(1200, n);
    if (!win) return (this._ftp = 200);
    let sum = 0, best = 0;
    for (let i = 0; i < n; i++) {
      sum += fin(p[i]) ? p[i] : 0;
      if (i >= win) sum -= fin(p[i - win]) ? p[i - win] : 0;
      if (i >= win - 1) best = Math.max(best, sum / win);
    }
    return (this._ftp = Math.max(100, best * 0.95));
  }
  zonesOf(f) { return f === 'hr' ? ZONES.map(z => [z[0], z[1]]) : POWER_ZONES; }
  zoneIndex(f, x) {
    const zs = this.zonesOf(f), r = x / (f === 'hr' ? Math.max(this.maxHr, 1) : this.ftp);
    for (let i = 0; i < zs.length; i++) if (r < zs[i][0]) return i;
    return zs.length - 1;
  }
  timeInZones(f, v) {
    const a = this.series(f), counts = new Array(this.zonesOf(f).length).fill(0);
    const end = Math.min(a.length - 1, Math.max(0, Math.round(v.index)));
    let total = 0;
    for (let i = 0; i <= end; i++) {
      if (!fin(a[i]) || (f === 'power' && a[i] <= 0)) continue;
      counts[this.zoneIndex(f, a[i])]++; total++;
    }
    return counts.map(c => (total ? c / total : 0));
  }
  gainLoss(v) {
    if (!this._gain) {
      const e = this.d.ele, g = new Float64Array(e.length), l = new Float64Array(e.length);
      let ref = null, up = 0, down = 0;
      for (let i = 0; i < e.length; i++) {
        if (fin(e[i])) {
          if (ref == null) ref = e[i];
          const dz = e[i] - ref;
          if (dz >= 1) { up += dz; ref = e[i]; } else if (dz <= -1) { down -= dz; ref = e[i]; }
        }
        g[i] = up; l[i] = down;
      }
      this._gain = g; this._loss = l;
    }
    const i = Math.min(this._gain.length - 1, Math.max(0, Math.round(v.index)));
    return [this._gain[i], this._loss[i]];
  }
  fraction(f, v) {
    const x = (a, now) => {
      if (!this.ranges[f]) {
        let lo = Infinity, hi = -Infinity;
        for (const e of a) if (fin(e)) { lo = Math.min(lo, e); hi = Math.max(hi, e); }
        this.ranges[f] = lo === Infinity ? [0, 1] : [lo, hi];
      }
      const [lo, hi] = this.ranges[f];
      return !fin(now) || hi <= lo ? 0 : Math.min(1, Math.max(0, (now - lo) / (hi - lo)));
    };
    const c = (q) => Math.min(1, Math.max(0, q));
    switch (f) {
      case 'hr': return fin(v.hr) ? c(v.hr / Math.max(this.maxHr, 1)) : 0;
      case 'speed': case 'pace': return x(this.d.speed, v.speed);
      case 'dist': return c(v.dist / Math.max(this.d.dist[this.n - 1], 1));
      case 'elev': return this.has('ele') ? x(this.d.ele, v.ele) : 0;
      case 'grade': return fin(v.grade) ? c(Math.abs(v.grade) / 15) : 0;
      case 'time': return c((v.t - this.ride.t0) / Math.max(this.ride.t1 - this.ride.t0, 1));
      case 'power': return x(this.d.power, v.power);
      case 'cad': return x(this.d.cad, v.cad);
      case 'temp': return x(this.d.temp, v.temp);
    }
    return 0;
  }

  // ---------- map and climb profile ----------
  get mapLook() {
    const s = this.style;
    if (s.mapLook !== 'auto') return s.mapLook;
    return { line: 'circle', broadcast: 'circle', bold: 'whiteLine', cards: 'card', arcs: 'noBox', ribbon: 'noBox', cockpit: 'noBox' }[s.gauge] || 'box';
  }
  routePoints(bx, by, bw, bh) {
    const key = `${bx},${by},${bw},${bh}`;
    if (this._rk === key) return this._rp;
    const { lat, lon } = this.d, n = lat.length;
    let la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
    for (let i = 0; i < n; i++) { if (!fin(lat[i])) continue; la0 = Math.min(la0, lat[i]); la1 = Math.max(la1, lat[i]); lo0 = Math.min(lo0, lon[i]); lo1 = Math.max(lo1, lon[i]); }
    let out = [];
    if (la0 !== Infinity) {
      const k = Math.cos(((la0 + la1) / 2) * Math.PI / 180), sx = (lo1 - lo0) * k, sy = la1 - la0;
      const sc = Math.min(bw / Math.max(sx, 1e-9), bh / Math.max(sy, 1e-9));
      const ox = bx + (bw - sx * sc) / 2, oy = by + (bh - sy * sc) / 2, step = Math.max(1, Math.floor(n / 400));
      for (let i = 0; i < n; i += step) if (fin(lat[i])) out.push([ox + (lon[i] - lo0) * k * sc, oy + (la1 - lat[i]) * sc]);
    }
    this._rk = key; this._rp = out;
    return out;
  }
  map(x, y, w, hh, idx, u) {
    const look = this.mapLook, g = this.g;
    let box;
    if (look === 'circle') {
      this.circle(x + w / 2, y + hh / 2, w / 2, 'rgba(0,0,0,.53)');
      this.circle(x + w / 2, y + hh / 2, w / 2, 'rgba(255,255,255,.4)', 0.15 * u);
      box = [x + w * 0.19, y + hh * 0.19, w * 0.62, hh * 0.62];
    } else if (look === 'card') {
      this.rrect(x, y, w, hh, w * 0.12, 'rgba(48,48,48,.47)');
      this.rrect(x, y, w, hh, w * 0.12, 'rgba(255,255,255,.2)', 0.15 * u);
      box = [x + w * 0.15, y + hh * 0.15, w * 0.7, hh * 0.7];
    } else if (look === 'noBox' || look === 'whiteLine' || look === 'trail') {
      box = [x + 0.5 * u, y + 0.5 * u, w - u, hh - u];
    } else {
      this.rrect(x, y, w, hh, 1.5 * u, 'rgba(0,0,0,.4)');
      box = [x + 1.5 * u, y + 1.5 * u, w - 3 * u, hh - 3 * u];
    }
    const pts = this.routePoints(...box);
    if (!pts.length) return;
    const k = Math.min(pts.length - 1, Math.max(0, Math.round((idx / Math.max(this.n - 1, 1)) * (pts.length - 1))));
    const path = (from, to, col, width) => {
      g.beginPath(); g.moveTo(...pts[from]); for (let i = from + 1; i <= to; i++) g.lineTo(...pts[i]);
      g.strokeStyle = col; g.lineWidth = width * u; g.lineCap = g.lineJoin = 'round'; g.stroke();
    };
    const open = look === 'noBox' || look === 'whiteLine' || look === 'trail';
    if (open) path(0, pts.length - 1, 'rgba(0,0,0,.47)', 0.9);
    if (look === 'whiteLine') path(0, pts.length - 1, WHITE, 0.45);
    else if (look === 'trail') { path(0, pts.length - 1, 'rgba(255,255,255,.53)', 0.4); if (k > 0) path(0, k, ORANGE, 0.55); }
    else path(0, pts.length - 1, ORANGE, open ? 0.45 : 0.35);
    this.circle(pts[k][0], pts[k][1], 0.8 * u, WHITE);
    this.circle(pts[k][0], pts[k][1], 0.8 * u, look === 'whiteLine' ? 'rgba(0,0,0,.67)' : ORANGE, 0.3 * u);
  }
  profile(x, y, w, hh, idx) {
    const e = this.d.ele, n = e.length, g = this.g;
    let lo = Infinity, hi = -Infinity;
    for (const z of e) if (fin(z)) { lo = Math.min(lo, z); hi = Math.max(hi, z); }
    const span = Math.max(hi - lo, 1), steps = 120;
    const build = upTo => {
      g.beginPath(); g.moveTo(x, y + hh);
      for (let k = 0; k <= upTo; k++) { const z = e[Math.round((k * (n - 1)) / steps)]; g.lineTo(x + (w * k) / steps, y + hh - (hh * ((fin(z) ? z : lo) - lo)) / span); }
      g.lineTo(x + (w * upTo) / steps, y + hh); g.closePath();
    };
    build(steps); g.fillStyle = 'rgba(255,255,255,.33)'; g.fill();
    const done = Math.min(steps, Math.max(0, Math.round((idx / Math.max(n - 1, 1)) * steps)));
    build(done); g.fillStyle = hex(ORANGE, 0.85); g.fill();
  }

  // ---------- Minimal line ----------
  paintLine(v) {
    const { w, h } = this, d = this.dd, fields = this.fields;
    this.shade(0.4);
    const m = 5 * d;
    let y = h - 4 * d;
    const rest = fields.slice(1, 1 + (h > w ? 3 : 4));
    if (rest.length) {
      let x = m, rowH = 0;
      for (const f of rest) {
        const [val, un] = this.fieldText(f, v);
        const lp = this.lay(ProOverlay.nameOf(f), 1.6 * d, W70, 600, { spacing: 0.3 * d });
        const vp = this.lay(val, 5.4 * d, this.valueColor(f, v), 400);
        const up = this.lay(un.toLowerCase(), 2.2 * d, WHITE, 400);
        vp.paint(x, y - vp.height); up.paint(x + vp.width + 0.6 * d, y - up.height - 0.3 * d);
        lp.paint(x, y - vp.height - d - lp.height);
        rowH = Math.max(rowH, vp.height + d + lp.height);
        x += Math.max(lp.width, vp.width + 0.6 * d + up.width) + 4.5 * d;
      }
      y -= rowH + 2.4 * d;
    }
    const lw = 39 * d;
    this.rect(m, y, lw, 0.22 * d, 'rgba(255,255,255,.53)');
    this.rect(m, y - 0.04 * d, lw * this.progress(v), 0.3 * d, ORANGE);
    y -= 2.4 * d;
    if (fields.length) {
      const f = fields[0], [val, un] = this.fieldText(f, v);
      const vp = this.lay(val, 15 * d, WHITE, 300), up = this.lay(un, 2.6 * d, WHITE, 700, { spacing: 0.2 * d });
      vp.paint(m - 0.6 * d, y - vp.height); up.paint(m + vp.width + 1.2 * d, y - up.height - 0.4 * d);
      const lp = this.lay(F[f].label.toUpperCase(), 2 * d, WHITE, 700, { spacing: 0.5 * d });
      lp.paint(m, y - vp.height - 1.6 * d - lp.height);
    }
    if (this.style.map) { const ms = 27 * d; this.map(w - 5 * d - ms, h - 7 * d - ms, ms, ms, v.index, d); }
  }

  // ---------- Glass cards ----------
  paintCards(v) {
    const { w, h } = this, d = this.dd * 0.7, fields = this.fields; // smaller than the phone app's (Prof, 19 Dec 2026)
    this.shade(0.3);
    const m = 4.5 * d, gap = 2.2 * d, panelW = h > w ? Math.min(w - 2 * m, 92 * d) : Math.min(w * 0.42, 100 * d);
    const card = (x, y, cw, ch) => { this.rrect(x, y, cw, ch, 2.6 * d, 'rgba(32,32,32,.63)'); this.rrect(x, y, cw, ch, 2.6 * d, 'rgba(255,255,255,.13)', 0.15 * d); };
    let bottom = h - 3 * d;
    const small = fields.slice(2, 6);
    if (small.length) {
      const ch = 15 * d, cw = (panelW - gap * (small.length - 1)) / small.length;
      small.forEach((f, i) => {
        const x = m + i * (cw + gap), y = bottom - ch;
        card(x, y, cw, ch);
        const [val, un] = this.fieldText(f, v);
        this.lay(this.first(f), 1.7 * d, WHITE, 600, { spacing: 0.2 * d }).paint(x + 2.4 * d, y + 2.4 * d);
        let vp = this.lay(val, 6.4 * d, this.valueColor(f, v), 800);
        const up = this.lay(un.toLowerCase(), 2.4 * d, WHITE, 700), room = cw - 4.8 * d - up.width - 0.6 * d;
        if (vp.width > room && room > 0) vp = this.lay(val, (6.4 * d * room) / vp.width, this.valueColor(f, v), 800);
        vp.paint(x + 2.4 * d, y + ch - 2.4 * d - vp.height);
        up.paint(x + 2.4 * d + vp.width + 0.6 * d, y + ch - 2.6 * d - up.height);
      });
      bottom -= ch + gap;
    }
    if (fields.length) {
      const bh = 26 * d, x = m, y = bottom - bh, f = fields[0], [val, un] = this.fieldText(f, v);
      card(x, y, panelW, bh);
      this.lay(F[f].label.toUpperCase(), 2.2 * d, WHITE, 600, { spacing: 0.3 * d }).paint(x + 3.4 * d, y + 3.4 * d);
      const vp = this.lay(val, 16 * d, WHITE, 900, { italic: true });
      vp.paint(x + 3.4 * d, y + bh - 2.6 * d - vp.height);
      const up = this.lay(un, 3 * d, WHITE, 700);
      up.paint(x + 3.4 * d + vp.width + 2 * d, y + bh - 6 * d - up.height);
      if (fields.length > 1) {
        const g2 = fields[1], [gv, gu] = this.fieldText(g2, v);
        const gl = this.lay(this.first(g2), 1.9 * d, WHITE, 600, { spacing: 0.3 * d });
        const gp = this.lay(gv, 6.6 * d, this.valueColor(g2, v), 800), gup = this.lay(gu.toLowerCase(), 2.4 * d, WHITE, 700);
        const rx = x + panelW - 3.4 * d;
        gup.paint(rx - gup.width, y + bh - 6.2 * d - gup.height);
        gp.paint(rx - gup.width - 0.6 * d - gp.width, y + bh - 5.6 * d - gp.height);
        gl.paint(rx - gl.width, y + bh - 5.6 * d - gp.height - 1.4 * d - gl.height);
      }
      bottom -= bh + gap;
    }
    if (this.style.map) { const ms = 26 * d; this.map(m + panelW - ms, bottom - ms, ms, ms, v.index, d); }
  }

  // ---------- Bold sport ----------
  paintBold(v) {
    const { w, h, g } = this, d = this.dd * 0.75, fields = this.fields; // smaller than the phone app's (Prof, 19 Dec 2026)
    this.shade(0.35);
    const bandH = 30 * d, bandTop = h - 9 * d - bandH;
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(17,17,17,.67)'); gr.addColorStop(0.5, 'rgba(17,17,17,.4)'); gr.addColorStop(1, 'rgba(17,17,17,0)');
    g.fillStyle = gr; g.fillRect(0, bandTop, w, bandH);
    this.rect(0, bandTop, 1.4 * d, bandH, ORANGE);
    if (fields.length) {
      const f = fields[0], [val, un] = this.fieldText(f, v), dot = val.indexOf('.');
      const whole = dot < 0 ? val : val.slice(0, dot), frac = dot < 0 ? '' : val.slice(dot);
      const wp = this.lay(whole, 23 * d, WHITE, 900, { italic: true }), x0 = 5.5 * d, base = bandTop + bandH - 3 * d;
      wp.paint(x0, base - wp.height);
      const fp = this.lay(frac, 9 * d, WHITE, 800, { italic: true }), up = this.lay(un, 3.4 * d, ORANGE, 700), fx = x0 + wp.width + 0.6 * d;
      if (frac) fp.paint(fx, base - wp.height * 0.72);
      up.paint(fx, base - wp.height * 0.72 + (frac ? fp.height : 0) + 0.6 * d);
    }
    const rest = fields.slice(1, 5), rx = w - 4 * d;
    let y = bandTop + bandH - d;
    for (const f of [...rest].reverse()) {
      const [val, un] = this.fieldText(f, v);
      const up = this.lay(un, 2 * d, WHITE, 600, { spacing: 0.2 * d }), vp = this.lay(val, 7 * d, this.valueColor(f, v), 800, { italic: true });
      const lp = this.lay(ProOverlay.nameOf(f), 2 * d, WHITE, 600, { spacing: 0.25 * d }), ux = rx - Math.max(up.width, 4.5 * d);
      up.paint(ux, y - up.height - 0.6 * d); vp.paint(ux - 0.8 * d - vp.width, y - vp.height);
      lp.paint(ux - 0.8 * d - vp.width - 1.2 * d - lp.width, y - lp.height - 0.6 * d);
      y -= vp.height + 2.2 * d;
    }
    const pw = Math.min(48 * d, w * 0.5), py = bandTop + bandH + 2 * d, ph = 1.3 * d, p = this.progress(v);
    this.rrect(5.5 * d, py, pw, ph, ph / 2, 'rgba(255,255,255,.33)');
    if (p > 0) this.rrect(5.5 * d, py, Math.max(pw * p, ph), ph, ph / 2, ORANGE);
    this.lay(`RIDE PROGRESS · ${Math.round(p * 100)}%`, 1.8 * d, WHITE, 600, { spacing: 0.25 * d }).paint(5.5 * d, py + ph + 1.2 * d);
    if (this.style.map) { const ms = 22 * d, top = Math.min(y, bandTop) - 2 * d - ms; this.map(rx - ms, top, ms, ms, v.index, d); }
  }

  // ---------- graphs, zones, chips ----------
  graphLine(x, y, w, hh, f, v, col, seconds = 120) {
    const a = this.series(f), g = this.g;
    if (!a || !a.length) return;
    const end = Math.min(a.length - 1, Math.max(0, Math.round(v.index))), start = Math.max(0, end - seconds);
    let lo = Infinity, hi = -Infinity;
    for (let i = start; i <= end; i++) if (fin(a[i])) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); }
    if (lo === Infinity) return;
    if (hi - lo < 1e-6) hi = lo + 1;
    const pts = [];
    for (let i = start; i <= end; i++) if (fin(a[i])) pts.push([x + (w * (i - start)) / Math.max(seconds, 1), y + hh - (hh * (a[i] - lo)) / (hi - lo)]);
    if (!pts.length) return;
    const last = pts[pts.length - 1];
    g.beginPath(); g.moveTo(...pts[0]); for (const p of pts) g.lineTo(...p); g.lineTo(last[0], y + hh); g.lineTo(x, y + hh); g.closePath();
    g.fillStyle = hex(col, 0.25); g.fill();
    g.beginPath(); g.moveTo(...pts[0]); for (const p of pts) g.lineTo(...p);
    g.strokeStyle = col; g.lineWidth = hh * 0.035; g.lineJoin = 'round'; g.stroke();
    this.circle(last[0], last[1], hh * 0.06, WHITE);
  }
  zoneBars(x, y, w, hh, f, v, labels = true) {
    const shares = this.timeInZones(f, v), zs = this.zonesOf(f), top = Math.max(...shares);
    const lh = labels ? hh * 0.18 : 0, bw = w / zs.length;
    zs.forEach((z, i) => {
      const hgt = Math.max(top === 0 ? 0 : ((hh - lh * 1.3) * shares[i]) / top, hh * 0.04);
      const bx = x + i * bw + bw * 0.08, by = y + hh - lh * 1.3 - hgt;
      const g = this.g; g.beginPath(); g.roundRect(bx, by, bw * 0.84, hgt, [bw * 0.08, bw * 0.08, 0, 0]); g.fillStyle = z[1]; g.fill();
      if (labels) { const tp = this.lay(`Z${i + 1}`, lh * 0.8, WHITE, 600); tp.paint(bx + bw * 0.42 - tp.width / 2, y + hh - lh); }
    });
  }
  chipAt(cx, cy, s, d) {
    const tp = this.lay(s, 2.6 * d, WHITE, 800), cw = tp.width + 3.6 * d, ch = tp.height + 1.8 * d;
    this.rrect(cx - cw / 2, cy - ch / 2, cw, ch, ch / 2, ORANGE);
    tp.paint(cx - cw / 2 + 1.8 * d, cy - ch / 2 + 0.9 * d);
  }

  // ---------- Elevation ribbon ----------
  paintRibbon(v) {
    const { w, h, g } = this, d = this.dd, fields = this.fields;
    this.shade(0.45);
    const m = 4.5 * d, base = h - 6 * d;
    let rowTop = base;
    if (fields.length) {
      const f = fields[0], [val, un] = this.fieldText(f, v);
      const vp = this.lay(val, 11 * d, WHITE, 800), up = this.lay(un, 1.9 * d, WHITE, 600, { spacing: 0.2 * d });
      vp.paint(m, base - vp.height); up.paint(m, base + 0.6 * d);
      rowTop = base - vp.height;
      const rest = fields.slice(1, 4), x0 = m + vp.width + 6 * d, colW = (w - m - x0) / Math.max(rest.length, 1);
      rest.forEach((g2, i) => {
        const [gv, gu] = this.fieldText(g2, v), gp = this.lay(gv, 7 * d, this.valueColor(g2, v), 800);
        const label = !gu ? F[g2].short : g2 === 'elev' ? `${gu} ELEV` : g2 === 'power' && !this.ride.powerEstimated ? 'WATTS' : gu;
        const lp = this.lay(label, 1.9 * d, WHITE, 600, { spacing: 0.2 * d });
        const cx = x0 + colW * (i + 0.5), right = i === rest.length - 1;
        gp.paint(right ? w - m - gp.width : cx - gp.width / 2, base - gp.height);
        lp.paint(right ? w - m - lp.width : cx - lp.width / 2, base + 0.6 * d);
      });
    }
    const markY = rowTop - 3.4 * d, small = 1.8 * d;
    this.lay(`0 ${units.distUnit.toUpperCase()}`, small, WHITE, 600, { spacing: 0.2 * d }).paint(m, markY);
    const total = this.lay(`${Math.round(units.dist(this.d.dist[this.n - 1] / 1000))} ${units.distUnit.toUpperCase()}`, small, WHITE, 600, { spacing: 0.2 * d });
    total.paint(w - m - total.width, markY);
    const hasEle = this.has('ele');
    if (hasEle) { const gain = this.lay(`+${Math.round(units.height(this.gainLoss(v)[0]))} ${units.heightUnit.toUpperCase()} CLIMBED`, small, WHITE, 600, { spacing: 0.2 * d }); gain.paint((w - gain.width) / 2, markY); }
    const rh = 12 * d, rx = m, ry = markY - 1.6 * d - rh, rw = w - 2 * m, frac = this.progress(v);
    if (hasEle) {
      const e = this.d.ele, n = e.length;
      let lo = Infinity, hi = -Infinity;
      for (const z of e) if (fin(z)) { lo = Math.min(lo, z); hi = Math.max(hi, z); }
      const span = Math.max(hi - lo, 1), steps = 160;
      const yAt = k => { const z = e[Math.round((k * (n - 1)) / steps)]; return ry + rh - (rh * 0.9 * ((fin(z) ? z : lo) - lo)) / span; };
      const done = Math.round(frac * steps);
      g.beginPath(); g.moveTo(rx, ry + rh);
      for (let k = 0; k <= done; k++) g.lineTo(rx + (rw * k) / steps, yAt(k));
      g.lineTo(rx + (rw * done) / steps, ry + rh); g.closePath();
      const gr = g.createLinearGradient(0, ry, 0, ry + rh); gr.addColorStop(0, hex(ORANGE, 0.85)); gr.addColorStop(1, hex(ORANGE, 0.15));
      g.fillStyle = gr; g.fill();
      g.beginPath(); g.moveTo(rx, yAt(0)); for (let k = 1; k <= steps; k++) g.lineTo(rx + (rw * k) / steps, yAt(k));
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 0.3 * d; g.lineJoin = 'round'; g.stroke();
      const dx = rx + (rw * done) / steps, dy = yAt(done);
      for (let y = dy + 1.2 * d; y < ry + rh; y += 1.2 * d) this.line(dx, y, dx, Math.min(y + 0.6 * d, ry + rh), WHITE, 0.2 * d);
      this.circle(dx, dy, 1.1 * d, WHITE); this.circle(dx, dy, 1.1 * d, ORANGE, 0.4 * d);
      if (fin(v.grade)) this.chipAt(Math.min(rx + rw - 7 * d, Math.max(rx + 7 * d, dx)), dy - 6.5 * d, this.gradeText(v), d);
    } else {
      this.rrect(rx, ry + rh - 1.2 * d, rw, 1.2 * d, 0.6 * d, 'rgba(255,255,255,.33)');
      this.rrect(rx, ry + rh - 1.2 * d, rw * frac, 1.2 * d, 0.6 * d, ORANGE);
    }
    if (this.style.map) { const ms = 20 * d; this.map(w - m - ms, ry - 10 * d - ms, ms, ms, v.index, d); }
  }

  // ---------- Cockpit dial ----------
  ringGauge(cx, cy, radius, f, v, col, d) {
    const [val, un] = this.fieldText(f, v);
    this.circle(cx, cy, radius, 'rgba(26,26,26,.8)');
    const rr = radius - 0.9 * d;
    this.arc(cx, cy, rr, 0, Math.PI * 2, 'rgba(255,255,255,.13)', 1.5 * d);
    const frac = this.fraction(f, v);
    if (frac > 0) this.arc(cx, cy, rr, Math.PI * 0.6, Math.PI * 2 * 0.85 * frac, col, 1.5 * d);
    const vp = this.lay(val, radius * 0.62, WHITE, 800); vp.paint(cx - vp.width / 2, cy - vp.height * 0.62);
    const up = this.lay(un || F[f].short, radius * 0.17, WHITE, 600); up.paint(cx - up.width / 2, cy + radius * 0.3);
  }
  paintCockpit(v) {
    const { w, h } = this, d = this.dd * 0.75, fields = this.fields; // smaller than the phone app's (Prof, 19 Dec 2026)
    this.shade(0.4);
    const big = h > w ? 30 * d : 27 * d, cx = w / 2, cy = h - 7 * d - big;
    this.circle(cx, cy, big, 'rgba(26,26,26,.67)');
    const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
    for (let i = 0; i <= 28; i++) {
      const a = start + (sweep * i) / 28, major = i % 4 === 0, c = Math.cos(a), s = Math.sin(a), ri = big * (major ? 0.84 : 0.88);
      this.line(cx + c * ri, cy + s * ri, cx + c * big * 0.94, cy + s * big * 0.94, major ? WHITE : W70, (major ? 0.45 : 0.25) * d);
    }
    const main = fields[0] || null;
    this.arc(cx, cy, big * 0.7, start, sweep, 'rgba(255,255,255,.25)', 2.6 * d);
    if (main) {
      const frac = this.fraction(main, v);
      if (frac > 0) this.arc(cx, cy, big * 0.7, start, sweep * frac, ORANGE, 2.6 * d);
      const [val, un] = this.fieldText(main, v);
      const vp = this.lay(val, big * 0.46, WHITE, 800); vp.paint(cx - vp.width / 2, cy - vp.height * 0.6);
      const up = this.lay(un, big * 0.09, ORANGE, 700, { spacing: 0.2 * d }); up.paint(cx - up.width / 2, cy + vp.height * 0.45);
    }
    const has = f => fields.includes(f);
    const left = has('hr') && main !== 'hr' ? 'hr' : null, right = has('cad') ? 'cad' : has('power') ? 'power' : null;
    const bits = [];
    if (has('power') && right !== 'power') bits.push(`${this.fieldText('power', v).join(' ')}`);
    if (has('grade')) bits.push(this.gradeText(v));
    if (bits.length) { const tp = this.lay(bits.join('   '), big * 0.075, WHITE, 600); tp.paint(cx - tp.width / 2, cy + big * 0.5); }
    const rr = big * 0.36;
    if (left) this.ringGauge(cx - big * 0.98, cy + big * 0.55, rr, left, v, hrZone(v.hr, this.maxHr)[0], d);
    if (right) this.ringGauge(cx + big * 0.98, cy + big * 0.55, rr, right, v, '#ffb27a', d);
    if (this.style.map) {
      const ms = 18 * d, top = cy - big - 4 * d - ms;
      this.map(w - 4 * d - ms, top >= h * 0.1 ? top : h - 4 * d - ms, ms, ms, v.index, d);
    }
  }

  // ---------- Broadcast ----------
  paintBroadcast(v) {
    const { w, h } = this, d = this.dd, fields = this.fields;
    this.shade(0.35);
    const m = 4.5 * d, has = f => fields.includes(f);
    const gf = has('power') ? 'power' : has('hr') ? 'hr' : has('speed') || has('pace') ? 'speed' : null;
    let topEnd = h * 0.04;
    if (gf && this.style.graph) { // the live graph is an optional extra, off by default (Prof, 19 Dec 2026)
      const gw = Math.min(80 * d, w - 2 * m - (h > w ? 0 : 50 * d)), gx = (w - gw) / 2, gy = h * (h > w ? 0.1 : 0.05), gh = 15 * d;
      this.rrect(gx, gy, gw, gh, 2 * d, 'rgba(32,32,32,.4)');
      this.lay(`${this.first(gf)} · LAST 2 MIN`, 1.8 * d, WHITE, 600, { spacing: 0.25 * d }).paint(gx + 2.2 * d, gy + 2 * d);
      const [gv, gu] = this.fieldText(gf, v), now = this.lay(`${gv} ${gu.toUpperCase()}`, 1.8 * d, ORANGE, 700);
      now.paint(gx + gw - 2.2 * d - now.width, gy + 2 * d);
      this.graphLine(gx + 2.2 * d, gy + 5 * d, gw - 4.4 * d, gh - 7 * d, gf, v, ORANGE);
      topEnd = gy + gh;
    }
    let mapEnd = 0;
    if (this.style.map) { const ms = 22 * d, top = h > w ? topEnd + 3 * d : h * 0.1; this.map(w - m - ms, top, ms, ms, v.index, d); mapEnd = top + ms; }
    const la = has('speed') ? 'speed' : has('pace') ? 'pace' : null, ra = has('cad') ? 'cad' : has('hr') ? 'hr' : null;
    const ad = Math.min(28 * d, w * 0.3);
    if (la) this.arcGauge(m, h - m - ad, ad, la, v, d, false);
    if (ra) this.arcGauge(w - m - ad, h - m - ad, ad, ra, v, d, true);
    const zf = this.has('power') && has('power') ? 'power' : this.has('hr') ? 'hr' : null, zw = w - 2 * (m + ad) - 4 * d;
    if (zf && zw > 20 * d) { const zz = Math.min(zw, 52 * d); this.zoneBars((w - zz) / 2, h - m - 14 * d, zz, 14 * d, zf, v); }
    const rest = fields.filter(f => f !== la && f !== ra), half = Math.floor((rest.length + 1) / 2);
    const lists = [rest.slice(0, Math.min(half, 4)), rest.slice(half, half + 4)];
    const y0 = h > w ? Math.max(topEnd + 30 * d, h * 0.42) : h * 0.3;
    lists.forEach((list, side) => {
      let y = side === 1 ? Math.max(y0, mapEnd + 3 * d) : y0;
      for (const f of list) {
        const [val, un] = this.fieldText(f, v);
        const vp = this.lay(val, 4.6 * d, this.valueColor(f, v), 800), lp = this.lay(un || F[f].short, 1.8 * d, WHITE, 600, { spacing: 0.2 * d });
        const icon = f === 'hr' ? 3.6 * d : 0;
        if (side === 0) {
          if (icon) this.heart(m + 1.5 * d, y + vp.height / 2, 1.6 * d, hrZone(v.hr, this.maxHr)[0]);
          vp.paint(m + icon, y); lp.paint(m + icon + vp.width + d, y + vp.height - lp.height - 0.6 * d);
        } else {
          lp.paint(w - m - lp.width, y + vp.height - lp.height - 0.6 * d); vp.paint(w - m - lp.width - d - vp.width, y);
        }
        y += vp.height + 2 * d;
      }
    });
  }

  // ---------- Twin arcs (Pro default) ----------
  paintArcs(v) {
    const { w, h, g } = this, u = this.unit, shown = [...this.style.big, ...this.style.small];
    const on = f => shown.includes(f) && avail(this.ride.has, f);
    const left = on('speed') ? 'speed' : on('pace') ? 'pace' : null, right = on('cad') ? 'cad' : on('hr') ? 'hr' : null;
    const bar = on('power') ? 'power' : null;
    const rest = shown.filter(f => f !== left && f !== right && f !== bar && on(f)).slice(0, 4);
    const gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.53)');
    g.fillStyle = gr; g.fillRect(0, h * 0.6, w, h * 0.4);
    const d = Math.min(30 * u, h * 0.3), margin = 3 * u;
    if (left) this.arcGauge(margin, h - margin - d, d, left, v, u, false);
    if (right) this.arcGauge(w - margin - d, h - margin - d, d, right, v, u, true);
    const gap = w - 2 * (margin + d) - 4 * u;
    if (this.style.map && gap > 8 * u) { const m = Math.min(gap, 22 * u, d * 0.8); this.map((w - m) / 2, h - margin - m, m, m, v.index, u); }
    let y = h * (h > w ? 0.1 : 0.13);
    this.topShade(bar || rest.length ? glare(g, 0, y, Math.min(w, 76 * u), h * 0.12) : 0, y + h * 0.3);
    const k = h > w ? 1 : 0.7;
    // the top block sits on the left (Prof, 19 Dec 2026)
    g.save(); g.translate(margin, y); g.scale(k, k); g.translate(-margin, -y);
    if (bar) {
      const bw = Math.min(w - 2 * margin, 70 * u), x0 = margin;
      let hi = 0; for (const p of this.d.power) if (fin(p)) hi = Math.max(hi, p);
      hi = Math.max(100, Math.ceil(hi / 50) * 50);
      const small = 2.2 * u;
      const lp = this.lay('0 W', small, WHITE, 700), cp = this.lay(this.ride.powerEstimated ? 'Power (est.)' : 'Power', small, WHITE, 700), rp = this.lay(`${Math.round(hi)} W`, small, WHITE, 700);
      lp.paint(x0, y); cp.paint(x0 + (bw - cp.width) / 2, y); rp.paint(x0 + bw - rp.width, y);
      y += lp.height + 0.8 * u;
      const bh = 3.2 * u;
      const bright = glare(g, x0, y, bw, bh);
      if (bright) this.rrect(x0, y, bw, bh, bh / 2, `rgba(0,0,0,${0.45 * bright})`);
      this.rrect(x0, y, bw, bh, bh / 2, 'rgba(255,255,255,.25)');
      const frac = fin(v.power) ? Math.min(1, Math.max(0, v.power / hi)) : 0;
      if (frac > 0) {
        const pg = g.createLinearGradient(x0, 0, x0 + bw, 0); pg.addColorStop(0, '#ffc94d'); pg.addColorStop(0.5, ORANGE); pg.addColorStop(1, '#f0453a');
        this.rrect(x0, y, Math.max(bw * frac, bh), bh, bh / 2, pg);
      }
      y += bh + 1.2 * u;
      const [val, un] = this.fieldText('power', v), vp = this.lay(val, 7 * u, WHITE, 800), up = this.lay(un, 2.4 * u, WHITE, 700);
      const vx = x0 + bw - (vp.width + 0.8 * u + up.width);
      vp.paint(vx, y); up.paint(vx + vp.width + 0.8 * u, y + vp.height - up.height - 0.8 * u);
      let ry = y;
      for (const f of rest.slice(0, 2)) ry = this.restLine(x0, ry, f, v, u);
      y += vp.height + 1.2 * u;
      for (const f of rest.slice(2)) y = this.restLine(x0, y, f, v, u);
    } else {
      for (const f of rest) y = this.restLine(margin, y, f, v, u);
    }
    g.restore();
  }
  restLine(x0, y0, f, v, u) {
    const [val, un] = this.fieldText(f, v), col = f === 'hr' ? hrZone(v.hr, this.maxHr)[0] : ORANGE;
    const vp = this.lay(val, 3.6 * u, WHITE, 800), up = this.lay(un || F[f].short, 1.8 * u, W70, 700);
    if (f === 'hr') this.heart(x0 + 1.6 * u, y0 + vp.height / 2, 1.5 * u, col); else this.circle(x0 + 1.6 * u, y0 + vp.height / 2, 0.8 * u, col);
    const x = x0 + 4 * u;
    vp.paint(x, y0); up.paint(x + vp.width + 0.8 * u, y0 + vp.height - up.height - 0.4 * u);
    return y0 + vp.height + 0.8 * u;
  }
  arcScale(f) {
    if (f === 'speed' || f === 'pace') { let top = 0; for (const s of this.d.speed) if (fin(s)) top = Math.max(top, s); return [0, Math.max(units.miles ? 20 : 30, Math.ceil(units.speed(top) / 10) * 10)]; }
    if (f === 'cad') return [0, 130];
    if (f === 'hr') return [60, this.maxHr];
    return [0, 1];
  }
  /** an arc gauge in the square (x, y, s): the arc runs over the top, mirrored on the right */
  arcGauge(x, y, s, f, v, u, mirror) {
    const stroke = s * 0.07, cx = x + s / 2, cy = y + s / 2, rad = (s - stroke) / 2;
    const sweep = (Math.PI * 220) / 180, start = mirror ? (Math.PI * 140) / 180 : Math.PI;
    const [lo, hi] = this.arcScale(f);
    const now = f === 'speed' || f === 'pace' ? units.speed(v.speed) : f === 'cad' ? v.cad : f === 'hr' ? v.hr : NaN;
    const scaled = ['speed', 'pace', 'cad', 'hr'].includes(f);
    const frac = !scaled ? this.fraction(f, v) : fin(now) ? Math.min(1, Math.max(0, (now - lo) / (hi - lo))) : 0;
    this.arc(cx, cy, rad, start, sweep, 'rgba(255,255,255,.25)', stroke);
    if (frac > 0) this.arc(cx, cy, rad, start, sweep * frac, f === 'hr' ? hrZone(v.hr, this.maxHr)[0] : ORANGE, stroke);
    const small = s * 0.075, p0 = this.lay(String(Math.round(lo)), small, W70, 700), p1 = this.lay(String(Math.round(hi)), small, W70, 700);
    const a0 = [cx + Math.cos(start) * rad, cy + Math.sin(start) * rad], a1 = [cx + Math.cos(start + sweep) * rad, cy + Math.sin(start + sweep) * rad];
    if (f === 'pace' || !scaled) { /* no scale ends */ }
    else if (mirror) { p0.paint(a0[0] - stroke - p0.width, a0[1] - p0.height / 2); p1.paint(a1[0] - p1.width, a1[1] - stroke - p1.height); }
    else { p0.paint(a0[0], a0[1] - stroke - p0.height); p1.paint(a1[0] + stroke, a1[1] - p1.height / 2); }
    const [val, un] = this.fieldText(f, v);
    let vp = this.lay(val, s * 0.26, WHITE, 800);
    if (vp.width > s * 0.6) vp = this.lay(val, (s * 0.26 * s * 0.6) / vp.width, WHITE, 800);
    const up = this.lay(un ? un.toLowerCase() : F[f].short, s * 0.09, WHITE, 700), tx = cx + (mirror ? s * 0.06 : -s * 0.06);
    up.paint(tx - up.width / 2, cy - up.height * 0.4);
    vp.paint(tx - vp.width / 2, cy + up.height * 0.7);
  }

  // ---------- tiled looks: Classic on a side, Dial, Minimal, Your gauges ----------
  paintTiles(v) {
    const { w, h, g } = this, s = this.style;
    // Dial and Minimal on a 9:16 frame: bigger numbers, wrapped into rows (Prof, 19 Dec 2026)
    const rows = h > w && s.place === 'bottom' && (s.gauge === 'dial' || s.gauge === 'minimal');
    const u = this.unit * (rows ? 1.7 : 1);
    const fields = [...s.big, ...s.small.slice(0, 4)], side = s.place !== 'bottom';
    const nums = fields.map((f, i) => this.fieldTile(f, v, u, i < s.big.length));
    if (side && w > h) {
      const small = nums.splice(s.big.length);
      for (let i = 0; i < small.length; i += 2) {
        if (i + 1 === small.length) { nums.push(small[i]); break; }
        const a = small[i], b = small[i + 1], gp = 1.2 * u;
        nums.push({ w: a.w + gp + b.w, h: Math.max(a.h, b.h), draw: (x, y) => { a.draw(x, y); b.draw(x + a.w + gp, y); } });
      }
    }
    const tiles = [...nums];
    if (s.profile && this.has('ele') && s.gauge !== 'minimal') tiles.push({ w: 22 * u, h: 6 * u, draw: (x, y) => this.profile(x, y, 22 * u, 6 * u, v.index) });
    if (s.map) tiles.push({ w: 15 * u, h: 15 * u, draw: (x, y) => this.map(x, y, 15 * u, 15 * u, v.index, u) });
    if (!tiles.length) return;
    const gap = 1.5 * u, margin = 2.5 * u;
    if (rows) return this.tileRows(tiles, gap, this.unit * 2.5);
    const along = tiles.reduce((t, x) => t + (side ? x.h : x.w), 0) + gap * (tiles.length - 1);
    const across = tiles.reduce((t, x) => Math.max(t, side ? x.w : x.h), 0);
    const room = side ? h - 2 * margin - h * 0.1 : w - 2 * margin, k = Math.min(1, room / along);
    const sz = (across * k + 2 * margin) * 1.6;
    const gr = s.place === 'bottom' ? g.createLinearGradient(0, h - sz, 0, h) : s.place === 'left' ? g.createLinearGradient(sz, 0, 0, 0) : g.createLinearGradient(w - sz, 0, w, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.53)'); g.fillStyle = gr;
    if (s.place === 'bottom') g.fillRect(0, h - sz, w, sz); else if (s.place === 'left') g.fillRect(0, 0, sz, h); else g.fillRect(w - sz, 0, sz, h);
    g.save();
    g.translate(s.place === 'right' ? w - margin : margin, h - margin); g.scale(k, k);
    let pos = 0;
    for (const t of side ? [...tiles].reverse() : tiles) {
      if (!side) { t.draw(pos, -t.h); pos += t.w + gap; }
      else { t.draw(s.place === 'left' ? 0 : -t.w, -pos - t.h); pos += t.h + gap; }
    }
    g.restore();
  }

  /** tiles in rows along the bottom, as many per row as fit, the last row at the bottom */
  tileRows(tiles, gap, margin) {
    const { w, h, g } = this, room = w - 2 * margin, list = [];
    let row = [], rw = 0;
    for (const t of tiles) {
      if (row.length && rw + gap + t.w > room) { list.push(row); row = []; rw = 0; }
      rw += (row.length ? gap : 0) + t.w; row.push(t);
    }
    if (row.length) list.push(row);
    const heights = list.map(r => Math.max(...r.map(t => t.h))), total = heights.reduce((a, b) => a + b, 0) + gap * (list.length - 1);
    const sz = (total + 2 * margin) * 1.4, gr = g.createLinearGradient(0, h - sz, 0, h);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.53)'); g.fillStyle = gr; g.fillRect(0, h - sz, w, sz);
    let y = h - margin - total;
    list.forEach((r, i) => {
      const k = Math.min(1, room / r.reduce((a, t, j) => a + t.w + (j ? gap : 0), 0));
      g.save(); g.translate(margin, y); g.scale(k, k);
      let x = 0;
      for (const t of r) { t.draw(x, heights[i] - t.h); x += t.w + gap; }
      g.restore();
      y += heights[i] + gap;
    });
  }

  fieldTile(f, v, u, big) {
    const [val, un] = this.fieldText(f, v), hrCol = f === 'hr' && this.has('hr') ? hrZone(v.hr, this.maxHr)[0] : ORANGE;
    const gauge = gaugeFor(this.style, f, big), k = big ? 1 : 0.72, T = (w, h, draw) => ({ w, h, draw });
    switch (gauge) {
      case 'dial': {
        const d = (big ? 13 : 8.5) * u;
        return T(d, d, (x, y) => {
          const cx = x + d / 2, cy = y + d / 2, st = d * 0.09;
          this.circle(cx, cy, d / 2, 'rgba(0,0,0,.47)');
          this.arc(cx, cy, d / 2 - st / 2, Math.PI * 0.75, Math.PI * 1.5, 'rgba(255,255,255,.25)', st);
          const fr = this.fraction(f, v); if (fr > 0) this.arc(cx, cy, d / 2 - st / 2, Math.PI * 0.75, Math.PI * 1.5 * fr, hrCol, st);
          const tp = this.lay(val, d * (val.length > 5 ? 0.2 : 0.27), WHITE, 800); tp.paint(cx - tp.width / 2, cy - tp.height * 0.62);
          const lp = this.lay(un || F[f].short, d * 0.1, W70, 600); lp.paint(cx - lp.width / 2, cy + d * 0.16);
        });
      }
      case 'pill': {
        const vp = this.lay(val, (big ? 3.2 : 2.4) * u, WHITE, 800), up = this.lay(un || F[f].short, 1.3 * u, W70, 600);
        const dot = u, pw = dot * 2.2 + vp.width + 0.6 * u + up.width + 2.4 * u, ph = (big ? 5.2 : 4.2) * u;
        return T(pw, ph, (x, y) => {
          this.rrect(x, y, pw, ph, ph / 2, 'rgba(0,0,0,.53)');
          this.circle(x + 1.2 * u + dot / 2, y + ph / 2, dot / 2, hrCol);
          const tx = x + 1.2 * u + dot * 2.2;
          vp.paint(tx, y + (ph - vp.height) / 2); up.paint(tx + vp.width + 0.6 * u, y + (ph - vp.height) / 2 + vp.height - up.height - 0.2 * u);
        });
      }
      case 'ring': {
        const d = (big ? 12 : 8) * u;
        return T(d, d, (x, y) => {
          const cx = x + d / 2, cy = y + d / 2, st = d * 0.08;
          this.circle(cx, cy, d / 2 - st, 'rgba(0,0,0,.33)');
          this.arc(cx, cy, d / 2 - st / 2, 0, Math.PI * 2, 'rgba(255,255,255,.2)', st);
          const fr = this.fraction(f, v); if (fr > 0) this.arc(cx, cy, d / 2 - st / 2, -Math.PI / 2, Math.PI * 2 * fr, hrCol, st);
          const lp = this.lay(F[f].short, d * 0.1, W70, 700); lp.paint(cx - lp.width / 2, cy - d * 0.26);
          const tp = this.lay(val, d * (val.length > 5 ? 0.2 : 0.26), WHITE, 800); tp.paint(cx - tp.width / 2, cy - tp.height * 0.45);
          if (un) { const up = this.lay(un, d * 0.09, W70, 600); up.paint(cx - up.width / 2, cy + d * 0.2); }
        });
      }
      case 'bar': {
        const bw = (big ? 22 : 15) * u, lp = this.lay(F[f].short, 1.3 * u, W70, 700, { spacing: 0.1 * u });
        const vp = this.lay(val, (big ? 4.2 : 2.8) * u, WHITE, 800), up = this.lay(un, 1.4 * u, W70, 600), bh = 0.8 * u;
        const th = lp.height + 0.4 * u + vp.height + 0.6 * u + bh;
        return T(bw, th, (x, y) => {
          lp.paint(x, y);
          const vy = y + lp.height + 0.4 * u; vp.paint(x, vy); up.paint(x + vp.width + 0.6 * u, vy + vp.height - up.height - 0.2 * u);
          const by = vy + vp.height + 0.6 * u; this.rrect(x, by, bw, bh, bh / 2, 'rgba(255,255,255,.27)');
          const fr = this.fraction(f, v); if (fr > 0) this.rrect(x, by, Math.max(bw * fr, bh), bh, bh / 2, hrCol);
        });
      }
      case 'boldItalic': {
        const lp = this.lay(this.first(f), 1.4 * k * u, WHITE, 600, { spacing: 0.15 * u }), vp = this.lay(val, 6.5 * k * u, WHITE, 900, { italic: true });
        const up = this.lay(un, 1.8 * k * u, ORANGE, 700), tw = 1.6 * u + vp.width + 0.6 * u + up.width, th = lp.height + 0.4 * u + vp.height;
        return T(tw, th, (x, y) => {
          this.rect(x, y, 0.45 * u, th, ORANGE); lp.paint(x + 1.6 * u, y); vp.paint(x + 1.6 * u, y + lp.height + 0.4 * u);
          up.paint(x + 1.6 * u + vp.width + 0.6 * u, y + th - up.height - 0.6 * u);
        });
      }
      case 'thinLine': {
        const lp = this.lay(this.first(f), 1.3 * k * u, WHITE, 600, { spacing: 0.15 * u }), vp = this.lay(val, 6 * k * u, WHITE, 300), up = this.lay(un, 1.6 * k * u, WHITE, 600);
        const tw = Math.max(vp.width + 0.8 * u + up.width, 14 * k * u), th = lp.height + 0.4 * u + vp.height + u;
        return T(tw, th, (x, y) => {
          lp.paint(x, y); vp.paint(x, y + lp.height + 0.4 * u); up.paint(x + vp.width + 0.8 * u, y + lp.height + 0.4 * u + vp.height - up.height - 0.4 * u);
          const ly = y + th - 0.2 * u; this.rect(x, ly, tw, 0.15 * u, 'rgba(255,255,255,.53)'); this.rect(x, ly - 0.03 * u, tw * this.fraction(f, v), 0.21 * u, ORANGE);
        });
      }
      case 'card': {
        const lp = this.lay(this.first(f), 1.3 * k * u, WHITE, 600, { spacing: 0.15 * u }), vp = this.lay(val, 4.8 * k * u, f === 'hr' ? hrCol : WHITE, 800);
        const up = this.lay(un.toLowerCase(), 1.6 * k * u, WHITE, 600), pad = 1.4 * u;
        const tw = Math.max(lp.width, vp.width + 0.5 * u + up.width) + 2 * pad, th = lp.height + 0.6 * u + vp.height + 2 * pad;
        return T(tw, th, (x, y) => {
          this.rrect(x, y, tw, th, 1.4 * u, 'rgba(32,32,32,.63)'); this.rrect(x, y, tw, th, 1.4 * u, 'rgba(255,255,255,.13)', 0.1 * u);
          lp.paint(x + pad, y + pad); const vy = y + pad + lp.height + 0.6 * u;
          vp.paint(x + pad, vy); up.paint(x + pad + vp.width + 0.5 * u, vy + vp.height - up.height - 0.3 * u);
        });
      }
      case 'arc': { const d = (big ? 14 : 10) * u; return T(d, d, (x, y) => this.arcGauge(x, y, d, f, v, u, false)); }
      case 'speedometer': {
        const d = (big ? 15 : 10) * u;
        return T(d, d, (x, y) => {
          const cx = x + d / 2, cy = y + d / 2, rad = d / 2, st = Math.PI * 0.75, sw = Math.PI * 1.5;
          this.circle(cx, cy, rad, 'rgba(26,26,26,.67)');
          for (let i = 0; i <= 20; i++) {
            const a = st + (sw * i) / 20, major = i % 5 === 0, c = Math.cos(a), s = Math.sin(a);
            this.line(cx + c * rad * (major ? 0.8 : 0.86), cy + s * rad * (major ? 0.8 : 0.86), cx + c * rad * 0.94, cy + s * rad * 0.94, W70, d * (major ? 0.02 : 0.012));
          }
          this.arc(cx, cy, rad * 0.68, st, sw, 'rgba(255,255,255,.25)', d * 0.07);
          const fr = this.fraction(f, v); if (fr > 0) this.arc(cx, cy, rad * 0.68, st, sw * fr, hrCol, d * 0.07);
          const tp = this.lay(val, d * (val.length > 4 ? 0.2 : 0.26), WHITE, 800); tp.paint(cx - tp.width / 2, cy - tp.height * 0.6);
          const up = this.lay(un || F[f].short, d * 0.08, ORANGE, 700); up.paint(cx - up.width / 2, cy + d * 0.14);
        });
      }
      case 'graph': {
        const gw = (big ? 26 : 20) * u, gh = (big ? 11 : 9) * u;
        return T(gw, gh, (x, y) => {
          this.rrect(x, y, gw, gh, 1.2 * u, 'rgba(32,32,32,.47)');
          this.lay(`${this.first(f)} · 2 MIN`, 1.2 * u, WHITE, 600).paint(x + 1.2 * u, y + 1.1 * u);
          const now = this.lay(`${val} ${un.toLowerCase()}`, 1.8 * u, hrCol, 800); now.paint(x + gw - 1.2 * u - now.width, y + 0.8 * u);
          this.graphLine(x + 1.2 * u, y + 3.6 * u, gw - 2.4 * u, gh - 4.6 * u, f, v, f === 'hr' ? '#f0453a' : ORANGE);
        });
      }
      case 'zones': {
        const zs = this.zonesOf(f), zw = (big ? 26 : 20) * u, vp = this.lay(val, 4 * k * u, WHITE, 800), up = this.lay(un.toLowerCase(), 1.5 * k * u, WHITE, 600);
        const lp = this.lay(this.first(f), 1.3 * u, WHITE, 600, { spacing: 0.15 * u }), th = vp.height + 2.4 * u;
        return T(zw, th, (x, y) => {
          lp.paint(x, y + vp.height - lp.height); up.paint(x + zw - up.width, y + vp.height - up.height - 0.2 * u); vp.paint(x + zw - up.width - 0.5 * u - vp.width, y);
          const cur = f === 'hr' ? v.hr : v.power, now = fin(cur) ? this.zoneIndex(f, cur) : -1, sw = zw / zs.length;
          zs.forEach((z, i) => { const on = i === now; this.rrect(x + i * sw + 0.15 * u, y + vp.height + u - (on ? 0.3 * u : 0), sw - 0.3 * u, on ? 1.4 * u : 0.8 * u, 0.4 * u, on ? z[1] : hex(z[1], 0.4)); });
        });
      }
      case 'histogram': {
        const hw = (big ? 24 : 18) * u, hh = (big ? 12 : 9) * u;
        return T(hw, hh, (x, y) => {
          const t = this.lay(`TIME IN ${f === 'hr' ? 'HR' : 'POWER'} ZONES`, 1.2 * u, WHITE, 600, { spacing: 0.12 * u }); t.paint(x, y);
          this.zoneBars(x, y + t.height + 0.8 * u, hw, hh - t.height - 0.8 * u, f, v);
        });
      }
      case 'chip': {
        const tp = this.lay(f === 'grade' ? this.gradeText(v) : `${val}${un ? ` ${un.toLowerCase()}` : ''}`, 2.6 * k * u, WHITE, 800);
        const cw = tp.width + 3.6 * k * u, ch = tp.height + 1.8 * k * u;
        return T(cw, ch, (x, y) => { this.rrect(x, y, cw, ch, ch / 2, ORANGE); tp.paint(x + 1.8 * k * u, y + 0.9 * k * u); });
      }
      case 'wedge': {
        const lp = this.lay('SLOPE', 1.3 * u, WHITE, 600, { spacing: 0.15 * u }), vp = this.lay(val, 4.6 * k * u, WHITE, 800), up = this.lay('%', 1.8 * k * u, WHITE, 700);
        const ww = 9 * k * u, th = lp.height + 0.4 * u + vp.height, tw = ww + 1.2 * u + Math.max(lp.width, vp.width + 0.4 * u + up.width);
        return T(tw, th, (x, y) => {
          const gg = fin(v.grade) ? Math.min(1, Math.max(0.08, Math.abs(v.grade) / 15)) : 0.08, bottom = y + th, down = fin(v.grade) && v.grade < 0, g = this.g;
          g.beginPath(); g.moveTo(x, bottom); g.lineTo(x + ww, bottom); g.lineTo(down ? x : x + ww, bottom - th * gg); g.closePath(); g.fillStyle = ORANGE; g.fill();
          const tx = x + ww + 1.2 * u; lp.paint(tx, y); vp.paint(tx, y + lp.height + 0.4 * u); up.paint(tx + vp.width + 0.4 * u, bottom - up.height - 0.4 * u);
        });
      }
      case 'gainLoss': {
        const [gain, loss] = this.gainLoss(v), gp = this.lay(String(Math.round(units.height(gain))), 4.2 * k * u, WHITE, 800), lpv = this.lay(String(Math.round(units.height(loss))), 4.2 * k * u, WHITE, 800);
        const gl = this.lay(`${units.heightUnit.toUpperCase()} GAIN`, 1.2 * u, WHITE, 600), ll = this.lay(`${units.heightUnit.toUpperCase()} LOSS`, 1.2 * u, WHITE, 600), tri = 1.6 * k * u;
        const colW = tri * 1.6 + Math.max(gp.width, gl.width), tw = colW * 2 + 2.4 * u, th = gp.height + 0.4 * u + gl.height;
        return T(tw, th, (x, y) => {
          const col = (cx, vp, lab, up) => {
            const cy = y + vp.height / 2, g = this.g; g.beginPath();
            if (up) { g.moveTo(cx, cy + tri / 2); g.lineTo(cx + tri, cy + tri / 2); g.lineTo(cx + tri / 2, cy - tri / 2); }
            else { g.moveTo(cx, cy - tri / 2); g.lineTo(cx + tri, cy - tri / 2); g.lineTo(cx + tri / 2, cy + tri / 2); }
            g.closePath(); g.fillStyle = up ? ORANGE : '#6cb4f0'; g.fill();
            vp.paint(cx + tri * 1.6, y); lab.paint(cx + tri * 1.6, y + vp.height + 0.4 * u);
          };
          col(x, gp, gl, true); col(x + colW + 2.4 * u, lpv, ll, false);
        });
      }
      case 'wkg': {
        const wkg = fin(v.power) ? (v.power / Math.max(this.style.riderKg, 30)).toFixed(1) : '--';
        const vp = this.lay(wkg, 5 * k * u, WHITE, 800), up = this.lay(this.ride.powerEstimated ? 'W/KG EST.' : 'W/KG', 1.6 * k * u, WHITE, 700, { spacing: 0.15 * u }), bolt = 1.8 * k * u;
        return T(bolt * 1.6 + vp.width + 0.6 * u + up.width, vp.height, (x, y) => {
          const yy = y + vp.height * 0.15, bh = vp.height * 0.7, g = this.g;
          g.beginPath(); g.moveTo(x + bolt * 0.65, yy); g.lineTo(x, yy + bh * 0.58); g.lineTo(x + bolt * 0.45, yy + bh * 0.58); g.lineTo(x + bolt * 0.3, yy + bh);
          g.lineTo(x + bolt, yy + bh * 0.38); g.lineTo(x + bolt * 0.55, yy + bh * 0.38); g.closePath(); g.fillStyle = ORANGE; g.fill();
          vp.paint(x + bolt * 1.6, y); up.paint(x + bolt * 1.6 + vp.width + 0.6 * u, y + vp.height - up.height - 0.5 * u);
        });
      }
      case 'progress': {
        const pw = (big ? 26 : 20) * u, lp = this.lay('DISTANCE', 1.3 * u, WHITE, 600, { spacing: 0.15 * u }), vp = this.lay(val, 4 * k * u, WHITE, 800);
        const up = this.lay(un.toLowerCase(), 1.5 * k * u, WHITE, 600), sp = this.lay('START', 1.1 * u, W70, 600);
        const ep = this.lay(`${Math.round(units.dist(this.d.dist[this.n - 1] / 1000))} ${units.distUnit.toUpperCase()}`, 1.1 * u, W70, 600), bh = u, th = vp.height + 0.6 * u + bh + 0.5 * u + sp.height;
        return T(pw, th, (x, y) => {
          lp.paint(x, y + vp.height - lp.height); up.paint(x + pw - up.width, y + vp.height - up.height - 0.2 * u); vp.paint(x + pw - up.width - 0.5 * u - vp.width, y);
          const by = y + vp.height + 0.6 * u; this.rrect(x, by, pw, bh, bh / 2, 'rgba(255,255,255,.33)');
          const fr = this.fraction('dist', v); if (fr > 0) this.rrect(x, by, Math.max(pw * fr, bh), bh, bh / 2, ORANGE);
          sp.paint(x, by + bh + 0.5 * u); ep.paint(x + pw - ep.width, by + bh + 0.5 * u);
        });
      }
      default: {
        if (big) {
          const vp = this.lay(val, 6.5 * u, WHITE, 800), up = this.lay(un || F[f].short, 1.6 * u, W70, 600);
          return T(vp.width + 0.8 * u + up.width, vp.height, (x, y) => {
            vp.paint(x, y); up.paint(x + vp.width + 0.8 * u, y + vp.height - up.height - 0.6 * u);
            if (f === 'hr' && this.has('hr')) this.rect(x, y + vp.height + 0.2 * u, vp.width, 0.4 * u, hrCol);
          });
        }
        const lp = this.lay(F[f].short, 1.3 * u, W70, 600), vp = this.lay(`${val}${un ? ` ${un.toLowerCase()}` : ''}`, 2.4 * u, WHITE, 700);
        return T(Math.max(lp.width, vp.width), lp.height + 0.4 * u + vp.height, (x, y) => { lp.paint(x, y); vp.paint(x, y + lp.height + 0.4 * u); });
      }
    }
  }
}
