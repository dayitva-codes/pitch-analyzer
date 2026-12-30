import { analyze, cap, CRITERIA, fmt, guideFrom, pct, SECTIONS, spread } from './analyze.js';
import { demo } from './demo.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const COLORS = Object.fromEntries([...SECTIONS, 'skip'].map((s) => [s, getComputedStyle(document.documentElement).getPropertyValue(`--${s}`).trim()]));
const BASE = 'onnx-community/whisper-base_timestamped', SMALL = 'onnx-community/whisper-small_timestamped';
const LANGS = [
  ['Hindi or Hinglish, 76 MB', 'ishaan-g/whisper-hinglish-swift_timestamped', 'en'], ['English, 77 MB', BASE, 'en'],
  ['English, more accurate, 250 MB, for computers', SMALL, 'en'],
];
$('lang').innerHTML = LANGS.map(([n], i) => `<option value="${i}">${n}</option>`).join('');
try { $('lang').value = LANGS[localStorage.lang] ? localStorage.lang : '0'; } catch {}

let rec, rep, view, worker, recorder, playing = false, t = 0, clockAt = 0, follow = true, blind = false;
const audio = new Audio();

/* ---------- playback ---------- */
const end = () => rep.units.at(-1).words.at(-1).e + 0.3;
const allWords = () => rep.units.flatMap((u) => u.words);
let spans = [], lit = -1;
function show() {
  $('clock').textContent = `${fmt(t)} / ${fmt(end())}`; $('seek').value = t;
  $('seek').setAttribute('aria-valuetext', fmt(t));
  view?.time(t, playing);
  const line = $('head2d'); if (line) line.setAttribute('x1', xOf(t)), line.setAttribute('x2', xOf(t));
  const i = rep.flat.findIndex((w) => t < w.e);
  if (i !== lit && (t || lit > 0)) { spans[lit]?.classList.remove('on'); spans[lit = i]?.classList.add('on'); }
}
function loop() {
  if (!playing) return;
  t = rec.audio ? audio.currentTime : (performance.now() - clockAt) / 1000;
  if (t >= end() || audio.ended) { pause(); t = 0; if (rec.audio) audio.currentTime = 0; view?.hideBall(); }
  show(); requestAnimationFrame(loop);
}
function pause() { playing = false; audio.pause(); icon(); document.body.classList.remove('playing'); view?.overview(); }
const icon = () => { $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); $('play').querySelector('path').setAttribute('d', playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'); };
async function play() {
  if (rec.audio) { audio.currentTime = t; await audio.play(); } else clockAt = performance.now() - t * 1000;
  playing = true; icon(); view?.follow(follow); document.body.classList.toggle('playing', !!view); loop();
}
function seek(v) { t = Math.max(0, Math.min(v, end())); if (rec.audio) audio.currentTime = t; clockAt = performance.now() - t * 1000; show(); }
$('play').onclick = () => (playing ? pause() : play().catch(() => say('This browser could not play the recording.')));
$('seek').oninput = (e) => seek(+e.target.value);
$('follow').onclick = () => { follow = !follow; $('follow').setAttribute('aria-pressed', follow); view?.follow(follow && playing); };
$('zoomIn').onclick = () => view?.zoom(0.75); $('zoomOut').onclick = () => view?.zoom(1.33);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  seek(+b.dataset.t); if (b.tagName === 'BUTTON') { $('stage').scrollIntoView({ block: 'start' }); if (!playing) $('play').click(); }
});

/* ---------- open and analyse ---------- */
async function open(r) {
  if (playing) pause();
  rec = r; t = 0; blind = false;
  audio.src && URL.revokeObjectURL(audio.src); r.audio ? (audio.src = URL.createObjectURL(r.audio)) : audio.removeAttribute('src');
  const list = await store.all().catch(() => []);
  rec.guide = guideFrom(list.map((p) => ({ human: human(p), r: safe(p) })).filter((p) => p.r));
  refresh();
}
const safe = (p) => { try { return analyze(p); } catch { return null; } };
const human = (p) => { const s = (p.ratings || []).flatMap((x) => Object.values(x.scores)); return s.length ? s.reduce((a, b) => a + b) / s.length : 0; };
function refresh() {
  rep = analyze(rec, rec.guide); rec.units = rep.units.map(({ words, text, section }) => ({ words, text, section })); rep.flat = allWords();
  $('seek').max = end(); view?.set(rep); draw(); show();
}
const save = () => (rec.id === 'demo' ? null : store.put({ ...rec, guide: undefined }).catch(() => say('This browser would not save the pitch. Export it to keep it.')));
const say = (m) => { $('msg').textContent = m; };

