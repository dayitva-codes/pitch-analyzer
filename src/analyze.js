// Words + voice -> units, sections, checklist scores, tips, gaps. Pure functions, no DOM.
import { HOP, median, quantile } from './prosody.js';
import { has, MODES, NUM } from './modes.js';
import { insights } from './insights.js';

export const SECTIONS = ['hook', 'problem', 'solution', 'market', 'traction', 'model', 'team', 'ask', 'other'];
export const CRITERIA = MODES.pitch.criteria;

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
export function tagSections(units, mode = 'pitch') {
  const n = SECTIONS.length, { lex, labels } = MODES[mode];
  let prev = null;
  const back = units.map((u, i) => {
    const em = SECTIONS.map((s) => {
      if (s === 'other') return 0.25;
      if (s === 'hook') return i === 0 ? 1.6 : i === 1 ? 0.5 : 0;
      if (!lex[s] || !labels[s]) return -9;
      return Math.min(4, lex[s].reduce((t, [re, w]) => t + (has(u, re) ? w : 0), 0));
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
  share: MODES.pitch.share,
  wpm: [120, 170], range: [5, 14], pauses: [6, 20],
};

export function defaultScore(r) {
  const { units, voice, guide } = r, live = units.filter((u) => u.section !== 'skip');
  const c = {
    find: (sec, re) => live.find((u) => u.section === sec && (!re || has(u, re))),
    any: (re) => live.find((u) => has(u, re)),
    early: (sec, s) => live.find((u) => u.section === sec && u.words[0].s - live[0].words[0].s <= s),
    twice: (sec) => { const l = live.filter((u) => u.section === sec); return l.length > 1 && l.at(-1).words[0].s - l[0].words[0].s > 15 ? l.at(-1) : undefined; },
  };
  const M = MODES[r.mode], out = M.criteria.slice(0, 4).map((name) => {
    const checks = M.checks[name].map(([label, test, tip]) => {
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
  const g = r.guide, list = [], cap = (s) => MODES[r.mode].labels[s] || s;
  for (const [s, want] of Object.entries(g.share)) {
    const got = r.share[s] || 0;
    if (Math.abs(got - want) > 0.03) list.push({ size: got ? Math.abs(Math.log2(got / want)) : 2.5, text: got ? `${cap(s)} takes ${pct(got)} of your time; the guide is about ${pct(want)}.` : `No ${cap(s).toLowerCase()} section found; the guide gives it about ${pct(want)}.` });
  }
  const band = (v, [a, b], name, unit) => { if (v < a || v > b) list.push({ size: 1.5 * Math.abs(Math.log2(Math.max(v, 0.1) / (v < a ? a : b))) + 0.6, text: `${name} is ${v.toFixed(0)} ${unit}; the guide is ${a.toFixed(0)} to ${b.toFixed(0)}.` }); };
  band(r.voice.wpm, g.wpm, 'Pace', 'words a minute'); band(r.voice.range, g.range, 'Pitch range', 'semitones'); band(r.voice.pausesPerMin, g.pauses, 'Pausing', 'pauses a minute');
  return list.sort((a, b) => b.size - a.size).slice(0, 3);
}
const pct = (v) => `${Math.round(v * 100)}%`;
export { pct };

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
  const mode = MODES[rec.mode] ? rec.mode : 'pitch';
  if (guide.source === 'default') guide = { ...guide, share: MODES[mode].share };
  const words = cleanWords(rec.words);
  const units = (rec.units || toUnits(words)).map(({ words: ws, text, section }) => ({ words: ws, text, section }));
  if (!units.length) throw new Error('No words were found in this recording.');
  for (const u of units) if (u.section !== 'skip' && !MODES[mode].labels[u.section]) u.section = undefined;
  tagSections(units, mode);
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
    mode, units, base, dur, guide, share: Object.fromEntries(Object.entries(time).map(([k, v]) => [k, v / total])),
    voice: { wpm: (all.length / dur) * 60, range: st.length ? quantile(st, 0.9) - quantile(st, 0.1) : 0, pausesPerMin: (between.filter((g) => g > 0.3).length / dur) * 60, syl: median(used.map((u) => u.f.syl)) },
    odd: words.filter((w) => w.odd).length / words.length,
  };
  r.scores = defaultScore(r);
  if (rec.llm) r.scores = r.scores.map((s) => (rec.llm[s.name] ? { ...s, rule: s.score, ...rec.llm[s.name] } : s));
  r.overall = r.scores.reduce((t, s) => t + s.score, 0) / r.scores.length;
  r.gaps = gaps(r); r.tips = tips(r); r.words = all;
  Object.assign(r, insights(r));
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
