// The detail layer: fillers, numbers, the opening, moments on the timeline, likely questions and a next draft. Pure functions, no DOM.
import { median, quantile } from './prosody.js';
import { asked, has, MODES, NUM, question, rx } from './modes.js';

const key = (w) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}' ]/gu, '');
const list = (s) => new Set(s.split('|'));
const FILLER = list('um|uh|uhm|umm|hmm|erm|er|basically|actually|literally|obviously|you know|i mean|sort of|kind of|matlab|yaani|yani|wagairah|vagairah|and stuff|or something');
const HEDGE = list('i think|i guess|i believe|maybe|perhaps|probably|hopefully|might|somehow|we hope|try to|trying to|a little bit|a bit|shayad|ho sakta hai|not sure');
const STOP = list("the|and|for|that|this|with|have|has|are|was|were|they|them|their|from|you|your|our|will|can|not|but|all|one|who|what|when|which|there|into|over|than|then|also|more|very|just|about|because|been|had|his|her|she|him|its|it's|get|how|out|hai|hain|mein|main|aur|yah|yeh|kar|karte|karta|karti|hota|hoti|liye|isko|kya|bhi|hamne|humne|hum|ham|hamare|hamaare|hamaara|apne|raha|rahi|rahe|wala|wale|gaya|gaye|tha|thi|the|sakta|sakte|unke|unki|iske|koi|kuch|ek|se|ko|ka|ki|ke|we|to|of|in|a|an|is|it|i|on|at|by|as|or|so|be|do|if|us|my|me|he|no|two|three|lakh|crore|million|hundred|thousand|percent|rupees|like");

// Whisper leaves out many "um"s, so these counts are a minimum.
export function verbal(words) {
  const k = words.map((w) => key(w.w)), out = [];
  for (let i = 0; i < k.length; i++) {
    for (let n = Math.min(3, k.length - i); n > 0; n--) {
      const p = k.slice(i, i + n).join(' '), like = n === 1 && p === 'like' && /,$/.test(words[i - 1]?.w ?? '') && /,$/.test(words[i].w);
      const kind = FILLER.has(p) || like ? 'filler' : HEDGE.has(p) ? 'hedge' : null;
      if (kind) { out.push({ kind, text: p, t: words[i].s, i, n }); i += n - 1; break; }
    }
  }
  return out;
}

function numbers(units) {
  const out = [];
  for (const u of units) {
    for (let i = 0; i < u.words.length; i++) {
      const isNum = (j) => u.words[j] && NUM.test(key(u.words[j].w).trim()) && !/^(one|half)$/.test(key(u.words[j].w));
      if (!isNum(i)) continue;
      let j = i; while (isNum(j + 1)) j++;
      const ws = u.words.slice(i, j + 1), after = (u.words[j + 1]?.s ?? ws.at(-1).e + 0.6) - ws.at(-1).e;
      const lift = Math.max(...ws.map((w) => w.db)) > 0.8 || Math.max(...ws.map((w) => w.st ?? -9)) > 1;
      out.push({ text: u.words.slice(i, Math.min(u.words.length, j + 3)).map((w) => w.w).join(' ').replace(/[.,;:!?] .*$/, '').replace(/( (and|or|in|of|to|for|from|with|on|at|by|the|a|an|is|are|was|were|we|i|they|it|that|this|up|so|but|as|our|ke|ki|ka|ko|se|mein|me|hai|aur))+$/i, '').replace(/[.,;:!?]$/, ''), t: ws[0].s, landed: lift || after > 0.3 });
      i = j;
    }
  }
  return out;
}

// Pace, movement and loudness in 12-second windows.
export function series(words, step = 3, span = 12) {
  const a = words[0].s, b = words.at(-1).e, out = [];
  for (let t = a; t < Math.max(a + 1, b - span / 2); t += step) {
    const ws = words.filter((w) => w.s >= t && w.s < t + span); if (ws.length < 5) continue;
    const st = ws.map((w) => w.st).filter((v) => v != null), len = Math.min(span, b - t);
    out.push({ t, e: t + len, pace: (ws.length / len) * 60, move: st.length > 4 ? quantile(st, 0.9) - quantile(st, 0.1) : null, loud: median(ws.map((w) => w.db)) });
  }
  return out;
}