async function decode(blob) {
  const buf = await blob.arrayBuffer();
  let a;
  try { a = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(buf.slice(0)); } catch { a = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf); }
  const n = a.length, mono = new Float32Array(n);
  for (let c = 0; c < a.numberOfChannels; c++) { const d = a.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / a.numberOfChannels; }
  if (a.sampleRate === 16000) return mono;
  const k = a.sampleRate / 16000;
  return Float32Array.from({ length: Math.floor(n / k) }, (_, i) => { let s = 0, c = 0; for (let j = Math.floor(i * k); j < (i + 1) * k && j < n; j++) { s += mono[j]; c++; } return s / c; });
}
const step = (name, v, text = '') => { $('stepName').textContent = name; $('stepBar').style.width = `${v * 100}%`; $('stepText').textContent = text; };
const busy = (on) => { $('busy').hidden = !on; $('start').hidden = on; document.body.classList.toggle('busy', on); };

export async function run(blob, name) {
  say(''); busy(true); step('Reading the audio', 0.02);
  if (playing) pause();
  try {
    let pcm;
    try { pcm = await decode(blob); } catch { throw new Error('This file could not be read as audio. Try MP3, WAV, M4A, MP4 or WebM.'); }
    const secs = pcm.length / 16000;
    if (secs < 8) throw new Error('That is under 8 seconds. Record at least one full section.');
    if (secs > 1200) throw new Error('Files are limited to 20 minutes. Trim it to the pitch itself.');
    const [, model, language] = LANGS[$('lang').value], out = {};
    await new Promise((ok, no) => {
      worker ??= new Worker(new URL('./work.js', import.meta.url), { type: 'module' });
      worker.onerror = () => no(new Error('The analyser could not start in this browser. Update it and try again.'));
      $('stop').onclick = () => { worker.terminate(); worker = null; no(new Error('Cancelled.')); };
      worker.onmessage = ({ data: d }) => {
        if (d.step === 'voice') { Object.assign(out, { f0: d.f0, db: d.db, quality: d.quality }); step('Loading the speech model', 0.08); }
        if (d.step === 'model') step('Downloading the speech model, once only', 0.08 + 0.3 * (d.done / d.total || 0), `${d.done.toFixed(0)} of ${d.total.toFixed(0)} MB`);
        if (d.step === 'words') step(`Writing down your words, part ${d.done + 1} of ${d.total}`, 0.4 + 0.58 * (d.done / d.total), d.text);
        if (d.step === 'done') { out.words = d.words; ok(); }
        if (d.step === 'error') no(new Error(d.message));
      };
      worker.postMessage({ pcm, model, language }, [pcm.buffer]);
    });
    await open({ id: crypto.randomUUID(), name, at: Date.now(), consent: true, lang: language, audio: blob, ratings: [], ...out });
    await save(); $('report').scrollIntoView({ behavior: 'smooth' });
  } catch (e) { say(e.message); }
  busy(false);
}
const allowed = () => { if ($('consent').checked) return true; say('Tick the permission box first.'); $('consent').focus(); return false; };
$('lang').onchange = () => { try { localStorage.lang = $('lang').value; } catch {} };
$('consent').onchange = () => say('');
$('pick').onclick = () => allowed() && $('file').click();
$('file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f, f.name.replace(/\.\w+$/, '')); };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && $('busy').hidden && allowed()) run(f, f.name.replace(/\.\w+$/, '')); });
$('rec').onclick = async () => {
  if (recorder) return recorder.stop();
  if (!allowed()) return;
  try {
    // Browser voice processing changes loudness, so switch it off.
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const parts = [], t0 = Date.now(); recorder = new MediaRecorder(mic); recorder.ondataavailable = (e) => parts.push(e.data);
    const tick = setInterval(() => { const s = (Date.now() - t0) / 1000; $('rec').textContent = `Stop, ${fmt(s)}`; if (s > 1195) recorder.stop(); }, 250);
    recorder.onstop = () => { clearInterval(tick); mic.getTracks().forEach((x) => x.stop()); const type = recorder.mimeType; recorder = null; $('rec').textContent = 'Record now'; $('rec').classList.remove('live'); run(new Blob(parts, { type }), `Recording ${new Date().toLocaleString()}`); };
    recorder.start(1000); $('rec').classList.add('live'); say('');
  } catch { recorder = null; say('The microphone is blocked. Allow it in your browser settings, or choose a recording.'); }
};

/* ---------- report ---------- */
const brief = (s) => (s === 'skip' ? 'Leave out' : s === 'model' ? 'Model' : cap(s));
const W2 = () => $('report').clientWidth - 32;
let xOf = () => 0;
const at = (s) => `<button class="at" data-t="${s}">${fmt(s)}</button>`;
function draw() {
  const r = rep, best = [...r.scores].sort((a, b) => b.score - a.score), low = best.at(-1), q = rec.quality, warn = [];
  if (q?.clip > 0.001) warn.push('The recording is distorted in places, so loudness is less reliable. Move back from the microphone.');
  if (q?.snr < 15) warn.push('There is a lot of background noise, so pitch and pauses are less reliable.');
  if (r.odd > 0.08) warn.push(`${pct(r.odd)} of word times looked wrong and were left out of pace figures.`);
  const live = r.units.filter((u) => u.section !== 'skip');
  $('report').innerHTML = `
  <section class="top"><div>
    <p class="name">${esc(rec.name)}${rec.id === 'demo' ? '. Invented script with generated voice data and no sound.' : ''}</p>
    <h2 class="hide">${best[0].score === low.score ? 'Even across all five criteria' : `Strongest on ${best[0].name.toLowerCase()}, weakest on ${low.name.toLowerCase()}`}</h2>
    ${warn.map((w) => `<p class="warn">${w}</p>`).join('')}</div>
    <p class="overall hide"><b>${r.overall.toFixed(1)}</b> out of 5</p></section>
  <form id="rate" hidden><h3>Rate without seeing the scores</h3><p>Listen first. 1 is poor, 5 is excellent.</p>
    <label>Your name <input id="rater" required maxlength="40"></label>
    ${CRITERIA.map((c) => `<label>${c} <input type="range" min="1" max="5" value="3" name="${c}"><output>3</output></label>`).join('')}
    <button class="main">Save rating</button></form>
  <section class="hide"><h3>Fix these three first</h3><ol class="tips">${r.tips.map((x) => `<li><b>${x.from}</b><p>${esc(x.text)}</p>${x.quote ? `<p class="q">${at(x.t)} “${esc(x.quote)}”</p>` : ''}</li>`).join('') || '<li><p>Every check passed. Test it on a real listener next.</p></li>'}</ol></section>
  <section class="hide"><h3>Scores and evidence</h3><div class="crit">${r.scores.map((s) => `<div><h4>${s.name}<span>${s.score}/5</span></h4><div class="five" role="img" aria-label="${s.score} out of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= s.score ? 'y' : ''}"></i>`).join('')}</div>
    ${s.quotes ? `<p>${esc(s.missing)}</p>${s.quotes.map((k) => `<p class="q">${at(k.t)} “${esc(k.quote)}”</p>`).join('') || '<p class="small">No quote could be verified in the transcript.</p>'}<p class="small">Claude, middle of 3 runs${s.spread > 1 ? `. Runs differed by ${s.spread} points, so treat this one with care` : ''}. Checklist gave ${s.rule}/5.</p>`
    : `<ul>${s.checks.map((k) => `<li class="${k.ok ? 'ok' : 'no'}">${esc(k.label)}${k.t != null && k.ok !== (s.name === 'Delivery') ? ` ${at(k.t)}` : ''}</li>`).join('')}</ul>`}</div>`).join('')}
    <div class="second"><h4>Want a second opinion?</h4><p>This checklist looks for facts and wording. Claude reads for meaning, using your own API key.</p><button id="useAi">Score with Claude</button></div></div></section>
  <section><h3>Where your time goes</h3><div class="share">${SECTIONS.filter((s) => r.share[s]).map((s) => `<span style="flex:${r.share[s]};background:var(--${s})" title="${cap(s)} ${pct(r.share[s])}"><b>${brief(s)}</b> ${pct(r.share[s])}</span>`).join('')}</div>
    <ul class="gaps hide">${r.gaps.map((g) => `<li>${esc(g.text)}</li>`).join('')}</ul>
    <p class="small hide">${r.guide.source === 'default' ? 'The guide is a starting point, not a research finding. It switches to your own best pitches once people have rated eight.' : `The guide comes from ${r.guide.source}. These are patterns, not proven causes.`}</p></section>
  <section><h3>Your voice, word by word</h3><div id="chart"></div>
    <p class="nums"><span><b>${r.voice.wpm.toFixed(0)}</b> words a minute</span><span><b>${r.voice.range.toFixed(1)}</b> semitones of pitch range</span><span><b>${r.voice.pausesPerMin.toFixed(0)}</b> pauses a minute</span><span><b>${r.voice.syl.toFixed(1)}</b> syllables a second</span></p></section>
  <section><h3>Transcript</h3><p class="small">Fix a wrong section or word and the scores update at once. Mark a judge’s question as “leave out”.</p>
    <ol class="lines">${r.units.map((u, i) => `<li data-u="${i}" class="${u.section === 'skip' ? 'skip' : ''}"><select aria-label="Section for line ${i + 1}" style="background:var(--${u.section})">${[...SECTIONS, 'skip'].map((s) => `<option value="${s}"${s === u.section ? ' selected' : ''}>${brief(s)}</option>`).join('')}</select>
      <div><p>${u.words.map((w) => `<span data-t="${w.s}">${esc(w.w)}</span>`).join(' ')}</p><p class="small">${[...u.tags, u.f.long && `${u.f.long} long pause${u.f.long > 1 ? 's' : ''}`].filter(Boolean).join(', ') || 'close to your usual voice'}</p></div>
      <button class="edit" aria-label="Edit line ${i + 1}">Edit</button></li>`).join('')}</ol></section>
  <p class="row acts"><button id="rateBtn">Rate this pitch</button><button id="export">Export JSON</button><button id="print">Print or save PDF</button>${rec.id === 'demo' ? '' : '<button id="del">Delete</button>'}</p>
  ${rec.ratings?.length ? `<p class="small hide">People’s average: ${human(rec).toFixed(1)} from ${rec.ratings.length} rating${rec.ratings.length > 1 ? 's' : ''}.</p>` : ''}`;
  document.body.classList.toggle('blind', blind); $('rate').hidden = !blind;
  spans = [...document.querySelectorAll('.lines span')]; lit = -1; chart(live);
}

function chart() {
  const w = W2(), h = 270, L = 34, dur = end(), words = rep.flat, y = (st) => 104 - Math.max(-10, Math.min(10, st)) * 8.4;
  xOf = (s) => L + (s / dur) * (w - L - 4);
  const mark = (w1) => (w1.st == null ? '' : `M${xOf(w1.s).toFixed(1)} ${y(w1.st).toFixed(1)}H${Math.max(xOf(w1.s) + 1.5, xOf(w1.e)).toFixed(1)}`);
  const paths = rep.units.map((u) => `<path d="${u.words.map(mark).join('')}" stroke="var(--${u.section}-ink)" stroke-width="5"/>`).join('');
  const band = rep.units.map((u, i) => `<rect x="${xOf(u.words[0].s)}" width="${Math.max(1, xOf(rep.units[i + 1]?.words[0].s ?? dur) - xOf(u.words[0].s))}" y="0" height="8" fill="var(--${u.section})"/>`).join('');
  const loud = `<path fill="var(--blue)" d="${words.map((k) => { const v = Math.max(2, Math.min(44, 22 + k.db * 2.4)); return `M${xOf(k.s).toFixed(1)} 252v-${v.toFixed(1)}h${Math.max(1, xOf(k.e) - xOf(k.s) - 0.5).toFixed(1)}v${v.toFixed(1)}z`; }).join('')}"/>`;
  const step2 = dur > 240 ? 60 : dur > 90 ? 30 : 10, ticks = Array.from({ length: Math.floor(dur / step2) + 1 }, (_, i) => `<text x="${xOf(i * step2)}" y="268">${fmt(i * step2)}</text>`).join('');
  $('chart').innerHTML = `<svg width="${w}" height="${h}" role="img" aria-label="Pitch of each word above, loudness below, over time">${band}
    ${[8, 0, -8].map((s) => `<line x1="${L}" x2="${w}" y1="${y(s)}" y2="${y(s)}" stroke="#d6dbf3"${s ? ' stroke-dasharray="2 5"' : ''}/><text x="0" y="${y(s) + 4}">${s > 0 ? '+' : ''}${s}</text>`).join('')}
    ${paths}${loud}${ticks}<line id="head2d" y1="8" y2="252" x1="${xOf(t)}" x2="${xOf(t)}" stroke="#0b1650" stroke-width="2"/></svg>
    <p class="small">Marks show pitch in semitones from your usual voice. Bars show loudness against your own average. Click to jump.</p>`;
  $('chart').firstChild.onclick = (e) => seek(((e.offsetX - L) / (w - L - 4)) * dur);
}
let rw; addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(() => rep && chart(), 150); });

$('report').addEventListener('change', (e) => { const li = e.target.closest('[data-u]'); if (li && e.target.tagName === 'SELECT') { rec.units[li.dataset.u].section = e.target.value; edited(); } });
function edited() { rec.llm = null; const y = scrollY; try { refresh(); save(); } catch (e) { say(e.message); } scrollTo(0, y); }
$('report').addEventListener('click', async (e) => {
  const id = e.target.id, li = e.target.closest('[data-u]');
  if (e.target.className === 'edit') {
    const u = rec.units[li.dataset.u], box = li.querySelector('div');
    if (e.target.textContent === 'Edit') { box.innerHTML = `<textarea aria-label="Words">${esc(u.text)}</textarea>`; box.firstChild.focus(); e.target.textContent = 'Save'; return; }
    const text = box.firstChild.value.trim(), ws = text.split(/\s+/);
    if (text) {
      const a = u.words[0].s, b = u.words.at(-1).e;
      u.words = ws.length === u.words.length ? u.words.map((w, i) => ({ ...w, w: ws[i] })) : spread(text, a, b, rec.db);
      u.text = text;
    }
    edited();
  }
  if (id === 'useAi') { $('aiMsg').textContent = ''; $('ai').showModal(); }
  if (id === 'print') print();
  if (id === 'export') download([rec], rec.name);
  if (id === 'rateBtn') { blind = true; draw(); $('rate').scrollIntoView({ block: 'center' }); $('rater').focus(); }
  if (id === 'del' && armed(e.target)) { await store.del(rec.id); open(demo()); scrollTo(0, 0); }
});
$('report').addEventListener('input', (e) => { if (e.target.closest('#rate') && e.target.type === 'range') e.target.nextElementSibling.value = e.target.value; });
$('report').addEventListener('submit', (e) => {
  e.preventDefault();
  const rater = $('rater').value.trim(), scores = Object.fromEntries(CRITERIA.map((c) => [c, +e.target.elements[c].value]));
  rec.ratings = [...(rec.ratings || []).filter((x) => x.rater !== rater), { rater, scores }]; blind = false; save(); draw();
});
const armed = (b) => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = 'Press again to delete'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Delete'; } }, 3000); return false; };

/* ---------- Claude ---------- */
$('aiGo').onclick = async () => {
  const key = $('key').value.trim(); if (!key) { $('aiMsg').textContent = 'Paste a key first.'; return; }
  $('aiGo').disabled = true; $('aiMsg').textContent = 'Starting';
  const llm = await import('./llm.js');
  try { rec.llm = await llm.judge(rep, key, (d, n) => { $('aiMsg').textContent = `${d} of ${n} readings done`; }); $('ai').close(); refresh(); save(); } catch (e) { $('aiMsg').textContent = llm.explain(e); }
  $('aiGo').disabled = false;
};

/* ---------- library and study ---------- */
const pack = ({ audio: _, guide: __, ...p }) => ({ ...p, f0: [...p.f0].map((v) => +v.toFixed(1)), db: [...p.db].map((v) => +v.toFixed(1)) });
function download(list, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'pitch-analyzer', pitches: list.map((p) => ({ ...pack(p), report: (({ scores, overall, voice, share, tips }) => ({ scores, overall, voice, share, tips }))(analyze(p)) })) })], { type: 'application/json' }));
  a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, '-')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function library() {
  const list = (await store.all().catch(() => [])).sort((a, b) => b.at - a.at), rows = list.map((p) => ({ p, r: safe(p) }));
  $('libList').innerHTML = rows.length ? rows.map(({ p, r }) => `<p class="item"><button data-open="${esc(p.id)}">${esc(p.name)}</button><span>${r ? r.overall.toFixed(1) : '–'}/5${p.ratings?.length ? `, people ${human(p).toFixed(1)}` : ''}</span><button data-del="${esc(p.id)}">Delete</button></p>`).join('') : '<p>Nothing saved yet. Analyse a recording and it will appear here, on this device only.</p>';
  const rated = rows.filter((x) => x.r && x.p.ratings?.length), { alpha, bootstrap, ndcg, spearman } = await import('./stats.js');
  const multi = rated.filter((x) => x.p.ratings.length > 1), al = alpha(multi.flatMap((x) => CRITERIA.map((c) => x.p.ratings.map((k) => k.scores[c]))));
  const app = rated.map((x) => x.r.overall), ppl = rated.map((x) => human(x.p)), f = (v) => (Number.isFinite(v) ? v.toFixed(2) : 'not enough variation');
  const ci = rated.length >= 8 ? bootstrap(spearman, app, ppl) : null;
  $('study').innerHTML = `<h3>Does the score agree with people?</h3>${multi.length < 5 ? '' : `<p>Agreement between raters (Krippendorff’s alpha): <b>${f(al)}</b>. ${al >= 0.67 ? 'Good enough to use.' : 'Below 0.67, so fix the rating guide before collecting more.'}</p>`}${ci ? `<p>App against people (Spearman): <b>${f(spearman(app, ppl))}</b>${Number.isFinite(ci[0]) ? `, 95% interval ${f(ci[0])} to ${f(ci[1])}` : ''}. NDCG@10: <b>${f(ndcg(app, ppl))}</b>. From ${rated.length} pitches.</p>` : `<p>${rated.length} of 8 rated pitches needed for a first comparison. Aim for 100 before you trust it.</p>`}`;
}
$('openLib').onclick = async () => { await library(); $('lib').showModal(); };
$('libList').onclick = async (e) => {
  const { open: o, del } = e.target.dataset;
  if (o) { await open(await store.get(o)); $('lib').close(); $('report').scrollIntoView(); }
  if (del && armed(e.target)) { await store.del(del); if (rec.id === del) open(demo()); library(); }
};
$('exportAll').onclick = async () => download(await store.all(), 'my-pitches');
$('importBtn').onclick = () => $('importFile').click();
$('importFile').onchange = async (e) => {
  try {
    const { pitches } = JSON.parse(await e.target.files[0].text());
    for (const p of pitches) {
      const c = { ...p, id: p.id === 'demo' ? crypto.randomUUID() : String(p.id), name: String(p.name), at: +p.at || Date.now(), f0: Float32Array.from(p.f0), db: Float32Array.from(p.db) };
      c.words = c.words.map((w) => ({ ...w, w: String(w.w), s: +w.s, e: +w.e }));
      c.units = c.units?.map((u) => ({ text: String(u.text), section: [...SECTIONS, 'skip'].includes(u.section) ? u.section : undefined, words: u.words.map((w) => ({ ...w, w: String(w.w), s: +w.s, e: +w.e })) }));
      const old = await store.get(c.id);
      if (old) { c.audio = old.audio; c.ratings = [...old.ratings, ...(c.ratings || []).filter((x) => !old.ratings.some((y) => y.rater === x.rater))]; }
      delete c.report; delete c.llm; analyze(c); await store.put(c);
    }
    library();
  } catch { $('study').innerHTML = '<p class="warn">That file is not a Pitch Analyzer export.</p>'; }
  e.target.value = '';
};

/* ---------- install and boot ---------- */
let ask; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; $('install').hidden = false; });
$('install').onclick = () => { ask?.prompt(); $('install').hidden = true; };

await open(demo());
const boot = async () => {
  try {
    const [{ createScene }] = await Promise.all([import('./scene.js'), document.fonts?.load('600 20px "Red Hat Text Variable"').catch(() => {})]);
    view = createScene($('view'), {
      colors: COLORS, onPick: (w) => seek(w.s + 0.01),
      onHover: (w, e) => {
        const el = $('tip3d'); el.hidden = !w; if (!w) return;
        el.innerHTML = `<b>${esc(w.w)}</b> ${fmt(w.s)}, ${w.section === 'skip' ? 'left out' : cap(w.section).toLowerCase()}<br>${w.st == null ? 'no clear pitch' : `${w.st >= 0 ? '+' : ''}${w.st.toFixed(1)} semitones`}, ${w.db >= 0 ? '+' : ''}${w.db.toFixed(1)} dB`;
        const b = $('stage').getBoundingClientRect(); el.style.transform = `translate(${Math.min(e.clientX - b.left + 14, b.width - 210)}px,${e.clientY - b.top - 64}px)`;
      },
      inset: () => { const s = $('stage').getBoundingClientRect(), p = $('intro').getBoundingClientRect(), wide = innerWidth > 900; return wide ? [p.right - s.left + 24, 84, 28, 92] : [8, 14, 8, 20]; },
    });
    await new Promise((ok) => setTimeout(ok)); // let the page breathe between the two heavy steps
    view.set(rep);
  } catch (e) { console.warn(e); document.body.classList.add('no3d'); }
};
'requestIdleCallback' in window ? requestIdleCallback(boot, { timeout: 600 }) : setTimeout(boot, 50);
