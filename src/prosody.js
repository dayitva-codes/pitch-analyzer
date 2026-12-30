// Voice features from 16 kHz mono audio. A JS port of the blueprint's Praat step,
// checked against real Praat in tests/praat_check.py.
export const HOP = 0.01;

export const quantile = (arr, q) => {
  if (!arr.length) return NaN;
  const s = Float64Array.from(arr).sort(), i = (s.length - 1) * q, lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
};
export const median = (a) => quantile(a, 0.5);

// 16 kHz -> 8 kHz with a short low-pass. Voice pitch sits far below 4 kHz, and this makes tracking 4x cheaper.
function half(x) {
  const h = [0.03, 0.12, 0.22, 0.26, 0.22, 0.12, 0.03], y = new Float32Array(x.length >> 1);
  for (let i = 0; i < y.length; i++) {
    let s = 0;
    for (let k = 0; k < 7; k++) s += h[k] * (x[2 * i + k - 3] || 0);
    y[i] = s;
  }
  return y;
}

// Normalised cross-correlation candidates per frame, then a Viterbi pass to stop octave jumps.
function track(x, sr, floor, ceil) {
  const win = Math.round(sr * 0.03), minL = Math.floor(sr / ceil), maxL = Math.ceil(sr / floor);
  const n = Math.floor(x.length / (sr * HOP)), out = new Float32Array(n), K = 5;
  const cand = [], r = new Float32Array(maxL + 2);
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  for (let f = 0; f < n; f++) {
    const c0 = Math.round((f + 0.5) * HOP * sr), list = [{ f0: 0, s: 0.45 }];
    const a = c0 - ((win + maxL) >> 1);
    if (a >= 0 && a + win + maxL + 1 < x.length) {
      let e0 = 0, mx = 0;
      for (let i = 0; i < win; i++) { const v = x[a + i]; e0 += v * v; mx = Math.max(mx, Math.abs(v)); }
      if (mx > peak * 0.02) {
        let eL = 0;
        for (let i = 0; i < win; i++) eL += x[a + minL - 1 + i] ** 2;
        for (let L = minL - 1; L <= maxL + 1; L++) {
          let s = 0;
          for (let i = 0; i < win; i++) s += x[a + i] * x[a + L + i];
          r[L] = s / Math.sqrt(e0 * eL + 1e-9);
          eL += x[a + L + win] ** 2 - x[a + L] ** 2;
        }
        const peaks = [];
        for (let L = minL; L <= maxL; L++) {
          if (r[L] > 0.4 && r[L] >= r[L - 1] && r[L] > r[L + 1]) {
            const d = (r[L - 1] - r[L + 1]) / (2 * (r[L - 1] - 2 * r[L] + r[L + 1]) || 1);
            // small bonus for shorter lags, as Praat's octave cost does
            peaks.push({ f0: sr / (L + d), s: r[L] - 0.02 * Math.log2((L * floor) / sr) });
          }
        }
        peaks.sort((p, q) => q.s - p.s);
        list.push(...peaks.slice(0, K));
      }
    }
    cand.push(list);
  }
  const back = [];
  let prev = cand[0]?.map((c) => c.s) || [];
  for (let f = 1; f < n; f++) {
    const b = [], cur = cand[f].map((c, j) => {
      let best = -1e9;
      cand[f - 1].forEach((p, i) => {
        const cost = !p.f0 && !c.f0 ? 0 : !p.f0 || !c.f0 ? 0.14 : 0.35 * Math.abs(Math.log2(p.f0 / c.f0));
        if (prev[i] - cost > best) { best = prev[i] - cost; b[j] = i; }
      });
      return best + c.s;
    });
    back.push(b); prev = cur;
  }
  let j = prev.indexOf(Math.max(...prev));
  for (let f = n - 1; f >= 0; f--) { out[f] = cand[f][j]?.f0 || 0; if (f) j = back[f - 1][j]; }
  return out;
}

export function prosody(x16) {
  const x = half(x16), sr = 8000, n = Math.floor(x16.length / 160), db = new Float32Array(n);
  let clipped = 0;
  for (let i = 0; i < x16.length; i++) if (Math.abs(x16[i]) > 0.985) clipped++;
  for (let f = 0; f < n; f++) {
    let s = 0, w = 0;
    for (let i = -256; i < 256; i++) {
      const g = 0.5 + 0.5 * Math.cos((Math.PI * i) / 256), v = x16[f * 160 + 80 + i] || 0;
      s += g * v * v; w += g;
    }
    db[f] = 10 * Math.log10(s / w + 1e-10) + 94;
  }
  // Two passes: a fixed 75-500 Hz range causes octave errors, so fit the range to this speaker first.
  let f0 = track(x, sr, 70, 500);
  const v = f0.filter((h) => h > 0);
  if (v.length > 50) f0 = track(x, sr, Math.max(60, quantile(v, 0.25) * 0.7), Math.min(600, quantile(v, 0.75) * 1.9));
  const noise = quantile(db, 0.05), speech = quantile(db, 0.8);
  return { f0, db, quality: { clip: clipped / x16.length, snr: speech - noise } };
}

// Cut long audio at its quietest points. Avoids the library's own chunking, which breaks word times.
export function chunks(db, maxS = 28, minS = 12) {
  const out = [], n = db.length, sm = db.map((_, i) => {
    let s = 0, c = 0;
    for (let k = Math.max(0, i - 12); k <= Math.min(n - 1, i + 12); k++) { s += db[k]; c++; }
    return s / c;
  });
  let a = 0;
  while (n - a > maxS / HOP) {
    let best = a + minS / HOP;
    for (let i = best; i < a + maxS / HOP; i++) if (sm[i] < sm[best]) best = i;
    out.push([a * HOP, best * HOP]); a = best;
  }
  out.push([a * HOP, n * HOP]);
  return out;
}
