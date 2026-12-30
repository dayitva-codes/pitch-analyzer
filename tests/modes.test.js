import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/analyze.js';
import { compare } from '../src/insights.js';
import { MODES } from '../src/modes.js';
import { demo } from '../src/demo.js';

// Plain speech at an even pace: enough to check what the words lead to.
const talk = (text, mode) => {
  let s = 0.3; const words = text.split(/\s+/).map((w) => { const x = { w, s, e: s + 0.28 }; s += /[.?!]$/.test(w) ? 0.95 : 0.36; return x; });
  const n = Math.ceil(s * 100) + 50; return { id: 'x', words, mode, f0: Float32Array.from({ length: n }, (_, i) => 150 + 25 * Math.sin(i / 40)), db: Float32Array.from({ length: n }, () => 60), ratings: [] };
};
const SAY = {
  pitch: 'Imagine losing a sale every hour. Shop owners waste two hours a day counting stock by hand. We built an app that counts stock from one photo. Unlike billing software it needs no scanner. Forty shops are paying customers, up from ten last month. We are raising fifty lakh rupees to reach five hundred shops by June.',
  sales: 'Thanks for your time today. Your team told me you lose six hours a week chasing invoices. That costs you about forty thousand rupees a month. Our software sends every reminder for you automatically. It cuts late payments by thirty percent. A customer like you, Mehta Traders, got paid eleven days faster in two months. Can we book a trial for your team on Tuesday?',
  interview: 'In my last job at a bakery chain our delivery app kept failing. We had three weeks before Diwali and orders were dropping. I was responsible for the fix. I decided to log every failure first, then I rewrote the payment step because it caused most of them. As a result failures dropped from nine percent to one percent. I learned to measure before changing code. That is why this role interests me, because your team works on reliability.',
  talk: 'What if you could remember every name you hear? The idea is simple: say the name back within ten seconds. This matters because names open doors. A study of two hundred students found that repeating a name doubled recall. For example, my friend Asha met thirty people in one evening and remembered twenty eight. So remember one thing: say it back. Try it with the next person you meet.',
};
for (const [mode, text] of Object.entries(SAY)) test(`${mode}: a good talk scores well, and better than a vague one`, () => {
  const r = analyze(talk(text, mode)), bad = analyze(talk('So um yeah I think we are kind of doing some things. Basically it is maybe going to be good. I guess people sort of like it. Hopefully it works out in the end somehow.', mode));
  const content = (x) => x.scores.filter((s) => s.name !== 'Delivery').reduce((t, s) => t + s.score, 0) / 4;
  assert.deepEqual(r.scores.map((s) => s.name), MODES[mode].criteria); assert.ok(content(r) >= 3.5, `${mode} ${JSON.stringify(r.scores.map((s) => [s.name, s.score, s.checks.filter((c) => !c.ok).map((c) => c.label)]))} ${r.units.map((u) => u.section)}`); assert.ok(content(r) - content(bad) >= 1.5, `${content(r)} ${content(bad)}`);
  assert.ok(bad.verbal.length >= 6 && r.verbal.length < 2, `${bad.verbal.length} ${JSON.stringify(r.verbal)}`); assert.ok(bad.questions.length >= 3); assert.ok(bad.draft.some((d) => d.lines.some((l) => l.gap)));
  for (const s of Object.keys(r.share)) assert.ok(MODES[mode].labels[s], s);
});
test('number phrases read cleanly and every time falls inside the talk', () => {
  for (const [m, text] of Object.entries(SAY)) { const r = analyze(talk(text, m)); assert.ok(r.numbers.length); for (const n of r.numbers) assert.doesNotMatch(n.text, /( and| in| of| to|,|\.)$/i, n.text); for (const x of [...r.numbers, ...r.moments]) assert.ok(x.t >= 0 && x.t <= r.words.at(-1).e); }
});
test('comparing a talk with itself shows no change', () => { const r = analyze(demo()); assert.ok(compare(r, r).length > 5); for (const x of compare(r, r)) assert.ok(Math.abs(x.up) < 1e-9, x.name); });
