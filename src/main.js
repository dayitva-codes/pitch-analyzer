import page from 'virtual:page';
import { brain, stop } from './brain.js';
import { canListen, download as fetchLink, readLink, remote, shareTab } from './links.js';
import { chart as chartOf, esc, fmt, human, panel, report, table, type } from './report.js';
import * as store from './store.js';

// Names of the talk types, sections and criteria, written by py/pitch at build time. The scoring itself is there too.
const { modes: MODES, sections: SECTIONS } = page;
const $ = (id) => document.getElementById(id);
const COLORS = Object.fromEntries([...SECTIONS, 'skip'].map((s) => [s, getComputedStyle(document.documentElement).getPropertyValue(`--${s}`).trim()]));
const LANGS = [
  ['Hindi or Hinglish, 76 MB', 'ishaan-g/whisper-hinglish-swift_timestamped', 'en'], ['English, 77 MB', 'onnx-community/whisper-base_timestamped', 'en'],
  ['English, best, 250 MB', 'onnx-community/whisper-small_timestamped', 'en'],
];
$('lang').innerHTML = LANGS.map(([n], i) => `<option value="${i}">${n}</option>`).join('');
const memo = (k, v) => { try { return v === undefined ? localStorage[k] : (localStorage[k] = v); } catch { return undefined; } };
$('lang').value = LANGS[memo('lang')] ? memo('lang') : '0';
const mode = () => document.querySelector('[name=mode]:checked').value;
document.querySelector(`[name=mode][value=${MODES[memo('mode')] ? memo('mode') : 'pitch'}]`).checked = true;

// rec is the saved talk, rep is Python's report on it. While a long talk is still being read, only the first `limit` seconds can play.
let rec, rep, view, recorder, frame, other, playing = false, held = false, t = 0, clockAt = 0, blind = false, limit = Infinity, total = 0, tab = 'fixes';
const video = $('video'), label = (s) => MODES[rep?.mode ?? 'pitch'].labels[s] ?? s;
const idle = () => document.body.dataset.state !== 'tab' && (document.body.dataset.state !== 'busy' || limit > 0);
const demo = () => ({ id: 'demo', name: 'Sample pitch', ratings: [], lang: 'en' }); // Python fills in its words and voice when they are needed
const lean = ({ id, words, units, f0, db, mode, llm }) => ({ id, words, units, f0, db, mode, llm }); // what the analysis needs from a talk
const state = (s) => { document.body.dataset.state = s; for (const id of ['start', 'tab', 'busy', 'done']) $(id).hidden = id !== s; view?.layout(); };