const pick = (a, f) => a.reduce((m, x) => (m == null || f(x) > f(m) ? x : m), null);
function moments(r, live) {
  const s = r.series, w = r.words, out = [], add = (kind, x, title, text) => out.push({ kind, t: x.t, e: x.e, title, text });
  if (!s.length) return out;
  const fast = pick(s, (x) => x.pace), flat = pick(s.filter((x) => x.move != null), (x) => -x.move), high = pick(s, (x) => x.loud * 0.5 + (x.move ?? 0)), quiet = pick(s, (x) => -x.loud);
  add('good', high, 'Your best stretch', 'Your voice moves and carries most here. Use this energy for the lines you want remembered.');
  if (fast.pace > r.guide.wpm[1]) add('fix', fast, `You rush, ${Math.round(fast.pace)} words a minute`, 'Cut a sentence here rather than speaking faster.');
  if (flat && flat.move < 3.5 && flat !== high) add('fix', flat, 'Your voice goes flat', `It moves only ${flat.move.toFixed(1)} semitones for ${Math.round(flat.e - flat.t)} seconds. Pick one word per sentence and lift it.`);
  if (quiet.loud < -2.5) add('fix', quiet, 'You fade out', `${Math.abs(quiet.loud).toFixed(0)} dB below your usual level. Listeners read this as doubt.`);
  const gaps = w.slice(1).map((x, i) => ({ t: w[i].e, e: x.s, before: w[i] })).filter((g) => g.e - g.t > 1.6), long = pick(gaps, (g) => g.e - g.t);
  if (long) add(/[.?!।]$/.test(long.before.w) ? 'good' : 'fix', long, `${(long.e - long.t).toFixed(1)} seconds of silence`, /[.?!।]$/.test(long.before.w) ? 'It falls after a full sentence, so it works as emphasis.' : 'It falls in the middle of a sentence, so it sounds like a lost thread.');
  const wordy = pick(live, (u) => u.words.length);
  if (wordy.words.length > 24) add('fix', { t: wordy.words[0].s, e: wordy.words.at(-1).e }, `One sentence runs ${wordy.words.length} words`, 'Split it in two. Say the first half, stop, then say the second.');
  return out.sort((a, b) => a.t - b.t);
}

const GREET = rx('hello|hi|hey|good (?:morning|afternoon|evening)|namast[ea]|my name is|mera nam|thank you|thanks|welcome', 'नमस्ते');
function opening(r, live) {
  const t0 = live[0].words[0].s, at = (s) => { const u = live.find((x) => x.section === s); return u ? u.words[0].s - t0 : null; };
  const first = live[0], two = live.slice(0, 2), L = MODES[r.mode].labels;
  const type = GREET.test(first.text) ? 'greeting' : two.some((u) => /\?/.test(u.text)) ? 'question' : two.some((u) => has(u, NUM)) ? 'number' : two.some((u) => has(u, rx('imagine|when|last|my|uncle|mother|father|friend|once|socho|pi[ch]*le|mere|meri|mummy'))) ? 'story' : 'statement';
  const why = {
    greeting: 'You open with a greeting. Those are the seconds with the most attention. Open with your strongest fact, then say who you are.',
    question: 'You open with a question, which makes people answer in their heads. Pause after it.', number: 'You open with a number. Give it a second of silence so it registers.',
    story: 'You open with a person and a scene. Keep it under fifteen seconds.', statement: 'You open with a plain statement. A question, a number or one person’s story would give people a reason to keep listening.',
  }[type];
  return { type, good: type === 'question' || type === 'number' || type === 'story', why, quote: first.text, t: t0, need: at('problem'), offer: at('solution'), needName: L.problem, offerName: L.solution };
}

