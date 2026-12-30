// Research metrics from section 11 of the blueprint.
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

function ranks(a) {
  const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = [];
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j < idx.length && idx[j][0] === idx[i][0]) j++;
    for (let k = i; k < j; k++) r[idx[k][1]] = (i + j + 1) / 2;
    i = j;
  }
  return r;
}

export function spearman(a, b) {
  const x = ranks(a), y = ranks(b), mx = mean(x), my = mean(y);
  let n = 0, dx = 0, dy = 0;
  x.forEach((v, i) => { n += (v - mx) * (y[i] - my); dx += (v - mx) ** 2; dy += (y[i] - my) ** 2; });
  return dx && dy ? n / Math.sqrt(dx * dy) : NaN;
}

export function ndcg(pred, truth, k = 10) {
  const dcg = (order) => order.slice(0, k).reduce((s, i, p) => s + (2 ** truth[i] - 1) / Math.log2(p + 2), 0);
  const by = (a) => a.map((_, i) => i).sort((p, q) => a[q] - a[p]);
  return dcg(by(pred)) / dcg(by(truth));
}

// Krippendorff's alpha, interval distance. units = [[rating, rating, ...], ...]
export function alpha(units) {
  const u = units.filter((r) => r.length > 1), all = u.flat(), n = all.length;
  if (n < 2) return NaN;
  let Do = 0, De = 0;
  for (const r of u) { let s = 0; for (const a of r) for (const b of r) s += (a - b) ** 2; Do += s / (r.length - 1); }
  for (const a of all) for (const b of all) De += (a - b) ** 2;
  return De ? 1 - (Do / n) / (De / (n * (n - 1))) : NaN;
}

export function bootstrap(fn, a, b, runs = 1000, seed = 7) {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out = [];
  for (let r = 0; r < runs; r++) {
    const i = a.map(() => Math.floor(rnd() * a.length)), v = fn(i.map((k) => a[k]), i.map((k) => b[k]));
    if (Number.isFinite(v)) out.push(v);
  }
  out.sort((p, q) => p - q);
  return [out[Math.floor(out.length * 0.025)], out[Math.floor(out.length * 0.975)]];
}