/* ---------- centre of the ring: video, player or the spoken word ---------- */
function screen(kind, ratio = 16 / 9) { $('core').dataset.kind = kind; $('core').style.setProperty('--ar', ratio); video.hidden = kind !== 'video'; $('embed').hidden = kind !== 'embed'; }
function unload() {
  frame?.close(); frame = null; $('embed').replaceChildren(); if (video.src) URL.revokeObjectURL(video.src); video.srcObject = null; video.removeAttribute('src'); video.load(); screen('word');
}
function show(blob) {
  unload(); video.src = URL.createObjectURL(blob);
  video.onloadedmetadata = () => { if (video.duration === Infinity) { video.currentTime = 1e7; video.ondurationchange = () => { video.currentTime = 0; video.ondurationchange = null; }; } if (video.videoWidth) screen('video', video.videoWidth / video.videoHeight); };
}
// A page that shares memory between threads may only show other sites inside an isolated frame, which only Chromium offers.
const canEmbed = () => !window.crossOriginIsolated || 'credentialless' in HTMLIFrameElement.prototype;
function embed(link) {
  unload(); if (!link.player || !canEmbed()) return false;
  const f = document.createElement('iframe'); if (window.crossOriginIsolated) f.credentialless = true;
  Object.assign(f, { src: link.player, title: `${link.site} player`, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', referrerPolicy: 'strict-origin-when-cross-origin' });
  $('embed').append(f); screen('embed', link.tall ? 9 / 16 : 16 / 9);
  frame = remote(f, (what, v) => frame?.on?.(what, v)); return true;
}

/* ---------- playback ---------- */
const end = () => (limit < Infinity ? total : rep.flat.at(-1).e + 0.3);
let spans = [], lit = -1, unit = -1, hudAt = -1, cue, xOf = () => 0;
function draw2d() {
  $('clock').textContent = `${fmt(t)} / ${fmt(end())}`; $('seek').value = t; $('seek').setAttribute('aria-valuetext', fmt(t));
  view?.time(t, playing);
  const line = $('head2d'); if (line) line.setAttribute('x1', xOf(t)), line.setAttribute('x2', xOf(t));
  let i = rep.flat.findIndex((w) => t < w.e); if (i < 0) i = rep.flat.length - 1; const w = rep.flat[i], on = t > 0 || playing;
  if (i !== lit || !on) { spans[lit]?.classList.remove('on'); lit = i; if (on) spans[i]?.classList.add('on'); $('word').textContent = on ? w.w : ''; $('word').style.cssText = `${type(w)};color:var(--${w.section})`; }
  if (on ? w.u !== unit : unit !== -1) { unit = on ? w.u : -1; $('caption').innerHTML = on ? rep.units[unit].words.map((x) => `<span style="${type(x)}">${esc(x.w)}</span>`).join(' ') : ''; }
  if (on) [...$('caption').children].forEach((s, k) => s.classList.toggle('said', rep.units[unit].words[k].s <= t));
  const c = on ? rep.cues.findLast((x) => x.t <= t && t < x.t + 5) : undefined;
  if (c !== cue) { cue = c; $('cue').className = `hide ${c?.kind ?? ''}`; $('cue').innerHTML = c ? `<b>${esc(c.title)}</b> ${esc(c.text)}` : ''; }
  if (Math.abs(t - hudAt) > 0.18 || !on) hud(on, w);
}
function loop() {
  if (!playing) return;
  t = rec.audio ? video.currentTime : (performance.now() - clockAt) / 1000;
  if (t >= limit - 0.15) { pause(); held = true; return void ($('caption').textContent = 'Reading the next part. The preview goes on by itself.'); }
  if (t >= end() || video.ended) { pause(); seek(0); }
  draw2d(); requestAnimationFrame(loop);
}
function pause() { playing = held = false; video.pause(); frame?.pause(); icon(); document.body.classList.remove('playing'); }
const icon = () => { $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); $('play').querySelector('path').setAttribute('d', playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'); };
async function play() {
  if (rec.audio) { video.muted = false; video.currentTime = t; await video.play(); } else clockAt = performance.now() - t * 1000;
  if (frame?.auto) { frame.mute(true); frame.seek(t + (rec.offset || 0)); frame.play(); }
  playing = true; icon(); document.body.classList.add('playing'); loop();
}
function seek(v) { t = Math.max(0, Math.min(v, end(), limit - 0.3)); if (rec.audio) video.currentTime = t; if (playing && frame?.auto) frame.seek(t + (rec.offset || 0)); clockAt = performance.now() - t * 1000; draw2d(); }
$('play').onclick = () => (playing ? pause() : play().catch(() => say('This browser could not play the recording.')));
$('seek').oninput = (e) => seek(+e.target.value);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-t]'); if (!b || document.body.dataset.state === 'busy') return;
  seek(+b.dataset.t); if (b.tagName === 'BUTTON') { $('stage').scrollIntoView({ block: 'start' }); if (!playing) $('play').click(); }
});
// Browsers may refuse sound that starts by itself. Then the Play button is waiting.
const preview = () => play().catch(() => { $('play').focus(); });
addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.target.closest('input,textarea,select,button,a,dialog') && !$('player').hidden) { e.preventDefault(); $('play').click(); } });