function questions(r) {
  const out = [], L = MODES[r.mode].labels;
  for (const s of r.scores) (s.checks || []).forEach((k, i) => { const q = !k.ok && question(s.name, i); if (q) out.push({ q, a: k.tip, from: s.name, weight: 5 - s.score + (i === 0 ? 2 : 0) }); });
  if (r.mode === 'pitch') for (const [s, q, a] of [['market', 'How big can this get?', 'Count it from the bottom up: customers you can reach times what each pays in a year.'], ['model', 'How do you make money?', 'Say who pays, how much and how often, in one sentence.'], ['team', 'Why are you the right people?', 'Give one fact per founder that nobody else in the room could say.']]) if (!r.share[s]) out.push({ q, a, from: L[s], weight: 4 });
  return [...out.sort((a, b) => b.weight - a.weight).slice(0, 5), ...asked(r.mode).map(([q, a]) => ({ q, a, from: 'Asked nearly every time' }))];
}

// The same words in the usual order, without fillers, and with a marked blank wherever a fact is missing.
function draft(r, live) {
  const M = MODES[r.mode], by = {}; let last = 'hook';
  for (const u of live) {
    const drop = new Set(verbal(u.words).filter((v) => v.kind === 'filler').flatMap((v) => Array.from({ length: v.n }, (_, j) => v.i + j)));
    const text = u.words.filter((_, i) => !drop.has(i)).map((w) => w.w).join(' ').replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    if (u.section !== 'other') last = u.section;
    if (text) (by[last] ??= []).push({ text });
  }
  for (const s of r.scores) if (M.at[s.name] && s.checks) for (const k of s.checks) if (!k.ok && k.tip) (by[M.at[s.name]] ??= []).push({ gap: k.tip });
  for (const s of M.order) if (!by[s] && M.share[s]) by[s] = [{ gap: s === 'hook' ? 'Open with a question, a number or one person’s story.' : `Add one sentence for ${M.labels[s].toLowerCase()}.` }];
  return M.order.filter((s) => by[s]).map((s) => ({ section: s, lines: by[s] }));
}

export function insights(r) {
  const live = r.units.filter((u) => u.section !== 'skip'), use = live.length ? live : r.units, mins = r.dur / 60, v = verbal(r.words), count = {};
  for (const w of r.words) { const k = key(w.w).replace(/'s$/, ''); if (k.length > 3 && !STOP.has(k) && !NUM.test(k)) (count[k] ??= []).push(w.s); }
  r.series = series(r.words);
  return {
    series: r.series, verbal: v, fillersPerMin: v.filter((x) => x.kind === 'filler').length / mins,
    repeats: Object.entries(count).filter(([, a]) => a.length >= Math.max(4, mins * 1.5)).sort((a, b) => b[1].length - a[1].length).slice(0, 4).map(([word, a]) => ({ word, n: a.length, t: a[0] })),
    numbers: numbers(use), moments: moments(r, use), opening: opening(r, use), questions: questions(r), draft: draft(r, use),
    sentence: median(use.map((u) => u.words.length)),
  };
}

// What changed since an earlier take of the same talk.
export const compare = (now, then) => [
  ...now.scores.filter((s) => then.scores.some((x) => x.name === s.name)).map((s) => { const b = then.scores.find((x) => x.name === s.name).score; return { name: s.name, a: b, b: s.score, unit: '/5', up: s.score - b }; }),
  { name: 'Pitch range', a: then.voice.range, b: now.voice.range, unit: ' semitones', up: now.voice.range - then.voice.range, d: 1 },
  { name: 'Fillers a minute', a: then.fillersPerMin, b: now.fillersPerMin, unit: '', up: then.fillersPerMin - now.fillersPerMin, d: 1 },
  { name: 'Words a minute', a: then.voice.wpm, b: now.voice.wpm, unit: '', up: 0, d: 0 },
];
