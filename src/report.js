// Draws the report as HTML. It decides nothing: every figure and every sentence of advice comes from py/pitch.
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const type = (w) => `--w:${Math.round(Math.max(62, Math.min(150, 100 + (w.db || 0) * 7)))}%;--g:${Math.round(Math.max(260, Math.min(880, 520 + (w.st || 0) * 52)))}`;
export const human = (p) => { const s = (p.ratings || []).flatMap((x) => Object.values(x.scores)); return s.length ? s.reduce((a, b) => a + b) / s.length : 0; };
const pct = (v) => `${Math.round(v * 100)}%`;
const at = (s, say = fmt(s)) => `<button class="at" data-t="${s}">${say}</button>`;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const blanks = (s) => esc(s).replace(/\[[^\]]+\]/g, '<mark>$&</mark>');
const again = (i, extra = '') => `<button class="try" data-retake="${i}"${extra}>Say it again</button>`;
const colour = (section) => (section ? `var(--${section})` : '#fff');

export function panel(r) {
  const top = r.brief.do[0];
  return `<p class="score"><b>${r.overall.toFixed(1)}</b> out of 5</p><h2>${esc(r.brief.headline)}</h2>${top ? `<p>${esc(top.text)}</p>` : ''}
    <div class="go"><a class="btn main" href="#fixes">See the report</a><button type="button" data-t="0">Watch with notes</button><button type="button" id="again">Analyse another</button></div>`;
}

