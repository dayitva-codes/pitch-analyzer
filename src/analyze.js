// Words + voice -> units, sections, checklist scores, tips, gaps. Pure functions, no DOM.
import { HOP, median, quantile } from './prosody.js';

export const SECTIONS = ['hook', 'problem', 'solution', 'market', 'traction', 'model', 'team', 'ask', 'other'];
export const CRITERIA = ['Problem', 'Solution', 'Traction', 'Ask', 'Delivery'];

const rx = (latin, dev) => new RegExp(`\\b(?:${latin})\\b${dev ? `|${dev}` : ''}`, 'i');
// Romanised Hindi has no fixed spelling (banaya, banaaya; hazaar, hajaar). Match the text as written plus a folded copy; Hindi words below use the folded form.
const fold = (s) => s.toLowerCase().replace(/a{2,}/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/chh/g, 'ch').replace(/ph/g, 'f').replace(/z/g, 'j').replace(/\bhum(?=ne|ar|en|ko|\b)/g, 'ham').replace(/\bpeh/g, 'pah');
const has = (u, re) => re.test((u.hay ??= `${u.text}\n${fold(u.text)}`));
const NUM = rx('\\d[\\d,.]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|lakhs?|crores?|hajar|percent|half|tin|char|panch|che|chah|ath|nau|das|dus|gyarah|barah|pandrah|bis|tis|chalis|pachas|sattar|assi|nabbe|sau|karod|pratishat', '[०-९]|लाख|करोड़|हज़ार|हजार|प्रतिशत|सौ');
const MONEY = rx('rupees?|rs|inr|dollars?|usd|lakhs?|crores?|million|billion|\\d+k|rupa?y?e|rupaye|rupay|karod', '[₹$€£]|रुपये|करोड़|लाख');
const TIME = rx('days?|weeks?|months?|quarters?|years?|since|january|february|march|april|june|july|august|september|october|november|december|20[2-3]\\d|mahin\\w*|sal|salon|hafte|hafton', 'महीने|साल|हफ्ते');
const LEX = {
  problem: [[rx('problems?|pain|struggl\\w*|suffer\\w*|wast(?:e|ed|es|ing)|los(?:e|es|ing)|frustrat\\w*|broken|difficult|expensive|unable|cannot|can\'t|stuck|dikkat|pareshan\\w*|samasya|mushkil|nuksan|barbad', 'समस्या|परेशान|दिक्कत|मुश्किल|नुकसान'), 2], [rx('every (?:day|year|month|week)|still|manual(?:ly)?|because|har (?:din|sal|mahine)|today|interviewed|spoke (?:to|with)|bat ki|puch?a'), 0.7]],
  solution: [[rx('solution|solves?|we (?:built|build|made|created|developed)|our (?:app|platform|product|tool|system|device|software)|introducing|hamar[ai] (?:app|platform|product|device)|bana(?:ya|yi|ye|i|e)|taiyar ki\\w*|samadhan', 'समाधान|बनाया|बनाई|हमारा ऐप|हमारी ऐप'), 2], [rx('automatic\\w*|scans?|works? by|using|connects?|predicts?|one tap|simply|unlike|instead of|features?'), 0.9]],
  market: [[rx('market|tam|sam|som|industry|opportunity|segment|bajar|market size', 'बाज़ार|बाजार|मार्केट'), 2.2], [rx('billion|there are|worldwide|across india|globally|growing at|cagr'), 1]],
  traction: [[rx('traction|paying|pilots?|sign(?:ed)? ?ups?|active users?|repeat|retention|launched|grew|growth|month on month|waitlist|orders|already (?:have|using)|abhi tak|ab tak|grahak\\w*|kharid\\w*|badh rah\\w*|sold|doubled|tripled', 'अब तक|ग्राहक|खरीद|बढ़ रह'), 2], [rx('users?|customers?|shops? (?:use|pay)|revenue|sales|so far|pich[ae]?le|last (?:month|quarter|year)|in (?:the )?(?:last|past)'), 1]],
  model: [[rx('business model|we charge|charge|subscription|commission|per (?:month|user|order|shop|seat|transaction)|pricing|margins?|we (?:make|earn) money|unit economics|freemium|kamate|kamai|kamate hain', 'कमीशन|सब्सक्रिप्शन'), 2.2]],
  team: [[rx('team|co-?founders?|my name is|i am an? |i\'m an? |years of experience|previously|worked (?:at|in|for)|engineers?|advisors?|background|mera nam|kam kiya|anubhav', 'टीम|मेरा नाम'), 2]],
  ask: [[rx('raising|raise|seeking|asking for|we (?:need|are looking for)|looking for|investment|invest|funding|seed round|equity|chahi?y?e|chahte|nivesh', 'निवेश|चाहिए|फंडिंग'), 2.2], [rx('will use|use (?:this|the) (?:money|fund\\w*)|runway|join us|help us|to hire|jisse|karenge|lagaye?nge', 'जिससे|करेंगे'), 1.2]],
};

