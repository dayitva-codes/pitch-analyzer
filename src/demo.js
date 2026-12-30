// Invented sample pitch with generated voice data, so the app opens mid-use. Goes through the same analysis as real audio.
// Each line: [text, pitch shift in semitones, loudness shift in dB, speed]
const LINES = [
  ['Last Diwali, my uncle turned away forty customers in one evening.', 2.5, 2, 0.9],
  ['His shelves were full, but not with what people wanted.', 0.5, 0, 0.95],
  ['Small shop owners have this problem every day.', 1, 1.5, 1],
  ['They order stock by memory, and they lose about eight percent of sales because of it.', 0, 0, 1.1],
  ['We interviewed sixty shopkeepers in Indore, and forty four said the same thing.', 1.5, 2, 1],
  ['So we built an app that reads the bill book.', 2, 2.5, 0.9],
  ['The owner takes one photo, and it tells him what to reorder tomorrow.', 0.5, 0.5, 1],
  ['Unlike billing software, it works without a computer or barcode scanner.', 1, 1, 1.05],
  ['There are twelve million shops like this across India.', 0, -0.5, 1.1],
  ['We started in two streets.', -0.5, -1, 1],
  ['Today thirty eight shops are paying customers, up from nine in three months.', -2, -3, 1.3],
  ['We charge two hundred rupees per month, and it costs us thirty to serve a shop.', -1, -1.5, 1.2],
  ['I worked in retail supply for six years, and my co-founder is an engineer who built payment systems.', -0.5, -1, 1.15],
  ['We are raising fifty lakh rupees.', 1, 1, 0.9],
  ['We will use it to hire two engineers and a field sales team.', 0, 0, 1],
  ['Shopkeepers know their customers, and we want to help them serve every one.', 1.5, 1, 0.9],
];

export function demo() {
  let seed = 42, t = 0.4;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const words = [], pts = [];
  for (const [text, up, loud, speed] of LINES) {
    const ws = text.split(' ');
    ws.forEach((w, i) => {
      const syl = Math.max(1, (w.toLowerCase().replace(/e\b/, '').match(/[aeiouy]+/g) || []).length);
      const key = w.length > 5 ? 1 : 0, d = (0.08 + 0.15 * syl + 0.05 * key) / speed;
      const st = up + 2.4 * key * Math.min(1.4, 0.6 + rnd()) - (3.4 * i) / ws.length + (rnd() - 0.5) * 2.4;
      words.push({ w, s: t, e: t + d }); pts.push([t, t + d, st, loud + 2 * key + (rnd() - 0.5) * 3]);
      t += d + (/,$/.test(w) ? 0.34 + rnd() * 0.15 : 0.03);
    });
    t += 0.45 + rnd() * 0.5;
  }
  const n = Math.ceil((t + 0.3) * 100), f0 = new Float32Array(n), db = new Float32Array(n).fill(38);
  for (const [a, b, st, l] of pts) {
    for (let i = Math.round(a * 100); i < b * 100; i++) {
      const x = (i / 100 - a) / (b - a);
      db[i] = 64 + l - 9 * (2 * x - 1) ** 4;
      if (x > 0.12 && x < 0.9) f0[i] = 128 * 2 ** ((st + 1.6 * Math.sin(Math.PI * x) - 0.8) / 12);
    }
  }
  return { id: 'demo', name: 'Sample pitch', words, f0, db, quality: { clip: 0, snr: 30 }, ratings: [], lang: 'en' };
}
