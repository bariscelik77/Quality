// Finds the beat of a music track, so the auto edit can cut on it.
// Onset strength (rises in loudness, full band + bass) → tempo by autocorrelation (70–180 BPM,
// leaning towards ~120) → the phase that lines the beat grid up with the strongest onsets.
// Everything runs on this device.
const RATE = 22050, HOP = 512, MAX_SEC = 120;

export async function analyseBeats(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const ab = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(buf);
  return beatsFromSamples(mono(ab), ab.sampleRate, ab.duration);
}

function mono(ab) {
  const n = Math.min(ab.length, Math.round(MAX_SEC * ab.sampleRate)), out = new Float32Array(n);
  for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ab.numberOfChannels; }
  return out;
}

/** x = mono samples → { bpm, period (s), offset (s, first beat), duration (s) } */
export function beatsFromSamples(x, rate, duration = x.length / rate) {
  const frames = Math.floor((x.length - HOP) / HOP);
  if (frames < 64) return null;
  // bass: one-pole low-pass at ~150 Hz
  const k = Math.exp((-2 * Math.PI * 150) / rate);
  const eAll = new Float64Array(frames), eLow = new Float64Array(frames);
  let lp = 0;
  for (let f = 0; f < frames; f++) {
    let a = 0, b = 0;
    for (let i = f * HOP, e = i + HOP; i < e; i++) { const s = x[i]; lp = lp * k + s * (1 - k); a += s * s; b += lp * lp; }
    eAll[f] = Math.log(1e-9 + a); eLow[f] = Math.log(1e-9 + b);
  }
  const on = new Float64Array(frames);
  for (let f = 1; f < frames; f++) on[f] = Math.max(0, eAll[f] - eAll[f - 1]) + 1.5 * Math.max(0, eLow[f] - eLow[f - 1]);
  // remove the slow trend so loud passages don't dominate
  const W = 16, flat = new Float64Array(frames);
  let run = 0; for (let f = 0; f < frames; f++) { run += on[f] - (f >= W ? on[f - W] : 0); flat[f] = Math.max(0, on[f] - run / Math.min(W, f + 1)); }

  const fps = rate / HOP, lo = Math.floor((fps * 60) / 180), hi = Math.ceil((fps * 60) / 70);
  let best = lo, bestV = -Infinity;
  const ac = new Float64Array(hi + 2);
  for (let lag = lo; lag <= hi + 1; lag++) {
    let s = 0; for (let f = lag; f < frames; f++) s += flat[f] * flat[f - lag];
    ac[lag] = s / (frames - lag);
  }
  for (let lag = lo; lag <= hi; lag++) {
    const bpm = (60 * fps) / lag, w = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2); // gentle preference for ~120 BPM
    const v = ac[lag] * w;
    if (v > bestV) { bestV = v; best = lag; }
  }
  // fine tempo + phase: the beat grid (period within ±3 % of the estimate) that collects the most onset energy.
  // A frame-level estimate alone drifts ~1 % (half a second over a minute of cuts); this lands within ~0.1 %.
  const sample = t => { const i = Math.floor(t), fr = t - i; return i + 1 < frames ? flat[i] * (1 - fr) + flat[i + 1] * fr : 0; };
  let lag = best, bestPh = 0, phV = -Infinity;
  for (let m = -300; m <= 300; m++) {
    const L = best * (1 + m * 0.0001), steps = Math.max(8, Math.round(L * 2));
    for (let q = 0; q < steps; q++) {
      const ph = (q / steps) * L;
      let s = 0, c = 0; for (let t = ph; t < frames - 1; t += L) { s += sample(t); c++; }
      s /= Math.max(1, c);
      if (s > phV) { phV = s; bestPh = ph; lag = L; }
    }
  }
  let period = lag / fps;
  // songs with a strong kick on every other beat read as half tempo; reels are rarely slower than 85 BPM
  if (60 / period < 85) period /= 2;
  // onset frames mark the start of a hop; centre on it
  const offset = Math.max(0, (bestPh + 0.5) / fps - 0.01) % period;
  return { bpm: 60 / period, period, offset, duration };
}