const DEV = /[\u0900-\u097F]/;
export function syllables(w) {
  if (DEV.test(w)) return Math.max(1, (w.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length - (w.match(/\u094D/g) || []).length - (w.length > 2 && /[\u0915-\u0939]$/.test(w) ? 1 : 0));
  if (/\d/.test(w)) return Math.max(1, w.replace(/\D/g, '').length * 1.6);
  return Math.max(1, (w.toLowerCase().replace(/e\b/, '').match(/[aeiouy]+/g) || []).length);
}

// Blueprint risk "missing or odd word times": repair overlaps and flag the rest so timing features skip them.
export function cleanWords(words) {
  return words.filter((w) => w.w.trim()).map((w, i, a) => {
    const s = Math.max(w.s, a[i - 1]?.s ?? 0), next = a[i + 1]?.s ?? Infinity;
    let e = Math.min(w.e ?? s + 0.3, next > s ? next : Infinity);
    const odd = !(e > s + 0.02) || e - s > 1.6;
    if (odd) e = Math.min(s + 0.09 + 0.14 * syllables(w.w), next > s ? next : Infinity);
    return { w: w.w.trim(), s, e, ...(odd && { odd: true }) };
  });
}

export function toUnits(words) {
  const units = [];
  let cur = [];
  words.forEach((w, i) => {
    cur.push(w);
    const gap = (words[i + 1]?.s ?? Infinity) - w.e;
    if (/[.?!।]$/.test(w.w) || (gap > 0.6 && cur.length > 4) || cur.length >= 30) { units.push(cur); cur = []; }
  });
  if (cur.length) units.push(cur);
  return units.map((ws) => ({ words: ws, text: ws.map((w) => w.w).join(' ') }));
}

// Viterbi over sentence labels: keywords score each label, switching costs, going backwards costs more.
export function tagSections(units) {
  const n = SECTIONS.length;
  let prev = null;
  const back = units.map((u, i) => {
    const em = SECTIONS.map((s) => {
      if (s === 'other') return 0.25;
      if (s === 'hook') return i === 0 ? 1.6 : i === 1 ? 0.5 : 0;
      return Math.min(4, LEX[s].reduce((t, [re, w]) => t + (has(u, re) ? w : 0), 0));
    });
    if (!prev) { prev = em; return null; }
    const b = [], next = em.map((e, j) => {
      let best = -1e9;
      for (let k = 0; k < n; k++) {
        const v = prev[k] - (k === j ? 0 : j === 0 ? 3 : j > k ? 0.9 : 1.5);
        if (v > best) { best = v; b[j] = k; }
      }
      return best + e;
    });
    prev = next;
    return b;
  });
  let j = prev ? prev.indexOf(Math.max(...prev)) : 0;
  for (let i = units.length - 1; i >= 0; i--) { units[i].section ??= SECTIONS[j]; if (i) j = back[i][j]; }
  return units;
}

const slice = (a, s, e) => a.subarray(Math.max(0, Math.floor(s / HOP)), Math.max(0, Math.ceil(e / HOP)));

function features(ws, f0, db, base) {
  const s = ws[0].s, e = ws.at(-1).e, st = [], loud = [];
  for (const w of ws) {
    for (const h of slice(f0, w.s, w.e)) if (h > 0) st.push(12 * Math.log2(h / base.f0));
    loud.push(...slice(db, w.s, w.e));
  }
  const gaps = ws.slice(1).map((w, i) => w.s - ws[i].e), ok = ws.filter((w) => !w.odd);
  const talk = ok.reduce((t, w) => t + w.e - w.s, 0) || 1;
  return {
    level: st.length > 9 ? median(st) : 0,
    range: st.length > 9 ? quantile(st, 0.9) - quantile(st, 0.1) : null,
    loud: loud.length ? median(loud) - base.db : 0,
    wps: ws.length / Math.max(0.3, e - s),
    syl: ok.reduce((t, w) => t + syllables(w.w), 0) / talk,
    pauses: gaps.filter((g) => g > 0.3).length,
    long: gaps.filter((g) => g > 1).length,
  };
}

// Starting guide only: sensible defaults, not research findings. Replaced by your own top quarter once 8 pitches are rated.
export const GUIDE = {
  source: 'default',
  share: { hook: 0.08, problem: 0.17, solution: 0.22, market: 0.1, traction: 0.16, model: 0.1, team: 0.08, ask: 0.09 },
  wpm: [120, 170], range: [5, 14], pauses: [6, 20],
};

const CHECKS = {
  Problem: [
    ['States a problem', (c) => c.find('problem')],
    ['Says who has it', (c) => c.find('problem', rx('farmers?|shops?|shopkeepers?|students?|patients?|doctors?|teachers?|parents?|women|men|people|owners?|founders?|teams?|companies|businesses|sellers?|drivers?|workers?|kisan\\w*|dukandar\\w*|customers?|stores?|hospitals?|schools?|restaurants?|log|logon|chatr\\w*|marij\\w*|parivar\\w*|mahila\\w*', 'किसान|दुकानदार|लोग|छात्र')), 'Name the exact person with the problem in one phrase, such as “small grocery shop owners in tier-2 cities”.'],
    ['Puts a number on it', (c) => c.find('problem', NUM), 'Add what the problem costs that person: rupees, hours or orders lost per week.'],
    ['Gives proof', (c) => c.find('problem', rx('survey\\w*|interview\\w*|spoke|talked|asked|visited|study|studies|report\\w*|according|research|data|found that|bat ki|puch?a', 'सर्वे|बात की')) || c.find('hook', rx('survey\\w*|interview\\w*|spoke|visited|asked')), 'Say how you know it is real: “we interviewed 40 owners and 31 said the same thing”.'],
  ],
  Solution: [
    ['Says what you built', (c) => c.find('solution')],
    ['Explains how it works', (c) => c.find('solution', rx('using|uses?|by|through|scans?|automatic\\w*|connects?|predicts?|sends?|tracks?|tells?|app|whatsapp|camera|sensors?|ai|model|se|karta|karti|batat[aie]|bhejt[aie]', 'ऐप|से')), 'Add one plain sentence on how it works, from what the user does to what they get.'],
    ['Beats the alternative', (c) => c.find('solution', rx('unlike|instead|better|faster|cheaper|compared|than|only one|no other|without|alternative\\w*|competitors?|others?|sast[aie]|behtar|bina|tej', 'बेहतर|सस्ता')), 'Name what people use today and say why yours beats it.'],
    ['Puts a number on the benefit', (c) => c.find('solution', NUM), 'Quantify the gain: “cuts stock-outs by 30%” beats “reduces stock-outs”.'],
  ],
  Traction: [
    ['Names a real metric', (c) => c.find('traction', rx('paying|users?|customers?|revenue|orders?|pilots?|shops?|stores?|downloads?|sign ?ups?|sales|retention|mrr|arr|waitlist|clients?|dukan\\w*|grahak\\w*', 'ग्राहक|यूज़र|दुकान')), 'Name one metric that shows use or payment: paying customers, revenue or weekly active users.'],
    ['Gives the number', (c) => c.find('traction', NUM), 'Replace “people are interested” with a count, even a small one.'],
    ['Gives the period', (c) => c.find('traction', TIME), 'Say over what period you got that number, such as “in the last 8 weeks”.'],
    ['Shows the trend', (c) => c.find('traction', rx('grew|grow\\w*|doubled|tripled|increas\\w*|up from|from .{1,24} to|month on month|week on week|every (?:week|month)|badh\\w*|dug[u]?na|pahle (?:sirf|bas|keval)', 'बढ़|दोगुना')), 'Show direction: “from 12 to 40 shops in two months”.'],
  ],
  Ask: [
    ['Makes a clear ask', (c) => c.find('ask'), 'End with one clear request. Without it, the listener does not know what to do next.'],
    ['States the amount', (c) => c.find('ask', MONEY), 'State the exact amount you want to raise.'],
    ['Says how it will be used', (c) => c.find('ask', rx('hir(?:e|ing)|to higher|use|used|spend|build|expand|marketing|engineers?|sales|team|launch|inventory|develop\\w*|karenge|lagaye?nge|kharch', 'करेंगे')), 'Split the money into two or three uses, such as “60% engineers, 40% sales”.'],
    ['Ties it to a milestone', (c) => c.find('ask', rx('reach|months|runway|by (?:the end|next|20)|milestone|goal|target|until|get to|within|pahunch\\w*|tak|lakshya', 'तक|महीने')), 'Say what the money gets you to: “500 paying shops in 12 months”.'],
  ],
};

export function defaultScore(r) {
  const { units, voice, guide } = r, live = units.filter((u) => u.section !== 'skip');
  const c = {
    find: (sec, re) => live.find((u) => u.section === sec && (!re || has(u, re))),
  };
  const out = CRITERIA.slice(0, 4).map((name) => {
    const checks = CHECKS[name].map(([label, test, tip]) => {
      const u = test(c);
      return { label, ok: !!u, tip, quote: u?.text, t: u?.words[0].s };
    });
    // Nothing else counts if the section itself is missing.
    const got = checks.filter((k) => k.ok).length;
    return { name, score: 1 + got, checks };
  });
  const keyed = live.filter((u) => has(u, NUM) || u.section === 'ask'), stressed = keyed.filter((u) => u.f.loud > 0.3 || u.f.level > 0.3);
  const flat = live.filter((u) => u.f.range != null && u.words.length > 5).sort((a, b) => a.f.range - b.f.range)[0];
  const fast = [...live].filter((u) => u.words.length > 5).sort((a, b) => b.f.syl - a.f.syl)[0];
  const at = (u) => u && { t: u.words[0].s, quote: u.text };
  const wOk = voice.wpm >= guide.wpm[0] && voice.wpm <= guide.wpm[1], dull = keyed.filter((u) => !stressed.includes(u)).sort((a, b) => a.f.loud + a.f.level - b.f.loud - b.f.level)[0];
  const checks = [
    { label: `Speaks at a followable pace (${Math.round(voice.wpm)} words a minute)`, ok: wOk, tip: voice.wpm > guide.wpm[1] ? 'You are rushing. Cut words rather than speeding up, starting with your fastest line.' : 'You are dragging. Shorten the gaps between sentences or tighten the script.', ...at(voice.wpm > guide.wpm[1] ? fast : live[0]) },
    { label: `Voice moves up and down (${voice.range.toFixed(1)} semitones)`, ok: voice.range >= guide.range[0], tip: 'Your voice stays flat. Say this line again and lift the one word that matters most.', ...at(flat) },
    { label: `Pauses between ideas (${voice.pausesPerMin.toFixed(0)} a minute)`, ok: voice.pausesPerMin >= guide.pauses[0] && voice.pausesPerMin <= guide.pauses[1], tip: voice.pausesPerMin < guide.pauses[0] ? 'Stop for a full second after your biggest claim so it lands.' : 'Frequent gaps sound like hesitation. Rehearse until sentences run through.', ...at(live[0]) },
    { label: `Stresses key points (${stressed.length} of ${keyed.length} lines with numbers or the ask)`, ok: keyed.length > 0 && stressed.length / keyed.length >= 0.5, tip: 'This line holds a key fact but you say it quieter or lower than the rest. Slow down and lift it.', ...at(dull) },
  ];
  out.push({ name: 'Delivery', score: 1 + checks.filter((k) => k.ok).length, checks });
  return out;
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export { fmt };

function gaps(r) {
  const g = r.guide, list = [];
  for (const [s, want] of Object.entries(g.share)) {
    const got = r.share[s] || 0;
    if (Math.abs(got - want) > 0.03) list.push({ size: got ? Math.abs(Math.log2(got / want)) : 2.5, text: got ? `${cap(s)} takes ${pct(got)} of your time; the guide is about ${pct(want)}.` : `No ${s} section found; the guide gives it about ${pct(want)}.` });
  }
  const band = (v, [a, b], name, unit) => { if (v < a || v > b) list.push({ size: 1.5 * Math.abs(Math.log2(Math.max(v, 0.1) / (v < a ? a : b))) + 0.6, text: `${name} is ${v.toFixed(0)} ${unit}; the guide is ${a.toFixed(0)} to ${b.toFixed(0)}.` }); };
  band(r.voice.wpm, g.wpm, 'Pace', 'words a minute'); band(r.voice.range, g.range, 'Pitch range', 'semitones'); band(r.voice.pausesPerMin, g.pauses, 'Pausing', 'pauses a minute');
  return list.sort((a, b) => b.size - a.size).slice(0, 3);
}
const cap = (s) => (s === 'model' ? 'Business model' : s[0].toUpperCase() + s.slice(1)), pct = (v) => `${Math.round(v * 100)}%`;
export { cap, pct };

function tips(r) {
  const out = [], order = [...r.scores].sort((a, b) => a.score - b.score);
  for (let round = 0; round < 4 && out.length < 3; round++) {
    for (const c of order) {
      if (out.length >= 3) break;
      const k = c.checks.filter((x) => !x.ok && x.tip)[round];
      if (k) out.push({ from: c.name, text: k.tip, t: k.t, quote: k.quote });
    }
  }
  return out;
}

// rec: { words, f0, db, units?, llm? }. Re-run freely after a hand edit; nothing here needs the audio again.
export function analyze(rec, guide = GUIDE) {
  const words = cleanWords(rec.words);
  const units = (rec.units || toUnits(words)).map(({ words: ws, text, section }) => ({ words: ws, text, section }));
  if (!units.length) throw new Error('No words were found in this recording.');
  tagSections(units);
  const own = units.filter((u) => u.section !== 'skip'), used = own.length ? own : units, all = used.flatMap((u) => u.words);
  const vf = [], vd = [];
  for (const w of all) { for (const h of slice(rec.f0, w.s, w.e)) if (h > 0) vf.push(h); vd.push(...slice(rec.db, w.s, w.e)); }
  const base = { f0: median(vf) || 150, db: median(vd) || 60 };
  for (const u of units) u.f = features(u.words, rec.f0, rec.db, base);
  for (const u of units) for (const w of u.words) {
    const h = [...slice(rec.f0, w.s, w.e)].filter((v) => v > 0);
    w.st = h.length > 2 ? 12 * Math.log2(median(h) / base.f0) : null;
    w.db = median(slice(rec.db, w.s, w.e)) - base.db || 0;
  }
  // Tags use thirds of the speaker's own range, as in the blueprint. The absolute range is kept too, or a monotone speaker would still get "high" tags.
  const third = (k, names) => { const v = used.map((u) => u.f[k]), a = quantile(v, 1 / 3), b = quantile(v, 2 / 3); return (x) => (x > b ? names[1] : x < a ? names[0] : null); };
  const T = [['level', third('level', ['low pitch', 'high pitch'])], ['loud', third('loud', ['soft', 'loud'])], ['syl', third('syl', ['slow', 'fast'])]];
  for (const u of units) u.tags = T.map(([k, f]) => f(u.f[k])).filter(Boolean);
  const st = vf.map((h) => 12 * Math.log2(h / base.f0)), dur = Math.max(1, all.at(-1).e - all[0].s);
  const between = all.slice(1).map((w, i) => w.s - all[i].e), time = {};
  used.forEach((u, i) => { time[u.section] = (time[u.section] || 0) + ((used[i + 1]?.words[0].s ?? u.words.at(-1).e) - u.words[0].s); });
  const total = Object.values(time).reduce((a, b) => a + b, 0) || 1;
  const r = {
    units, base, dur, guide, share: Object.fromEntries(Object.entries(time).map(([k, v]) => [k, v / total])),
    voice: { wpm: (all.length / dur) * 60, range: st.length ? quantile(st, 0.9) - quantile(st, 0.1) : 0, pausesPerMin: (between.filter((g) => g > 0.3).length / dur) * 60, syl: median(used.map((u) => u.f.syl)) },
    odd: words.filter((w) => w.odd).length / words.length,
  };
  r.scores = defaultScore(r);
  if (rec.llm) r.scores = r.scores.map((s) => (rec.llm[s.name] ? { ...s, rule: s.score, ...rec.llm[s.name] } : s));
  r.overall = r.scores.reduce((t, s) => t + s.score, 0) / r.scores.length;
  r.gaps = gaps(r); r.tips = tips(r);
  if (rec.llm) r.tips = r.tips.map((t) => (rec.llm[t.from]?.tip ? { ...t, text: rec.llm[t.from].tip, quote: null } : t)).filter((t, i, a) => a.findIndex((x) => x.text === t.text) === i);
  return r;
}

// Blueprint step 10: once enough pitches are rated by people, the guide comes from the best quarter of them.
export function guideFrom(list) {
  const rated = list.filter((p) => p.human).sort((a, b) => b.human - a.human);
  if (rated.length < 8) return GUIDE;
  const top = rated.slice(0, Math.max(2, Math.round(rated.length / 4))), m = (f) => median(top.map(f));
  const band = (f) => { const v = top.map(f); return [quantile(v, 0) * 0.92, quantile(v, 1) * 1.08]; };
  const share = Object.fromEntries(Object.keys(GUIDE.share).map((s) => [s, m((p) => p.r.share[s] || 0)]).filter(([, v]) => v > 0.02));
  return { source: `your ${top.length} best-rated pitches`, share, wpm: band((p) => p.r.voice.wpm), range: band((p) => p.r.voice.range), pauses: band((p) => p.r.voice.pausesPerMin) };
}

// Whisper stretches words over the silence next to them, which hides pauses. Pull edges back to where the voice is.
export function tidy(words, db) {
  const cut = Math.max(quantile(db, 0.95) - 25, quantile(db, 0.05) + 6), out = [], loud = (t) => db[Math.floor(t / HOP)] >= cut;
  for (const w of words) {
    if (!/[\p{L}\p{N}]/u.test(w.w)) { if (out.length) { out.at(-1).w += w.w.trim(); out.at(-1).e = w.e; } continue; }
    out.push({ ...w });
  }
  for (const w of out) {
    let { s, e } = w;
    while (s < e && !loud(s)) s += HOP;
    while (e > s && !loud(e - HOP)) e -= HOP;
    if (e - s > 0.05) Object.assign(w, { s, e });
  }
  return out;
}

// Fallback when a speech model gives sentence times only: share the span by syllables over the loud frames.
export function spread(text, a, b, db) {
  const ws = text.trim().split(/\s+/).filter(Boolean), fr = [], cut = quantile(slice(db, a, b), 0.3);
  for (let t = Math.floor(a / HOP); t < b / HOP; t++) if (db[t] >= cut) fr.push(t * HOP);
  if (!ws.length || !fr.length) return [];
  const tot = ws.reduce((s, w) => s + syllables(w), 0);
  let c = 0;
  return ws.map((w) => {
    const s = fr[Math.floor((c / tot) * (fr.length - 1))]; c += syllables(w);
    return { w, s, e: Math.max(s + 0.05, fr[Math.floor((c / tot) * (fr.length - 1))]) };
  });
}