export function report(r, rec, { modes, sections, other }) {
  const M = modes[r.mode], label = (s) => M.labels[s] ?? s;
  const tabs = [['fixes', 'In brief'], ['scores', 'Scores'], ['timeline', 'Timeline'], ['language', 'Your words'], ['asked', 'Questions'], ['draft', 'Next draft'], ['transcript', 'Transcript'], ...(rec.past?.length ? [['compare', 'Compare']] : [])];
  const tab = (id, body) => `<section id="${id}" role="tabpanel" aria-labelledby="tab-${id}" class="hide">${body}</section>`;
  const parts = { fixes, scores, timeline, language, asked, draft, transcript, compare };
  return `<nav class="tabs hide" role="tablist" aria-label="Report">${tabs.map(([id, name]) => `<button role="tab" id="tab-${id}" aria-controls="${id}" data-tab="${id}">${name}</button>`).join('')}</nav>
    ${rate()}${tabs.map(([id]) => tab(id, parts[id]())).join('')}
    <p class="row acts"><button id="rateBtn">Rate this talk</button><button id="export">Export JSON</button><button id="print">Print or save PDF</button>${rec.link ? `<a class="btn" href="${esc(rec.link)}" target="_blank" rel="noopener">Open the source</a>` : ''}${rec.id === 'demo' ? '' : '<button id="del">Delete</button>'}</p>
    ${rec.ratings?.length ? `<p class="small hide">People’s average: ${human(rec).toFixed(1)} from ${count(rec.ratings.length, 'rating')}.</p>` : ''}`;

  // The whole report in one screen: the score, three things to do, one thing to keep.
  function fixes() {
    const b = r.brief, q = rec.quality, n = ['', 'this change', 'these two changes', 'these three changes'][b.do.length], warn = [];
    if (q?.clip > 0.001) warn.push('The recording is distorted in places, so loudness is less reliable. Move back from the microphone.');
    if (q?.snr < 15) warn.push('There is a lot of background noise or music, so pitch and pauses are less reliable.');
    if (r.odd > 0.08) warn.push(`${pct(r.odd)} of word times looked wrong and were left out of pace figures.`);
    return `<div class="sum"><p class="overall"><b>${r.overall.toFixed(1)}</b><span>out of 5</span></p>
      <div><p class="name">${esc(rec.name)}${rec.id === 'demo' ? '. Invented script with generated voice data and no sound.' : ''}</p><h2>${esc(b.headline)}</h2>
      ${b.could ? `<p class="could"><b>${b.could.toFixed(1)}</b> on this checklist after ${n}.</p>` : ''}<p class="voice">${esc(b.voice)}.</p>
      <label class="as">Judge this as <select id="as">${Object.entries(modes).map(([k, m]) => `<option value="${k}"${k === r.mode ? ' selected' : ''}>${m.name}</option>`).join('')}</select></label>${warn.map((w) => `<p class="warn">${w}</p>`).join('')}</div></div>
    <ol class="tips">${b.do.map((a) => `<li style="--c:${colour(a.section)}"><h3>${a.from}${a.gain ? `<span>+${a.gain.toFixed(1)}</span>` : ''}</h3><p>${esc(a.text)}</p>
      ${a.quote ? `<p class="q">${at(a.t)} “${esc(a.quote)}”</p>` : '<p class="q">No line in this talk does this yet.</p>'}
      ${a.say.length ? `<p class="add"><b>Add, if it is true:</b> ${a.say.map(blanks).join(' ')}</p>` : ''}
      ${a.unit === null ? '' : `${again(a.unit)}<p class="small" role="status"></p>`}</li>`).join('') || '<li><h3>Every check passed</h3><p>Test it on a real listener next.</p></li>'}</ol>
    ${b.keep ? `<p class="keep"><b>Keep this line.</b> ${at(b.keep.t)} “${esc(b.keep.quote)}” It ${esc(b.keep.why.join(', ').replace(/, ([^,]*)$/, ' and $1'))}.</p>` : ''}`;
  }

  function scores() {
    const proof = (s) => s.quotes
      ? `<p>${esc(s.missing)}</p>${s.quotes.map((k) => `<p class="q">${at(k.t)} “${esc(k.quote)}”</p>`).join('') || '<p class="small">No quote could be verified in the transcript.</p>'}<p class="small">Claude, middle of 3 runs${s.spread > 1 ? `. Runs differed by ${s.spread} points, so treat this one with care` : ''}. Checklist gave ${s.rule}/5.</p>`
      : `<ul>${s.checks.map((k) => `<li class="${k.ok ? 'ok' : 'no'}">${esc(k.label)}${k.t != null && k.ok !== (s.name === 'Delivery') ? ` ${at(k.t)}` : ''}</li>`).join('')}</ul>`;
    return `<h2>Scores and proof</h2><div class="crit">${r.scores.map((s) => `<div style="--c:${colour(M.at[s.name])}"><h3>${s.name}<span>${s.score}/5</span></h3>${proof(s)}</div>`).join('')}
      <div class="second"><h3>Second opinion</h3><p>The checklist looks for facts and wording. Claude reads for meaning, writes harder questions and rewrites the talk, using your own API key.</p><button id="useAi">Score with Claude</button></div></div>`;
  }

  function timeline() {
    return `<h2>What happened when</h2><div id="chart"></div>
      <ul class="moments">${r.moments.map((m) => `<li class="${m.kind}">${at(m.t)}<div><h3>${esc(m.title)}</h3><p>${esc(m.text)}</p>${m.kind === 'fix' ? `${again(r.units.findIndex((u) => m.t + 0.05 <= u.words.at(-1).e))}<p class="small" role="status"></p>` : ''}</div></li>`).join('')}</ul>
      <h3 class="gap">Where your time goes</h3><div class="share">${sections.filter((s) => r.share[s]).map((s) => `<span style="flex:${r.share[s]};background:var(--${s})" title="${label(s)} ${pct(r.share[s])}"><b>${label(s)}</b> ${pct(r.share[s])}</span>`).join('')}</div>
      <ul class="gaps">${r.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>
      <p class="small">${r.guide.source === 'default' ? 'The guide is a starting point, not a research finding. It switches to your own best talks once people have rated eight.' : `The guide comes from ${r.guide.source}. These are patterns, not proven causes.`}</p>`;
  }

  function language() {
    const o = r.opening, secs = (v) => (v == null ? 'never' : `${Math.round(v)} s`), missed = r.numbers.filter((n) => !n.landed);
    const group = (kind) => { const m = {}; for (const v of r.verbal) if (v.kind === kind) (m[v.text] ??= []).push(v.t); return Object.entries(m).sort((a, b) => b[1].length - a[1].length); };
    const chips = (g) => g.map(([w, ts]) => `<li><b>${esc(w)}</b> ${count(ts.length, 'time')} ${ts.slice(0, 6).map((s) => at(s)).join('')}</li>`).join('');
    const fill = group('filler'), hedge = group('hedge');
    return `<h2>Your words</h2><div class="three">
      <div><h3>The opening</h3><p>${esc(o.why)}</p><p class="q">${at(o.t)} “${esc(o.quote)}”</p><dl><dt>${esc(o.needName)} arrives after</dt><dd>${secs(o.need)}</dd><dt>${esc(o.offerName)} arrives after</dt><dd>${secs(o.offer)}</dd></dl></div>
      <div><h3>Words that weaken you</h3>${fill.length || hedge.length ? `<ul class="chips">${chips(fill)}${chips(hedge)}</ul><p>${hedge.length ? 'Swap “I think” and “hopefully” for the plain claim. ' : ''}${fill.length ? 'Replace each filler with a silent beat.' : ''}</p>` : '<p>No fillers or hedges were found.</p>'}<p class="small">The speech model often leaves out “um” and “uh”, so the real count may be higher.</p>${r.repeats.length ? `<p>You repeat ${r.repeats.map((x) => `<b>${esc(x.word)}</b> (${x.n})`).join(', ')}.</p>` : ''}</div>
      <div><h3>Numbers you said</h3>${r.numbers.length ? `<p>${missed.length ? `${r.numbers.length - missed.length} of ${r.numbers.length} landed. The rest passed at your usual level with no pause after.` : `All ${r.numbers.length} were stressed or followed by a pause.`}</p><ul class="chips">${[...missed, ...r.numbers.filter((n) => n.landed)].slice(0, 9).map((n) => `<li class="${n.landed ? 'ok' : 'no'}">${esc(n.text)} ${at(n.t)}</li>`).join('')}</ul>` : '<p>You gave no numbers. One figure makes a claim checkable, and people remember it.</p>'}</div></div>`;
  }

  function asked() {
    const ai = rec.llm?.coach, list = ai?.questions?.length ? ai.questions.map((x) => ({ q: x.question, a: x.answer, from: 'Claude' })) : r.questions;
    return `<h2>Questions you will get</h2><p>${ai ? 'Written by Claude from your transcript.' : 'Built from what you left out, most likely first.'} Cover the answer, say yours aloud, then compare.</p>
      <div class="asked">${list.map((x) => `<details><summary>${esc(x.q)}</summary><p>${esc(x.a)}</p><p class="small">${esc(x.from)}</p></details>`).join('')}</div>
      ${r.mode === 'pitch' ? '<p class="small">Answer risk questions with growth. In a <a href="https://sciencespo.fr/women-business/sites/sciencespo.fr.women-business/files/EN_WE_ASK_MEN_TO_WIN_AND_WOMEN_NOT_TO_LOSE.pdf" target="_blank" rel="noopener">study of TechCrunch Disrupt pitches</a>, founders who answered “how will you avoid losses” questions with gains raised more money. That is a link, not proof of cause.</p>' : ''}`;
  }

  function draft() {
    const text = rec.llm?.coach?.rewrite;
    const line = (l) => (l.text ? esc(l.text) : `<mark>${esc(l.gap ?? `[${l.note}]`)}</mark>`);
    return `<h2>Your next draft</h2><p>${text ? 'Rewritten by Claude. Check every fact before you use it.' : 'Your own lines in the usual order with fillers removed. Marked lines are suggestions: fill them in, and keep only what is true. Then record it again.'}</p>
      <div class="paper" id="paper">${text ? text.split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('') : r.draft.map((d) => `<div style="--c:var(--${d.section})"><h3>${M.labels[d.section]}</h3><p>${d.lines.map(line).join(' ')}</p></div>`).join('')}</div><p class="row"><button id="copy" class="main">Copy draft</button></p>`;
  }

  function transcript() {
    return `<h2>Transcript, set the way you said it</h2><p>Wider words were louder. Heavier words were higher. Fix a wrong section or word and everything updates.</p>
      <ol class="lines">${r.units.map((u, i) => `<li data-u="${i}" class="${u.section === 'skip' ? 'skip' : ''}"><select aria-label="Section for line ${i + 1}" style="background:var(--${u.section})">${[...M.order, 'other', 'skip'].map((s) => `<option value="${s}"${s === u.section ? ' selected' : ''}>${label(s)}</option>`).join('')}</select>
        <div><p>${u.words.map((w) => `<span data-t="${w.s}" style="${type(w)}">${esc(w.w)}</span>`).join(' ')}</p><p class="small">${[...u.tags, u.f.long && count(u.f.long, 'long pause')].filter(Boolean).join(', ') || 'close to your usual voice'}</p><p class="small" role="status"></p></div>
        <span class="do"><button class="edit" aria-label="Edit line ${i + 1}">Edit</button>${again(i, ` aria-label="Say line ${i + 1} again"`)}</span></li>`).join('')}</ol>`;
  }

  function compare() {
    return `<h2>Compared with an earlier talk</h2><label class="as">Compare with <select id="with">${rec.past.map((p) => `<option value="${esc(p.id)}"${p.id === other ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label><div id="diff"></div>`;
  }

  // Shown instead of the report while a person rates the talk, so the scores cannot steer them.
  function rate() {
    return `<form id="rate" hidden><h3>Rate without seeing the scores</h3><p>Listen first. 1 is poor, 5 is excellent.</p><label>Your name <input id="rater" required maxlength="40"></label>
      ${M.criteria.map((c) => `<label>${c} <input type="range" min="1" max="5" value="3" name="${c}"><output>3</output></label>`).join('')}<button class="main">Save rating</button></form>`;
  }
}

export const table = (rows) => `<table><thead><tr><th></th><th>Then</th><th>Now</th></tr></thead><tbody>${rows.map((x) => `<tr class="${x.up > 0.05 ? 'up' : x.up < -0.05 ? 'down' : ''}"><th>${x.name}</th><td>${x.a.toFixed(x.d)}${x.unit}</td><td>${x.b.toFixed(x.d)}${x.unit}</td></tr>`).join('')}</tbody></table>`;

// Pitch of each word above, loudness below. x and time turn seconds into pixels and back.
export function chart(r, w, dur) {
  const h = 292, L = 38, x = (s) => L + (s / dur) * (w - L - 4), y = (st) => 118 - Math.max(-10, Math.min(10, st)) * 8.4, words = r.units.flatMap((u) => u.words);
  const mark = (k) => (k.st == null ? '' : `M${x(k.s).toFixed(1)} ${y(k.st).toFixed(1)}H${Math.max(x(k.s) + 1.5, x(k.e)).toFixed(1)}`);
  const spots = r.moments.map((m) => `<rect class="${m.kind}" x="${x(m.t)}" width="${Math.max(3, x(m.e) - x(m.t))}" y="4" height="262"/>`).join('');
  const lines = [8, 0, -8].map((s) => `<line x1="${L}" x2="${w}" y1="${y(s)}" y2="${y(s)}"${s ? ' stroke-dasharray="2 5"' : ''}/><text x="0" y="${y(s) + 4}">${s > 0 ? '+' : ''}${s}</text>`).join('');
  const pitch = r.units.map((u) => `<path d="${u.words.map(mark).join('')}" stroke="var(--${u.section})" stroke-width="5"/>`).join('');
  const loud = words.map((k) => { const v = Math.max(2, Math.min(44, 22 + k.db * 2.4)); return `M${x(k.s).toFixed(1)} 266v-${v.toFixed(1)}h${Math.max(1, x(k.e) - x(k.s) - 0.5).toFixed(1)}v${v.toFixed(1)}z`; }).join('');
  const gap = dur > 600 ? 120 : dur > 240 ? 60 : dur > 90 ? 30 : 10, ticks = Array.from({ length: Math.floor(dur / gap) + 1 }, (_, i) => `<text x="${x(i * gap)}" y="286">${fmt(i * gap)}</text>`).join('');
  return { x, time: (px) => ((px - L) / (w - L - 4)) * dur, html: `<svg width="${w}" height="${h}" role="img" aria-label="Pitch of each word above, loudness below, over time">${spots}${lines}${pitch}<path class="loud" d="${loud}"/>${ticks}<line id="head2d" y1="4" y2="266" x1="0" x2="0"/></svg>
    <p class="small">Marks show pitch in semitones from your usual voice. Bars show loudness. Shaded spans are the moments below. Click to jump.</p>` };
}
