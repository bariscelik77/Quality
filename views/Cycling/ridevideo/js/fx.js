// Auto edit effects, drawn on the camera picture only (the data overlay stays still):
// transitions between clips (quick fade, flash, zoom punch, whip pan, hard cut),
// slow zoom in / out across a clip, and a camera shake on the action.
// A segment carries them as seg.fx = { tin, tlen, zoom: 'in'|'out'|null, shake, dir, ph }.
import { drawCamera } from './overlay.js';

export const TRANSITIONS = ['cut', 'fade', 'flash', 'zoom', 'whip'];
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = t => 1 - (1 - clamp01(t)) ** 3;
const easeInOut = t => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };

/** how far the picture is pushed, turned and scaled at time t (s) into the segment */
export function motion(seg, t) {
  const fx = seg.fx || {}, dur = Math.max(0.05, seg.dur), u = clamp01(t / dur);
  let s = 1, dx = 0, dy = 0, rot = 0;
  if (fx.zoom === 'in') s *= 1 + 0.14 * easeInOut(u);
  else if (fx.zoom === 'out') s *= 1.14 - 0.14 * easeInOut(u);
  if (fx.shake) {
    // strong on the cut, settling to a light handheld wobble
    const a = 0.35 + 0.65 * Math.max(0, 1 - t / 0.45), ph = fx.ph || 0;
    dx = a * (Math.sin(t * 47 + ph) * 0.6 + Math.sin(t * 83 + ph * 2.3) * 0.4);
    dy = a * (Math.sin(t * 59 + ph * 1.7) * 0.6 + Math.sin(t * 97 + ph * 0.7) * 0.4);
    rot = a * Math.sin(t * 41 + ph * 3.1) * 0.012;
    s *= 1.06; // keep the edges covered while it moves
  }
  const tl = transLen(seg);
  if (fx.tin === 'zoom' && t < tl) s *= 1 + 0.35 * (1 - easeOut(t / tl));
  return { s, dx, dy, rot };
}

const transLen = seg => Math.min(seg.fx?.tlen ?? 0.2, seg.dur * 0.45);

/**
 * Keeps the last camera picture of the previous clip so the next clip can blend with it.
 * Use one per render: frame() for every output frame, endSegment() after a clip's last frame.
 */
export class FxComposer {
  constructor(W, H) {
    this.W = W; this.H = H;
    this.cam = mk(W, H); this.prev = mk(W, H);
    const pg = this.prev.getContext('2d'); pg.fillStyle = '#000'; pg.fillRect(0, 0, W, H); // the first clip comes in from black
  }

  /** call after the last frame of `seg`: its picture (as it was last shown) becomes the one to blend from */
  endSegment(seg) { [this.cam, this.prev] = [this.prev, this.cam]; this.prevM = seg ? motion(seg, seg.dur) : null; }

  /** draws the camera picture of `seg` at t seconds into it, with its effects; transitions=false for the live preview */
  frame(g, src, L, crop, seg, t, transitions = true) {
    const { W, H } = this, cg = this.cam.getContext('2d');
    drawCamera(cg, src, L, crop);
    const fx = seg.fx || {}, m = motion(seg, t), tl = transLen(seg);
    const p = transitions && fx.tin && fx.tin !== 'cut' && t < tl ? t / tl : 1;
    const amp = 0.016 * Math.max(W, H);
    const NONE = { s: 1, dx: 0, dy: 0, rot: 0 };
    const layer = (img, shiftX, mo) => {
      mo = mo || NONE;
      g.save();
      g.translate(W / 2 + shiftX + mo.dx * amp, H / 2 + mo.dy * amp);
      g.rotate(mo.rot); g.scale(mo.s, mo.s);
      g.drawImage(img, -W / 2, -H / 2, W, H);
      g.restore();
    };
    const pm = this.prevM;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    if (p >= 1) { layer(this.cam, 0, m); return; }
    switch (fx.tin) {
      case 'fade': // quick cross-dissolve
        layer(this.cam, 0, m);
        g.globalAlpha = 1 - easeInOut(p); layer(this.prev, 0, pm); g.globalAlpha = 1;
        break;
      case 'flash': // white pop on the cut
        layer(this.cam, 0, m);
        g.fillStyle = `rgba(255,255,255,${(0.95 * (1 - p) ** 1.6).toFixed(3)})`; g.fillRect(0, 0, W, H);
        break;
      case 'zoom': // the new clip punches in from big; the old one fades out quickly
        layer(this.cam, 0, m);
        if (p < 0.5) { g.globalAlpha = 1 - p * 2; layer(this.prev, 0, pm); g.globalAlpha = 1; }
        break;
      case 'whip': { // fast sideways pan with motion blur
        const e = easeInOut(p), dir = fx.dir || 1, blur = Math.round(0.02 * W * (1 - Math.abs(2 * e - 1)));
        if (blur > 0) g.filter = `blur(${blur}px)`;
        layer(this.prev, -dir * e * W, pm);
        layer(this.cam, dir * (1 - e) * W, m);
        g.filter = 'none';
        break;
      }
      default: layer(this.cam, 0, m);
    }
  }
}

export const FX_NAMES = {
  cut: ['cut', 'kesme'], fade: ['fade', 'geçiş'], flash: ['flash', 'flaş'], zoom: ['zoom', 'zoom'], whip: ['whip', 'kaydırma'],
};
