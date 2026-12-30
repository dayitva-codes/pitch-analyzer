import test from 'node:test';
import assert from 'node:assert/strict';
import { prosody, chunks, median } from '../src/prosody.js';
import { analyze, cleanWords, toUnits, tagSections, guideFrom, spread, tidy, SECTIONS, GUIDE } from '../src/analyze.js';
import { demo } from '../src/demo.js';
import { spearman, ndcg, alpha, bootstrap } from '../src/stats.js';

const tone = (hz, s, harm = 5) => Float32Array.from({ length: s * 16000 }, (_, i) => { let v = 0; for (let h = 1; h <= harm; h++) v += Math.sin((2 * Math.PI * hz * h * i) / 16000) / h; return v * 0.2; });
const say = (text, gap = 0.7) => { let t = 0; return text.split(' ').map((w) => { const o = { w, s: t, e: t + 0.3 }; t += 0.34 + (/[.?!]$/.test(w) ? gap : 0); return o; }); };

test('pitch tracker finds 95, 180 and 290 Hz within 1%', () => {
  for (const hz of [95, 180, 290]) { const v = prosody(tone(hz, 2)).f0.filter((h) => h > 0); assert.ok(v.length > 150); assert.ok(Math.abs(median(v) - hz) / hz < 0.01, `${hz} -> ${median(v)}`); }
});
test('silence is unvoiced and clipping is reported', () => {
  assert.equal(prosody(new Float32Array(32000)).f0.filter((h) => h > 0).length, 0);
  assert.ok(prosody(new Float32Array(32000).fill(1)).quality.clip > 0.9);
});
test('long audio is cut at quiet points, with no gap or overlap', () => {
  const db = new Float32Array(7000).fill(60); db.fill(20, 2000, 2050); db.fill(20, 4400, 4450);
  const c = chunks(db);
  assert.ok(Math.abs(c[0][1] - 20.25) < 0.4); c.slice(1).forEach((x, i) => assert.equal(x[0], c[i][1])); assert.equal(c.at(-1)[1], 70);
  assert.ok(c.every(([a, b]) => b - a <= 28.01));
});
test('odd word times are repaired and flagged', () => {
  const w = cleanWords([{ w: 'a', s: 0, e: 5 }, { w: 'b', s: 1, e: 1 }, { w: ' ', s: 2, e: 3 }, { w: 'c', s: 2, e: 2.2 }]);
  assert.equal(w.length, 3); assert.ok(w[1].odd); w.forEach((x) => assert.ok(x.e > x.s)); assert.ok(w[0].e <= w[1].s);
});
test('sample pitch: scores in range, three tips, quotes come from the transcript', () => {
  const r = analyze(demo()), all = r.units.map((u) => u.text).join(' ');
  assert.equal(r.scores.length, 5); assert.equal(r.tips.length, 3);
  r.scores.forEach((s) => { assert.ok(s.score >= 1 && s.score <= 5); s.checks.forEach((k) => k.ok && k.quote && assert.ok(all.includes(k.quote))); });
  assert.ok(Math.abs(Object.values(r.share).reduce((a, b) => a + b) - 1) < 1e-9);
});
test('a vague pitch scores lower than a specific one', () => {
  const sil = { f0: new Float32Array(9000).fill(120), db: new Float32Array(9000).fill(60) };
  const a = analyze({ words: say('Hello everyone. The problem is that things are difficult. We built a platform. People are interested. Thank you.'), ...sil });
  const b = analyze({ words: say('Hello everyone. Farmers lose 20 percent of crops every year, we surveyed 80 of them. We built an app that predicts rain using phone sensors, 3 times faster than others. We have 400 paying customers, grew from 90 in 4 months. We are raising 2 crore to hire engineers and reach 5000 farmers in 12 months.'), ...sil });
  assert.ok(b.overall > a.overall + 1, `${a.overall} vs ${b.overall}`);
  const ask = (r) => r.scores[3].score; assert.equal(ask(a), 1); assert.equal(ask(b), 5);
});
test('section tagging on two invented scripts (smoke test, not validation)', () => {
  const S = [
    ['hook|Imagine waiting nine hours for a blood test.', 'problem|Patients in small towns struggle with this every day.', 'problem|Labs are far and reports get lost.', 'solution|We built a kit that nurses use at home.', 'solution|It sends results to the phone automatically.', 'market|The diagnostics market in India is twelve billion dollars.', 'traction|We ran pilots in three clinics and 210 patients signed up.', 'model|We charge 150 rupees per test with a 40 percent margin.', 'team|Our team has two doctors and an engineer.', 'ask|We are raising 80 lakh to reach 50 clinics.'],
    ['hook|Aapne kabhi bus ke liye ek ghanta wait kiya hai?', 'problem|College students har din is dikkat se pareshan hain.', 'solution|Humne ek app banaya jo live location batata hai.', 'solution|Driver ko kuch nahi karna padta.', 'market|Yeh market paanch hazaar crore ka hai.', 'traction|Abhi tak do hazaar students isko use karte hain.', 'model|Hum college se per month subscription lete hain.', 'team|Meri team mein teen engineers hain.', 'ask|Humein bees lakh ki funding chahiye.'],
  ];
  const tp = {}, fp = {}, fn = {};
  for (const s of S) { const u = tagSections(s.map((l) => ({ text: l.split('|')[1] }))); s.forEach((l, i) => { const g = l.split('|')[0], p = u[i].section; if (g === p) tp[g] = (tp[g] || 0) + 1; else { fp[p] = (fp[p] || 0) + 1; fn[g] = (fn[g] || 0) + 1; } }); }
  const f = SECTIONS.slice(0, 8).map((s) => (2 * (tp[s] || 0)) / (2 * (tp[s] || 0) + (fp[s] || 0) + (fn[s] || 0) || 1)), m = f.reduce((a, b) => a + b) / 8;
  console.log('  macro-F1 on invented scripts:', m.toFixed(2)); assert.ok(m >= 0.7);
});
test('skipped lines (a judge speaking) leave the baseline and scores', () => {
  const d = demo(), units = analyze(d).units; units[13].section = 'skip'; units[14].section = 'skip'; units[15].section = 'skip';
  assert.equal(analyze({ ...d, units }).scores[3].score, 1);
});
test('guide switches to your own best pitches after eight ratings', () => {
  const r = analyze(demo()), p = Array.from({ length: 8 }, (_, i) => ({ human: 1 + i / 2, r }));
  assert.equal(guideFrom(p.slice(1)), GUIDE); assert.match(guideFrom(p).source, /2 best/);
});
test('sentence-only times still give ordered word times', () => {
  const w = spread('one two three four', 0, 2, new Float32Array(300).fill(60)); assert.equal(w.length, 4); w.slice(1).forEach((x, i) => assert.ok(x.s >= w[i].s));
});
test('research metrics match known values', () => {
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1); assert.equal(spearman([1, 2, 3], [3, 2, 1]), -1);
  assert.equal(ndcg([3, 2, 1], [5, 3, 1]), 1); assert.equal(alpha([[1, 1], [5, 5], [3, 3]]), 1); assert.ok(alpha([[1, 5], [5, 1], [2, 4]]) < 0);
  const [lo, hi] = bootstrap(spearman, [1, 2, 3, 4, 5, 6], [1, 3, 2, 4, 6, 5]); assert.ok(lo <= hi && hi <= 1);
});