/* ---------- live readouts ---------- */
const DOTS = 22, dots = (a, b) => `<span class="dots">${Array.from({ length: DOTS }, (_, i) => `<i class="${i / DOTS >= a && i / DOTS < b ? 'band' : ''}"></i>`).join('')}</span>`;
const light = (el, v, from = 0) => { const n = Math.round(Math.max(0, Math.min(1, v)) * DOTS), m = Math.round(from * DOTS); [...el.querySelectorAll('.dots i')].forEach((d, i) => d.classList.toggle('y', i < Math.max(n, m + (m ? 1 : 0)) && i >= Math.min(n, m))); };
function hudBuild() {
  const g = rep.guide; $('live').innerHTML = `<p id="hSec"></p><div id="hPace"><b></b><span>words a minute</span>${dots(g.wpm[0] / 240, g.wpm[1] / 240)}</div><div id="hPitch"><b></b><span></span>${dots(2, 2)}</div><div id="hLoud"><b></b><span></span>${dots(2, 2)}</div><div id="hFill"><b></b><span></span></div><ul id="hChecks" class="hide" aria-label="Checks passed so far">${rep.scores.map((s) => `<li><span>${s.name}</span>${'<i></i>'.repeat(4)}</li>`).join('')}</ul>`;
  $('parts').innerHTML = rep.units.map((u, i) => `<i style="flex:${Math.max(0.01, (rep.units[i + 1]?.words[0].s ?? end()) - (i ? u.words[0].s : 0))};background:var(--${u.section})"></i>`).join('') + (limit < Infinity ? `<i class="wait" style="flex:${Math.max(0.01, total - rep.flat.at(-1).e)}"></i>` : '');
  $('marks').innerHTML = rep.cues.map((c) => `<i class="${c.kind}" style="left:${(c.t / end()) * 100}%"></i>`).join('');
}
function hud(on, w) {
  hudAt = t; const sign = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`, set = (id, b, s) => { $(id).children[0].textContent = b; if (s) $(id).children[1].textContent = s; };
  const pace = on ? w.pace : rep.voice.wpm;
  $('hSec').textContent = on ? label(w.section) : 'Whole talk'; $('hSec').style.color = on ? `var(--${w.section})` : '';
  set('hPace', pace.toFixed(0)); light($('hPace'), pace / 240);
  if (on) { set('hPitch', sign(w.st ?? 0), 'semitones from your usual'); light($('hPitch'), 0.5 + (w.st ?? 0) / 20, 0.5); set('hLoud', sign(w.db), 'dB from your usual'); light($('hLoud'), 0.5 + w.db / 20, 0.5); } else { set('hPitch', rep.voice.range.toFixed(1), 'semitones of movement'); light($('hPitch'), rep.voice.range / 16); set('hLoud', rep.voice.pausesPerMin.toFixed(0), 'pauses a minute'); light($('hLoud'), rep.voice.pausesPerMin / 30); }
  const f = rep.verbal.filter((x) => !on || x.t <= t).length; set('hFill', f, on ? 'fillers and hedges so far' : 'fillers and hedges');
  // A light comes on when the line that proves a check has been said. Delivery is judged on the whole talk.
  [...$('hChecks').children].forEach((li, k) => { const s = rep.scores[k], n = s.checks.filter((x) => x.ok && (!on || (s.name !== 'Delivery' && x.t <= t))).length; li.querySelectorAll('i').forEach((d, i) => d.classList.toggle('y', i < n)); });
}

/* ---------- open and analyse ---------- */
const others = async (id, kind) => (await store.all().catch(() => [])).filter((p) => p.id !== id && (p.mode || 'pitch') === kind).sort((a, b) => b.at - a.at);
// Each saved talk carries a short summary, so lists and comparisons need no new analysis. Talks saved by older versions get theirs here.
async function summed(list) {
  const old = list.filter((p) => p.sum?.v !== 3); if (!old.length) return list;
  const sums = await brain('sums', { recs: old.map(lean) }); old.forEach((p, i) => { p.sum = sums[i]; if (p.sum) store.put(p).catch(() => {}); });
  return list.filter((p) => p.sum);
}
const guideFor = async (list) => { const rated = list.filter((p) => p.ratings?.length); return rated.length < 8 ? undefined : brain('guide', { rated: (await summed(rated)).map((p) => ({ human: human(p), sum: p.sum })) }); };
// keep: the preview is already running, so leave the picture and the position alone.
async function open(r, { keep, ready } = {}) {
  if (playing && !keep) pause();
  const list = r.id === 'demo' ? [] : await others(r.id, r.mode || 'pitch'), guide = await guideFor(list), done = ready ?? (r.id === 'demo' ? page.report : await brain('report', { rec: lean(r), guide }));
  rec = { ...r, guide, past: list, mode: done.mode }; other = list[0]?.id; blind = false; limit = Infinity; tab = 'fixes'; $('live').style.visibility = ''; document.body.classList.remove('early');
  if (!keep) {
    t = 0; lit = unit = -1; $('caption').textContent = ''; if (!recorder) view?.live(null);
    const own = r.player && readLink(String(r.link)); // rebuilt from the link, so an imported file cannot name its own frame
    if (own?.player && embed(own)) { if (r.audio) video.src = URL.createObjectURL(r.audio); } else if (r.audio) show(r.audio); else unload();
  }
  refresh(done, !keep); if (held) { held = false; preview(); }
}
function adopt(r) { rep = r; rep.flat = rep.units.flatMap((u, i) => u.words.map((w) => Object.assign(w, { section: u.section, u: i }))); $('seek').max = end(); lit = unit = -1; hudBuild(); }
function refresh(r, fresh = false) {
  adopt(r); rec.sum = r.sum; rec.units = rep.units.map(({ words, text, section }) => ({ words, text, section })); view?.set(rep, undefined, fresh); draw(); draw2d();
}
// Any change to the words, the sections or the type of talk goes back to Python for new scores.
async function rescore(change) {
  const y = scrollY; $('report').setAttribute('aria-busy', 'true');
  try { refresh(await brain('report', { rec: lean(rec), guide: rec.guide, change })); save(); } catch (e) { say(e.message); }
  $('report').removeAttribute('aria-busy'); scrollTo(0, y);
}
const save = () => (rec.id === 'demo' ? null : store.put({ ...rec, guide: undefined, past: undefined }).catch(() => say('This browser would not save the talk. Export it to keep it.')));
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
const mb = (n) => (n / 1e6).toFixed(0);

// from: where the talk came from, for links { link, player, offset }.
async function run(blob, name, from = {}) {
  say(''); if (playing) pause(); limit = 0; state('busy'); step('Opening the sound', 0.02); scrollTo(0, 0); $('caption').textContent = $('word').textContent = $('cue').textContent = ''; $('live').style.visibility = 'hidden'; view?.live([]);
  if (from.player && frame) { frame.on = null; frame.pause(); video.src = URL.createObjectURL(blob); } else show(blob);
  const kind = mode();
  try {
    let pcm, raw = [];
    try { pcm = await decode(blob); } catch { throw new Error('This file has no sound this browser can read. Try MP4, WebM, MP3, M4A or WAV.'); }
    total = pcm.length / 16000;
    if (total < 8) throw new Error('That is under 8 seconds. Use at least one full section of the talk.');
    if (total > 1200) throw new Error('Talks are limited to 20 minutes. Trim it to the part that matters.');
    const [, model, language] = LANGS[$('lang').value], guide = await guideFor(await others('', kind));
    const tell = (what, d) => {
      if (what === 'python') step('Starting the analysis', 0.04, 'The first time takes a few seconds longer.');
      if (what === 'voice') { step('Measuring your voice', 0.1, 'Pitch, loudness and pauses are done. Loading the speech model.'); raw = d.bars; if (raw.length) { view?.live(null); view?.set({ units: [{ section: 'raw', words: raw }] }, total); } }
      if (what === 'model') step('Getting the speech model', 0.1 + 0.25 * (d.done / d.total || 0), `${d.done.toFixed(0)} of ${d.total.toFixed(0)} MB. This happens once.`);
      if (what === 'words') { step('Writing down every word', 0.36 + 0.62 * (d.done / d.total), d.count ? `${d.count} words so far, part ${d.done + 1} of ${d.total}.` : 'The preview starts when the first part is ready.'); if (d.report) early(d.report, d.until, raw); }
    };
    rec = { id: crypto.randomUUID(), name: name || 'Untitled talk', at: Date.now(), consent: true, lang: language, mode: kind, audio: blob, ratings: [], ...from };
    $('stop').onclick = () => stop();
    const out = await brain('listen', { pcm, mode: kind, guide }, { model, language, tell }), running = limit > 0;
    step('Writing the report', 0.99); await open({ ...rec, ...out }, { keep: running }); state('done'); await save();
    if (!running) preview(); // analysed first, then shown with its notes
  } catch (e) { limit = Infinity; await open(demo()); state('start'); say(e.message); }
}
// A long talk: the first parts are ready, so show them with their notes while the rest is still being read.
function early(r, until, raw) {
  const first = !limit; limit = until; document.body.classList.add('early'); adopt(r); $('live').style.visibility = '';
  view?.set({ units: [...rep.units, { section: 'raw', words: raw.filter((x) => x.s > rep.flat.at(-1).e) }] }, total, false);
  if (first) { t = 0; preview(); } else if (held) { held = false; preview(); } else draw2d();
}
$('lang').onchange = () => memo('lang', $('lang').value);
$('modes').onchange = () => memo('mode', mode());
$('pick').onclick = () => $('file').click();
$('file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f, f.name.replace(/\.\w+$/, '')); };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0], s = document.body.dataset.state; if (f && s !== 'busy' && !recorder) run(f, f.name.replace(/\.\w+$/, '')); });

/* ---------- links ---------- */
let link;
$('start').onsubmit = (e) => { e.preventDefault(); go($('link').value); };
async function go(text) {
  link = readLink(text); if (!link) return say('Paste a full link, such as https://youtu.be/…, or upload the file.');
  say(''); if (playing) pause();
  if (link.kind === 'embed') return tabFlow(link);
  state('busy'); step(`Opening ${link.site}`, 0.03, 'Looking for the video file.'); unload(); const stop = new AbortController(); $('stop').onclick = () => stop.abort();
  try {
    const { blob, name } = await fetchLink(link.src, (g, n) => step(`Downloading from ${link.site}`, n ? 0.03 + 0.05 * (g / n) : 0.05, n ? `${mb(g)} of ${mb(n)} MB` : `${mb(g)} MB`), stop.signal);
    if (stop.signal.aborted) throw new DOMException('', 'AbortError'); await run(blob, name || link.site, { link: link.page });
  } catch (e) {
    if (e.name === 'AbortError') { open(demo()); state('start'); return say('Cancelled.'); }
    if (e.status === 422) return tabFlow(link, e.message); open(demo()); state('start'); say(e.message);
  }
}
// The site keeps its file to itself, so listen to the tab while it plays.
function tabFlow(l, why = '') {
  link = l; const inside = l?.player && embed(l), can = canListen(); if (!inside) unload(); state('tab'); $('tabMsg').textContent = ''; $('listen').hidden = !can; $('listen').textContent = 'Listen'; $('caption').textContent = $('word').textContent = '';
  $('tabOpen').hidden = !l?.page || (inside && can); if (l?.page) $('tabOpen').href = l.page;
  $('tabTitle').textContent = !can ? 'Use Chrome or Edge on a computer' : inside ? `Play it here from ${l.site}` : 'Listen to another tab';
  $('tabWhy').textContent = !can ? `${why || (l ? `${l.site} does not give out its video file.` : '')} The app can listen while a video plays, but this browser does not allow it. Open this page in Chrome or Edge on a computer, or upload the video file.`.trim()
    : inside ? `${l.site} does not give out its video file, so the app listens while the video plays once.` : `${why} The app can listen to any tab while its video plays, and shows it here.`.trim();
  const auto = inside && frame?.auto;
  $('tabSteps').innerHTML = !can ? '' : (inside ? ['Press Listen.', 'Choose this tab and keep “Also share tab audio” on.', auto ? 'The video starts by itself and the analysis begins when it ends.' : 'Press play in the ring. Press Finish when the talk ends.'] : ['Open the video in another tab.', 'Press Listen, pick that tab, and keep “Also share tab audio” on.', 'Play the video. Come back and press Finish when it ends.']).map((s) => `<li>${s}</li>`).join('');
}
$('tabBtn').hidden = !canListen();
$('tabBtn').onclick = () => tabFlow(null);
$('tabBack').onclick = () => { if (recorder) { recorder.drop = true; recorder.stop(); } unload(); open(demo()); state('start'); };
$('listen').onclick = async () => {
  if (recorder) return recorder.stop();
  $('tabMsg').textContent = ''; const l = link, inside = !!frame;
  try {
    const stream = await shareTab(inside); let offset = null, t0 = 0;
    if (!inside) { video.srcObject = new MediaStream(stream.getVideoTracks()); video.muted = true; video.onloadedmetadata = () => screen('video', video.videoWidth / video.videoHeight); video.play().catch(() => {}); }
    capture(inside ? new MediaStream(stream.getAudioTracks()) : stream, $('listen'), 'Finish', 'Listen', (blob) => run(blob, l ? `${l.site} video` : 'Tab recording', inside ? { link: l.page, player: l.player, site: l.site, tall: l.tall, offset: offset ?? 0 } : l ? { link: l.page } : {}), () => stream.getTracks().forEach((x) => x.stop()));
    t0 = performance.now(); stream.getVideoTracks()[0].onended = () => recorder?.stop();
    if (frame?.auto) { frame.on = (what, v) => { if (what === 'time' && offset === null && v > 0.2) offset = v - (performance.now() - t0) / 1000; if (what === 'ended') recorder?.stop(); }; frame.mute(false); frame.seek(0); frame.play(); }
  } catch (e) { $('tabMsg').textContent = e.name === 'NotAllowedError' ? 'Sharing was cancelled. Press Listen to try again.' : e.message; }
};

/* ---------- recording: microphone or tab ---------- */
function capture(stream, button, during, after, done, close) {
  const parts = [], t0 = Date.now(), ctx = new AudioContext(), an = ctx.createAnalyser(), bins = new Uint8Array(128), hasVideo = stream.getVideoTracks().length > 0; an.fftSize = 512; an.smoothingTimeConstant = 0.75; ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(an);
  recorder = new MediaRecorder(stream, hasVideo ? { videoBitsPerSecond: 1.5e6 } : {}); const me = recorder; let heard = 0; me.ondataavailable = (e) => parts.push(e.data);
  const tick = setInterval(() => { const s = (Date.now() - t0) / 1000; button.textContent = `${during}, ${fmt(s)}`; if (s > 6 && !heard) $('tabMsg').textContent = 'No sound yet. Is the video playing, and is tab audio shared?'; else if (heard) $('tabMsg').textContent = ''; if (s > 1195) me.stop(); }, 250);
  const waves = () => { if (me.state === 'inactive') return; an.getByteFrequencyData(bins); let mx = 0; const v = Float32Array.from({ length: 60 }, (_, i) => { const x = bins[2 + i] / 255; mx = Math.max(mx, x); return x * x; }); if (mx > 0.25) heard = 1; view?.live(v); requestAnimationFrame(waves); };
  me.onstop = () => { clearInterval(tick); ctx.close(); close(); video.srcObject = null; recorder = null; view?.live(null); button.textContent = after; button.classList.remove('on'); if (!me.drop) done(new Blob(parts, { type: me.mimeType })); };
  me.start(1000); button.classList.add('on'); waves();
}
const mic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); // browser voice processing changes loudness, so switch it off
$('rec').onclick = async () => {
  if (recorder) return recorder.stop();
  try { const s = await mic(); say(''); unload(); if (playing) pause(); capture(s, $('rec'), 'Stop', 'Record', (b) => run(b, `Recording ${new Date().toLocaleString()}`), () => s.getTracks().forEach((x) => x.stop())); } catch { recorder = null; say('The microphone is blocked. Allow it in your browser settings, or upload a file.'); }
};
// Say one line again and see at once whether it improved. Needs no speech model.
async function retake(b) {
  if (recorder) return recorder.stop();
  const u = rep.units[b.dataset.retake], out = b.closest('li').querySelector('[role=status]');
  try {
    const s = await mic(); if (playing) pause(); out.textContent = `Say it now: “${u.text}”`;
    capture(s, b, 'Stop', 'Say it again', async (blob) => {
      try {
        out.textContent = await brain('again', { pcm: await decode(blob), unit: u });
      } catch (e) { out.textContent = e.message; }
    }, () => s.getTracks().forEach((x) => x.stop()));
  } catch { recorder = null; out.textContent = 'The microphone is blocked. Allow it in your browser settings.'; }
}

/* ---------- report ---------- */
function draw() {
  $('done').innerHTML = panel(rep); $('report').innerHTML = report(rep, rec, { modes: MODES, sections: SECTIONS, other });
  document.body.classList.toggle('blind', blind); $('rate').hidden = !blind; spans = [...document.querySelectorAll('.lines p span')]; lit = -1; go2(tab);
}
// One part of the report at a time. Printing shows them all.
function go2(id) {
  tab = $(id)?.role === 'tabpanel' ? id : 'fixes';
  for (const b of document.querySelectorAll('[role=tab]')) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $(b.dataset.tab).hidden = !on; }
  if (tab === 'timeline') chart(); if (tab === 'compare') diff();
}
document.addEventListener('click', (e) => {
  const id = e.target.dataset?.tab ?? e.target.closest('a[href^="#"]')?.hash.slice(1); if (!id || $(id)?.role !== 'tabpanel') return;
  e.preventDefault(); go2(id); $('report').scrollIntoView(); $(`tab-${id}`).focus({ preventScroll: true });
});
$('report').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step || e.target.role !== 'tab') return;
  const all = [...document.querySelectorAll('[role=tab]')], b = all.at((all.indexOf(e.target) + step) % all.length); go2(b.dataset.tab); b.focus();
});
addEventListener('beforeprint', () => { for (const s of document.querySelectorAll('[role=tabpanel]')) s.hidden = false; chart(); diff(); });
addEventListener('afterprint', () => go2(tab));
async function diff() {
  const p = rec.past?.find((x) => x.id === other), box = $('diff'); if (!p || !box) return;
  try { const [old] = await summed([p]); box.innerHTML = old ? table(await brain('compare', { now: rep.sum, then: old.sum })) : '<p>That talk could not be read.</p>'; } catch (e) { box.textContent = e.message; }
}
function chart() {
  const c = chartOf(rep, $('chart').clientWidth, end()); xOf = c.x; $('chart').innerHTML = c.html; $('chart').firstChild.onclick = (e) => seek(c.time(e.offsetX)); draw2d();
}
let rw; addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(() => rep && $('chart')?.clientWidth && chart(), 150); });

$('report').addEventListener('change', async (e) => {
  const li = e.target.closest('[data-u]'); if (li && e.target.tagName === 'SELECT') { rec.units[li.dataset.u].section = e.target.value; rec.llm = null; rescore(); }
  if (e.target.id === 'as') { rec.mode = e.target.value; rec.llm = null; for (const u of rec.units) if (u.section !== 'skip') delete u.section; await rescore(); $('as').focus(); }
  if (e.target.id === 'with') { other = e.target.value; diff(); }
});
$('done').onclick = (e) => { if (e.target.id === 'again') { if (playing) pause(); state('start'); $('link').value = ''; $('link').focus(); } };
$('report').addEventListener('click', async (e) => {
  const id = e.target.id, li = e.target.closest('[data-u]');
  if (e.target.dataset.retake) retake(e.target);
  if (e.target.className === 'edit') {
    const u = rec.units[li.dataset.u], box = li.querySelector('div');
    if (e.target.textContent === 'Edit') { box.innerHTML = `<textarea aria-label="Words">${esc(u.text)}</textarea>`; box.firstChild.focus(); e.target.textContent = 'Save'; return; }
    const text = box.firstChild.value.trim(); if (text) { rec.llm = null; rescore({ unit: +li.dataset.u, text }); } else draw();
  }
  if (id === 'copy') { const text = $('paper').innerText; try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch { getSelection().selectAllChildren($('paper')); e.target.textContent = 'Selected, press copy'; } setTimeout(() => { if (e.target.isConnected) e.target.textContent = 'Copy draft'; }, 2500); }
  if (id === 'useAi') { $('aiMsg').textContent = ''; $('ai').showModal(); }
  if (id === 'print') print();
  if (id === 'export') download([rec], rec.name).catch((x) => say(x.message));
  if (id === 'rateBtn') { blind = true; draw(); draw2d(); $('rate').scrollIntoView({ block: 'center' }); $('rater').focus(); }
  if (id === 'del' && armed(e.target)) { await store.del(rec.id); open(demo()); state('start'); scrollTo(0, 0); }
});
$('report').addEventListener('input', (e) => { if (e.target.closest('#rate') && e.target.type === 'range') e.target.nextElementSibling.value = e.target.value; });
$('report').addEventListener('submit', (e) => {
  e.preventDefault();
  const rater = $('rater').value.trim(), scores = Object.fromEntries(MODES[rep.mode].criteria.map((c) => [c, +e.target.elements[c].value]));
  rec.ratings = [...(rec.ratings || []).filter((x) => x.rater !== rater), { rater, scores }]; blind = false; save(); draw(); draw2d();
});
const armed = (b) => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = 'Press again to delete'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Delete'; } }, 3000); return false; };

/* ---------- Claude ---------- */
$('aiGo').onclick = async () => {
  const key = $('key').value.trim(); if (!key) { $('aiMsg').textContent = 'Paste a key first.'; return; }
  $('aiGo').disabled = true; $('aiMsg').textContent = 'Starting';
  try {
    rec.llm = await brain('judge', { rec: lean(rec) }, { key, tell: (_, d) => { $('aiMsg').textContent = `${d.done} of ${d.total} readings done`; } });
    $('ai').close(); await rescore();
  } catch (e) { $('aiMsg').textContent = e.message; }
  $('aiGo').disabled = false;
};

/* ---------- library and study ---------- */
async function download(list, name) {
  const text = await brain('export', { recs: list.map(({ audio: _, guide: __, past: ___, ...p }) => p) });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, '-')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function library() {
  const list = await summed((await store.all().catch(() => [])).sort((a, b) => b.at - a.at)).catch(() => []);
  $('libList').innerHTML = list.map((p) => `<p class="item"><button data-open="${esc(p.id)}">${esc(p.name)}</button><span>${MODES[p.sum.mode].name}, ${p.sum.overall.toFixed(1)}/5${p.ratings?.length ? `, people ${human(p).toFixed(1)}` : ''}</span><button data-del="${esc(p.id)}">Delete</button></p>`).join('') || '<p>Nothing saved yet. Analyse a recording and it will appear here, on this device only.</p>';
  const talks = list.filter((p) => p.ratings?.length).map((p) => ({ overall: p.sum.overall, human: human(p), raters: p.ratings.length, ratings: MODES[p.sum.mode].criteria.map((c) => p.ratings.map((k) => k.scores[c]).filter(Number.isFinite)) }));
  const few = talks.length < 8 && talks.filter((x) => x.raters > 1).length < 5, s = few ? {} : await brain('study', { talks }), f = (v) => (Number.isFinite(v) ? v.toFixed(2) : 'not enough variation');
  $('study').innerHTML = `<h3>Does the score agree with people?</h3>${s.many >= 5 ? `<p>Agreement between raters (Krippendorff’s alpha): <b>${f(s.alpha)}</b>. ${s.alpha >= 0.67 ? 'Good enough to use.' : 'Below 0.67, so fix the rating guide before collecting more.'}</p>` : ''}${s.ci ? `<p>App against people (Spearman): <b>${f(s.spearman)}</b>${Number.isFinite(s.ci[0]) ? `, 95% interval ${f(s.ci[0])} to ${f(s.ci[1])}` : ''}. NDCG@10: <b>${f(s.ndcg)}</b>. From ${talks.length} talks.</p>` : `<p>${talks.length} of 8 rated talks needed for a first comparison. Aim for 100 before you trust it.</p>`}`;
}
$('openLib').onclick = async () => { warm(); await library(); $('lib').showModal(); };
$('libList').onclick = async (e) => {
  const { open: o, del } = e.target.dataset;
  if (o) { e.target.textContent = 'Opening'; await open(await store.get(o)); $('lib').close(); state('done'); scrollTo(0, 0); }
  if (del && armed(e.target)) { await store.del(del); if (rec.id === del) { open(demo()); state('start'); } library(); }
};
$('exportAll').onclick = async () => download(await store.all(), 'my-talks').catch((e) => { $('study').textContent = e.message; });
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
      delete c.report; delete c.llm; delete c.past; c.mode = MODES[c.mode] ? c.mode : 'pitch'; for (const k of ['link', 'player']) if (c[k] && !/^https:\/\//.test(c[k])) delete c[k]; [c.sum] = await brain('sums', { recs: [lean(c)] }); if (!c.sum) throw 0; await store.put(c);
    }
    library();
  } catch { $('study').innerHTML = '<p class="warn">That file is not a Pitch Analyzer export.</p>'; }
  e.target.value = '';
};

/* ---------- install and boot ---------- */
let ask; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; $('install').hidden = false; });
$('install').onclick = () => { ask?.prompt(); $('install').hidden = true; };

// Python takes a moment to start, so begin as soon as someone shows they will need it.
const warm = () => brain('ready').catch(() => {});
$('start').addEventListener('focusin', warm, { once: true }); $('start').addEventListener('pointerdown', warm, { once: true }); $('report').addEventListener('pointerdown', warm, { once: true });
await open(demo());
const boot = async () => {
  try {
    const [{ createScene }] = await Promise.all([import('./scene.js'), document.fonts?.load('700 20px "Anybody Variable"').catch(() => {})]);
    await new Promise((ok) => setTimeout(ok)); // let the page answer a tap before the heavy part
    view = createScene($('view'), {
      colors: COLORS, labels: () => MODES[rep.mode].labels, onPick: (w) => idle() && seek(w.s + 0.01), onScrub: (d) => idle() && seek(t + d),
      onHover: (w, e) => {
        const el = $('tip3d'); el.hidden = !w?.w; if (!w?.w) return;
        el.innerHTML = `<b>${esc(w.w)}</b> ${fmt(w.s)}, ${label(w.section).toLowerCase()}<br>${w.st == null ? 'no clear pitch' : `${w.st >= 0 ? '+' : ''}${w.st.toFixed(1)} semitones`}, ${w.db >= 0 ? '+' : ''}${w.db.toFixed(1)} dB`;
        const b = $('stage').getBoundingClientRect(); el.style.transform = `translate(${Math.min(e.clientX - b.left + 14, b.width - 210)}px,${e.clientY - b.top - 64}px)`;
      },
      inset: () => { const s = $('stage').getBoundingClientRect(), p = $('panel').getBoundingClientRect(), l = $('live').getBoundingClientRect(); return innerWidth > 1100 ? [p.right - s.left + 10, 96, l.width ? s.right - l.left + 10 : 40, 150] : [6, 6, 6, 6]; },
      onLayout: (x, y, r) => { const c = $('view'), st = $('core').style; st.transform = `translate(${c.offsetLeft + x}px,${c.offsetTop + y}px) translate(-50%,-50%)`; st.setProperty('--r', `${r}px`); $('stage').style.setProperty('--x', `${c.offsetLeft + x}px`); },
    });
    if (recorder || document.body.dataset.state === 'busy') return;
    view.set(rep); draw2d();
  } catch (e) { console.warn(e); document.body.classList.add('no3d'); }
};
'requestIdleCallback' in window ? requestIdleCallback(boot, { timeout: 600 }) : setTimeout(boot, 50);
// Opened from a phone's share sheet or a link such as /?link=https://…
const shared = new URLSearchParams(location.search), given = ['link', 'url', 'text'].map((k) => shared.get(k)).find((v) => v && readLink(v));
if (given) { $('link').value = readLink(given).page; history.replaceState(null, '', '/'); if (readLink(given).kind === 'embed') go(given); else say('Press Analyse to open this link.'); }