// Real output of the Hinglish speech model on synthetic Hindi voices, mistakes included. Its spelling differs from common usage (hamne, banaaya, chaahie).
const HINGLISH = [
  [['hook', 'Pichhale saal mere uncle ke dukaan mein divaali par chaalis customer vaapas chale gae.'], ['problem', 'Chhote dukaandaaron ko har din stock ki problem hoti hai.'], ['problem', 'Hamne saath dukaandaaron se baat ki aur unmen se chaalis ne yahi bola.'], ['solution', 'Islie hamne ek app banaaya jo bill ki photo se bataata hai ki kal kya order karna hai.'], ['market', 'India mein aisi baarah million dukaanen hain aur yah market bahut bada hai.'], ['traction', 'Ab tak adtis dukaanen hamaare pain customer hain aur tin mahine pahle sirph northean.'], ['model', 'Hamaar mahine do sau rupe charge karte hain.'], ['team', 'Hamaari team mein ek engineer hai aur mainne chhah saal retail mein kaam kiya hai.'], ['ask', 'Hamen pachaas laakh rupe ki funding chaahie jisse ham do engineer hire karenge.']],
  [['hook', 'Meri mummy rose tin ghante sirph paani ki taykar ka intazaar karti thi.'], ['problem', 'Shahar ke laakhon parivaaron ko garmi mein yahi pareshaani hoti hai.'], ['problem', 'Ek ghar har mahine aath sau rupe paani par barbaad karta hai.'], ['solution', 'Hamaara device tanki mein lagta hai aur phone par bataata hai ki paani kab khatm hoga.'], ['solution', 'Yah baaki sensor se aadha sakta hai.'], ['market', 'Bhaarat mein paanch karod ghar is market mein aate hain.'], ['traction', 'Pichhale chhah mahine mein do sau gharon ne ise kharida hai aur sales har mahine badh rahi hai.'], ['model', 'Ham ek device par tin sau rupe kamaate hain.'], ['team', 'Mera naam nahin hai aur Meri ko phaangadhanik das saal hardware banaaya hai.'], ['ask', 'Ham ek karod rupe ka nivesh chaahte hain taaki abhi saal tak das hazaar gharon tak pahunche.']],
];
test('Hinglish as the speech model really spells it', () => {
  for (const lines of HINGLISH) {
    const words = say(lines.map((l) => l[1]).join(' ')), n = 10000, r = analyze({ words, f0: new Float32Array(n).fill(150), db: new Float32Array(n).fill(60) });
    assert.deepEqual(r.units.map((u) => u.section), lines.map((l) => l[0]));
    const s = Object.fromEntries(r.scores.map((x) => [x.name, x.score])); assert.ok(s.Problem >= 4 && s.Solution >= 3 && s.Traction >= 4 && s.Ask >= 4, JSON.stringify(s));
  }
});
test('word edges are pulled out of the silence and stray symbols join the word before', () => {
  const db = new Float32Array(300).fill(30); db.fill(65, 20, 100); db.fill(65, 180, 260);
  const w = tidy([{ w: '40', s: 0, e: 1.2 }, { w: '%', s: 1.2, e: 1.4 }, { w: 'margin.', s: 1.4, e: 2.9 }], db);
  assert.deepEqual(w.map((x) => x.w), ['40%', 'margin.']); assert.ok(Math.abs(w[0].s - 0.2) < 0.02 && Math.abs(w[0].e - 1) < 0.02 && Math.abs(w[1].s - 1.8) < 0.02 && Math.abs(w[1].e - 2.6) < 0.02);
});
