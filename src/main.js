import { analyze, fmt, guideFrom, pct, SECTIONS, spread } from './analyze.js';
import { compare } from './insights.js';
import { canListen, download as fetchLink, readLink, remote, shareTab } from './links.js';
import { MODES } from './modes.js';
import { demo } from './demo.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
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

let rec, rep, view, worker, recorder, frame, other, playing = false, t = 0, clockAt = 0, blind = false;
const video = $('video'), label = (s) => MODES[rep?.mode ?? 'pitch'].labels[s] ?? s;
const idle = () => !['busy', 'tab'].includes(document.body.dataset.state);
const state = (s) => { document.body.dataset.state = s; for (const id of ['start', 'tab', 'busy', 'done']) $(id).hidden = id !== s; view?.layout(); };

/* ---------- centre of the ring: video, player or the spoken word ---------- */
function screen(kind, ratio = 16 / 9) { $('core').dataset.kind = kind; $('core').style.setProperty('--ar', ratio); video.hidden = kind !== 'video'; $('embed').hidden = kind !== 'embed'; }
function unload() {
  frame?.close(); frame = null; $('embed').replaceChildren(); if (video.src) URL.revokeObjectURL(video.src); video.srcObject = null; video.removeAttribute('src'); video.load(); screen('word');
}
function show(blob, quiet) {
  unload(); video.src = URL.createObjectURL(blob); video.muted = !!quiet;
  video.onloadedmetadata = () => { if (video.duration === Infinity) { video.currentTime = 1e7; video.ondurationchange = () => { video.currentTime = 0; video.ondurationchange = null; }; } if (video.videoWidth) screen('video', video.videoWidth / video.videoHeight); if (quiet) video.play().catch(() => {}); };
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
const end = () => rep.flat.at(-1).e + 0.3;
let spans = [], lit = -1, unit = -1, hudAt = -1;
const type = (w) => `--w:${Math.round(Math.max(62, Math.min(150, 100 + (w.db || 0) * 7)))}%;--g:${Math.round(Math.max(260, Math.min(880, 520 + (w.st || 0) * 52)))}`;
function draw2d() {
  $('clock').textContent = `${fmt(t)} / ${fmt(end())}`; $('seek').value = t; $('seek').setAttribute('aria-valuetext', fmt(t));
  view?.time(t, playing);
  const line = $('head2d'); if (line) line.setAttribute('x1', xOf(t)), line.setAttribute('x2', xOf(t));
  let i = rep.flat.findIndex((w) => t < w.e); if (i < 0) i = rep.flat.length - 1; const w = rep.flat[i], on = t > 0 || playing;
  if (i !== lit || !on) { spans[lit]?.classList.remove('on'); lit = i; if (on) spans[i]?.classList.add('on'); $('word').textContent = on ? w.w : ''; $('word').style.cssText = `${type(w)};color:var(--${w.section})`; }
  if (on ? w.u !== unit : unit !== -1) { unit = on ? w.u : -1; $('caption').innerHTML = on ? rep.units[unit].words.map((x) => `<span style="${type(x)}">${esc(x.w)}</span>`).join(' ') : ''; }
  if (on) [...$('caption').children].forEach((s, k) => s.classList.toggle('said', rep.units[unit].words[k].s <= t));
  if (Math.abs(t - hudAt) > 0.18 || !on) hud(on, w);
}
function loop() {
  if (!playing) return;
  t = rec.audio ? video.currentTime : (performance.now() - clockAt) / 1000;
  if (t >= end() || video.ended) { pause(); seek(0); }
  draw2d(); requestAnimationFrame(loop);
}
function pause() { playing = false; video.pause(); frame?.pause(); icon(); document.body.classList.remove('playing'); }
const icon = () => { $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); $('play').querySelector('path').setAttribute('d', playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'); };
async function play() {
  if (rec.audio) { video.muted = false; video.currentTime = t; await video.play(); } else clockAt = performance.now() - t * 1000;
  if (frame?.auto) { frame.mute(true); frame.seek(t + (rec.offset || 0)); frame.play(); }
  playing = true; icon(); document.body.classList.add('playing'); loop();
}
function seek(v) { t = Math.max(0, Math.min(v, end())); if (rec.audio) video.currentTime = t; if (playing && frame?.auto) frame.seek(t + (rec.offset || 0)); clockAt = performance.now() - t * 1000; draw2d(); }
$('play').onclick = () => (playing ? pause() : play().catch(() => say('This browser could not play the recording.')));
$('seek').oninput = (e) => seek(+e.target.value);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-t]'); if (!b || document.body.dataset.state === 'busy') return;
  seek(+b.dataset.t); if (b.tagName === 'BUTTON') { $('stage').scrollIntoView({ block: 'start' }); if (!playing) $('play').click(); }
});
addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.target.closest('input,textarea,select,button,a,dialog') && !$('player').hidden) { e.preventDefault(); $('play').click(); } });

/* ---------- live readouts ---------- */
const DOTS = 22, dots = (a, b) => `<span class="dots">${Array.from({ length: DOTS }, (_, i) => `<i class="${i / DOTS >= a && i / DOTS < b ? 'band' : ''}"></i>`).join('')}</span>`;
const light = (el, v, from = 0) => { const n = Math.round(Math.max(0, Math.min(1, v)) * DOTS), m = Math.round(from * DOTS); [...el.querySelectorAll('.dots i')].forEach((d, i) => d.classList.toggle('y', i < Math.max(n, m + (m ? 1 : 0)) && i >= Math.min(n, m))); };
function hudBuild() {
  const g = rep.guide; $('live').innerHTML = `<p id="hSec"></p><div id="hPace"><b></b><span>words a minute</span>${dots(g.wpm[0] / 240, g.wpm[1] / 240)}</div><div id="hPitch"><b></b><span></span>${dots(2, 2)}</div><div id="hLoud"><b></b><span></span>${dots(2, 2)}</div><div id="hFill"><b></b><span></span></div>`;
  $('parts').innerHTML = rep.units.map((u, i) => `<i style="flex:${Math.max(0.01, (rep.units[i + 1]?.words[0].s ?? end()) - (i ? u.words[0].s : 0))};background:var(--${u.section})"></i>`).join('');
}
function hud(on, w) {
  hudAt = t; const sign = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`, set = (id, b, s) => { $(id).children[0].textContent = b; if (s) $(id).children[1].textContent = s; };
  const near = on ? rep.flat.filter((x) => x.s > t - 8 && x.s <= t) : [], span = Math.min(8, t - rep.flat[0].s), pace = near.length > 3 && span > 2 ? (near.length / span) * 60 : rep.voice.wpm;
  $('hSec').textContent = on ? label(w.section) : 'Whole talk'; $('hSec').style.color = on ? `var(--${w.section})` : '';
  set('hPace', pace.toFixed(0)); light($('hPace'), pace / 240);
  if (on) { set('hPitch', sign(w.st ?? 0), 'semitones from your usual'); light($('hPitch'), 0.5 + (w.st ?? 0) / 20, 0.5); set('hLoud', sign(w.db), 'dB from your usual'); light($('hLoud'), 0.5 + w.db / 20, 0.5); } else { set('hPitch', rep.voice.range.toFixed(1), 'semitones of movement'); light($('hPitch'), rep.voice.range / 16); set('hLoud', rep.voice.pausesPerMin.toFixed(0), 'pauses a minute'); light($('hLoud'), rep.voice.pausesPerMin / 30); }
  const f = rep.verbal.filter((x) => !on || x.t <= t).length; set('hFill', f, on ? 'fillers and hedges so far' : 'fillers and hedges');
}

/* ---------- open and analyse ---------- */
async function open(r) {
  if (playing) pause();
  rec = r; t = 0; blind = false; lit = unit = -1; $('caption').textContent = ''; $('live').style.visibility = ''; if (!recorder) view?.live(null);
  const own = r.player && readLink(String(r.link)); // rebuilt from the link, so an imported file cannot name its own frame
  if (own?.player && embed(own)) { if (r.audio) video.src = URL.createObjectURL(r.audio); } else if (r.audio) show(r.audio); else unload();
  const list = (await store.all().catch(() => [])).filter((p) => p.id !== r.id && (p.mode || 'pitch') === (r.mode || 'pitch')); other = list.sort((a, b) => b.at - a.at)[0]?.id;
  rec.guide = guideFrom(list.map((p) => ({ human: human(p), r: safe(p) })).filter((p) => p.r));
  rec.past = list; refresh();
}
const safe = (p) => { try { return analyze(p); } catch { return null; } };
const human = (p) => { const s = (p.ratings || []).flatMap((x) => Object.values(x.scores)); return s.length ? s.reduce((a, b) => a + b) / s.length : 0; };
function measure(r, guide) { rep = analyze(r, guide); rep.flat = rep.units.flatMap((u, i) => u.words.map((w) => Object.assign(w, { section: u.section, u: i }))); $('seek').max = end(); hudBuild(); }
function refresh() {
  measure(rec, rec.guide); rec.units = rep.units.map(({ words, text, section }) => ({ words, text, section })); view?.set(rep); draw(); draw2d();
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

// The whole voice, before any word is known: one bar for each stretch of about a quarter second.
function outline(f0, db) {
  const n = 26, all = [...f0].filter((h) => h > 0).sort((a, b) => a - b), mid = all[all.length >> 1], loud = [...db].sort((a, b) => a - b), top = loud[Math.floor(loud.length * 0.9)], bars = [];
  for (let i = 0; i + n <= f0.length; i += n) { let f = 0, k = 0, d = 0; for (let j = i; j < i + n; j++) { if (f0[j] > 0) { f += f0[j]; k++; } d += db[j] / n; } if (k > n / 3) bars.push({ w: '', s: i / 100, e: (i + n) / 100, st: 12 * Math.log2(f / k / mid), db: d - top + 4 }); }
  return bars;
}
// from: where the talk came from, for links { link, player, offset }.
export async function run(blob, name, from = {}) {
  say(''); state('busy'); step('Opening the sound', 0.02); if (playing) pause(); scrollTo(0, 0); $('caption').textContent = ''; $('word').textContent = ''; $('live').style.visibility = 'hidden'; view?.live([]);
  if (from.player && frame) { frame.on = null; if (frame.auto) { frame.mute(true); frame.seek(from.offset || 0); frame.play(); } } else show(blob, true);
  const kind = mode();
  try {
    let pcm;
    try { pcm = await decode(blob); } catch { throw new Error('This file has no sound this browser can read. Try MP4, WebM, MP3, M4A or WAV.'); }
    const secs = pcm.length / 16000;
    if (secs < 8) throw new Error('That is under 8 seconds. Use at least one full section of the talk.');
    if (secs > 1200) throw new Error('Talks are limited to 20 minutes. Trim it to the part that matters.');
    const [, model, language] = LANGS[$('lang').value], out = {}; let raw = [];
    await new Promise((ok, no) => {
      worker ??= new Worker(new URL('./work.js', import.meta.url), { type: 'module' });
      worker.onerror = () => no(new Error('The analyser could not start in this browser. Update it and try again.'));
      $('stop').onclick = () => { worker.terminate(); worker = null; no(new Error('Cancelled.')); };
      worker.onmessage = ({ data: d }) => {
        if (d.step === 'voice') { Object.assign(out, { f0: d.f0, db: d.db, quality: d.quality }); step('Measuring your voice', 0.1, 'Pitch, loudness and pauses are done. Loading the speech model.'); raw = outline(d.f0, d.db); if (raw.length) { view?.live(null); view?.set({ units: [{ section: 'raw', words: raw }] }, secs); } }
        if (d.step === 'model') step('Getting the speech model', 0.1 + 0.25 * (d.done / d.total || 0), `${d.done.toFixed(0)} of ${d.total.toFixed(0)} MB. This happens once.`);
        if (d.step === 'words') {
          step('Writing down every word', 0.36 + 0.62 * (d.done / d.total), d.words.length ? `${d.words.length} words so far, part ${d.done + 1} of ${d.total}.` : 'The first words take a few seconds.');
          if (!$('video').hidden && Number.isFinite(d.at)) video.currentTime = d.at; // the preview follows the part being read
          if (d.words.length > 4) { try { measure({ ...out, words: d.words, mode: kind }); $('live').style.visibility = ''; view?.set({ units: [...rep.units, { section: 'raw', words: raw.filter((x) => x.s > rep.flat.at(-1).e) }] }, secs, false); $('caption').textContent = rep.units.at(-1).text; hud(false); } catch {} }
        }
        if (d.step === 'done') { out.words = d.words; ok(); }
        if (d.step === 'error') no(new Error(d.message));
      };
      worker.postMessage({ pcm, model, language }, [pcm.buffer]);
    });
    await open({ id: crypto.randomUUID(), name: name || 'Untitled talk', at: Date.now(), consent: true, lang: language, mode: kind, audio: blob, ratings: [], ...from, ...out });
    await save(); state('done');
  } catch (e) { await open(demo()); state('start'); say(e.message); }
}
$('lang').onchange = () => memo('lang', $('lang').value);
$('modes').onchange = () => { memo('mode', mode()); if (rec.id === 'demo') return; rec.mode = mode(); };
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
    capture(s, b, 'Stop', b.closest('.do') ? 'Say again' : 'Say it again', async (blob) => {
      try {
        const [pcm, { prosody, quantile, median }] = [await decode(blob), await import('./prosody.js')], p = prosody(pcm), v = p.f0.filter((h) => h > 0); if (v.length < 40) throw 0;
        const base = median(v), st = v.map((h) => 12 * Math.log2(h / base)), move = quantile(st, 0.9) - quantile(st, 0.1), cut = quantile(p.db, 0.95) - 22, on = p.db.findIndex((d) => d > cut), off = p.db.length - [...p.db].reverse().findIndex((d) => d > cut), pace = u.words.length / Math.max(0.5, (off - on) / 100) * 60, was = u.f.range ?? 0;
        out.textContent = `Movement ${was.toFixed(1)} to ${move.toFixed(1)} semitones, pace ${(u.f.wps * 60).toFixed(0)} to ${pace.toFixed(0)} words a minute. ${move > was + 1 ? 'More alive than before. Keep this version.' : move < was - 1 ? 'Flatter than before. Exaggerate the key word, then try again.' : 'About the same. Exaggerate the key word until it feels silly.'}`;
      } catch { out.textContent = 'Too little voice was picked up. Move closer and try again.'; }
    }, () => s.getTracks().forEach((x) => x.stop()));
  } catch { recorder = null; out.textContent = 'The microphone is blocked. Allow it in your browser settings.'; }
}

/* ---------- report ---------- */
let xOf = () => 0;
const at = (s, say = fmt(s)) => `<button class="at" data-t="${s}">${say}</button>`;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const weakest = () => { const m = Math.min(...rep.scores.map((s) => s.score)), all = rep.scores.filter((s) => s.score === m); return all.find((s) => s.name === rep.tips[0]?.from) ?? all[0]; };
const headline = () => { const b = [...rep.scores].sort((a, c) => c.score - a.score), low = weakest(); return b[0].score === low.score ? 'Even across all five' : low.score > 3 ? `Strong. ${low.name} has room left` : `Strong on ${b[0].name.toLowerCase()}, weak on ${low.name.toLowerCase()}`; };
const group = (kind) => { const m = {}; for (const v of rep.verbal) if (v.kind === kind) (m[v.text] ??= []).push(v.t); return Object.entries(m).sort((a, b) => b[1].length - a[1].length); };
const chips = (g) => g.map(([w, ts]) => `<li><b>${esc(w)}</b> ${count(ts.length, 'time')} ${ts.slice(0, 6).map((s) => at(s)).join('')}</li>`).join('');
const unitAt = (s) => rep.units.findIndex((u) => s <= u.words.at(-1).e);
function draw() {
  const r = rep, M = MODES[r.mode], q = rec.quality, warn = [], o = r.opening, secs = (v) => (v == null ? 'never' : `${Math.round(v)} s`);
  if (q?.clip > 0.001) warn.push('The recording is distorted in places, so loudness is less reliable. Move back from the microphone.');
  if (q?.snr < 15) warn.push('There is a lot of background noise or music, so pitch and pauses are less reliable.');
  if (r.odd > 0.08) warn.push(`${pct(r.odd)} of word times looked wrong and were left out of pace figures.`);
  const fill = group('filler'), hedge = group('hedge'), dull = r.numbers.filter((n) => !n.landed), ai = rec.llm?.coach, qs = ai?.questions?.length ? ai.questions.map((x) => ({ q: x.question, a: x.answer, from: 'Claude' })) : r.questions;
  $('done').innerHTML = `<p class="score"><b>${r.overall.toFixed(1)}</b> out of 5</p><h2>${headline()}</h2>${r.tips[0] ? `<p>${esc((r.tips.find((x) => x.from === weakest().name) || r.tips[0]).text)}</p>` : ''}<div class="go"><a class="btn main" href="#fixes">See the full report</a><button type="button" id="again">Analyse another</button></div>`;
  $('report').innerHTML = `
  <nav class="tabs" aria-label="Report sections">${[['fixes', 'Fix first'], ['scores', 'Scores'], ['timeline', 'Timeline'], ['language', 'Your words'], ['asked', 'Questions'], ['draft', 'Next draft'], ['transcript', 'Transcript']].map(([i, n]) => `<a href="#${i}">${n}</a>`).join('')}</nav>
  <section id="fixes" class="top"><div class="sum"><p class="overall hide"><b>${r.overall.toFixed(1)}</b><span>out of 5</span></p>
    <div><p class="name">${esc(rec.name)}${rec.id === 'demo' ? '. Invented script with generated voice data and no sound.' : ''}</p><h2 class="hide">${headline()}</h2>
    <label class="as">Judge this as <select id="as">${Object.entries(MODES).map(([k, m]) => `<option value="${k}"${k === r.mode ? ' selected' : ''}>${m.name}</option>`).join('')}</select></label>${warn.map((w) => `<p class="warn">${w}</p>`).join('')}</div></div>
    <ol class="tips hide">${r.tips.map((x) => { const i = x.quote ? unitAt(x.t) : r.units.findIndex((u) => u.section === M.at[x.from]), u = r.units[i]; return `<li style="--c:${M.at[x.from] ? `var(--${M.at[x.from]})` : '#fff'}"><h3>${x.from}</h3><p>${esc(x.text)}</p>${u ? `<p class="q">${at(u.words[0].s, `Hear it at ${fmt(u.words[0].s)}`)} “${esc(x.quote || u.text)}”</p><button class="try" data-retake="${i}">Say it again</button><p class="small" role="status"></p>` : `<p class="q">No line in this talk does this yet. Your next draft below has a gap for it.</p>`}</li>`; }).join('') || '<li><p>Every check passed. Test it on a real listener next.</p></li>'}</ol></section>
  <form id="rate" hidden><h3>Rate without seeing the scores</h3><p>Listen first. 1 is poor, 5 is excellent.</p>
    <label>Your name <input id="rater" required maxlength="40"></label>
    ${M.criteria.map((c) => `<label>${c} <input type="range" min="1" max="5" value="3" name="${c}"><output>3</output></label>`).join('')}
    <button class="main">Save rating</button></form>
  <section id="scores" class="hide"><h2>Scores and proof</h2><div class="crit">${r.scores.map((s) => `<div style="--c:${M.at[s.name] ? `var(--${M.at[s.name]})` : '#fff'}"><h3>${s.name}<span>${s.score}/5</span></h3>
    ${s.quotes ? `<p>${esc(s.missing)}</p>${s.quotes.map((k) => `<p class="q">${at(k.t)} “${esc(k.quote)}”</p>`).join('') || '<p class="small">No quote could be verified in the transcript.</p>'}<p class="small">Claude, middle of 3 runs${s.spread > 1 ? `. Runs differed by ${s.spread} points, so treat this one with care` : ''}. Checklist gave ${s.rule}/5.</p>`
    : `<ul>${s.checks.map((k) => `<li class="${k.ok ? 'ok' : 'no'}">${esc(k.label)}${k.t != null && k.ok !== (s.name === 'Delivery') ? ` ${at(k.t)}` : ''}</li>`).join('')}</ul>`}</div>`).join('')}
    <div class="second"><h3>Second opinion</h3><p>The checklist looks for facts and wording. Claude reads for meaning, writes harder questions and rewrites the talk, using your own API key.</p><button id="useAi">Score with Claude</button></div></div></section>
  <section id="timeline"><h2>What happened when</h2><div id="chart"></div>
    <ul class="moments hide">${r.moments.map((m) => `<li class="${m.kind}">${at(m.t)}<div><h3>${esc(m.title)}</h3><p>${esc(m.text)}</p>${m.kind === 'fix' ? `<button class="try" data-retake="${unitAt(m.t + 0.05)}">Say it again</button><p class="small" role="status"></p>` : ''}</div></li>`).join('')}</ul>
    <p class="nums"><span><b>${r.voice.wpm.toFixed(0)}</b> words a minute</span><span><b>${r.voice.range.toFixed(1)}</b> semitones of movement</span><span><b>${r.voice.pausesPerMin.toFixed(0)}</b> pauses a minute</span><span><b>${r.sentence.toFixed(0)}</b> words in a usual sentence</span></p></section>
  <section id="language" class="hide"><h2>Your words</h2><div class="three">
    <div><h3>The opening</h3><p>${esc(o.why)}</p><p class="q">${at(o.t)} “${esc(o.quote)}”</p><dl><dt>${esc(o.needName)} arrives after</dt><dd>${secs(o.need)}</dd><dt>${esc(o.offerName)} arrives after</dt><dd>${secs(o.offer)}</dd></dl></div>
    <div><h3>Words that weaken you</h3>${fill.length || hedge.length ? `<ul class="chips">${chips(fill)}${chips(hedge)}</ul><p>${hedge.length ? 'Swap “I think” and “hopefully” for the plain claim. ' : ''}${fill.length ? 'Replace each filler with a silent beat.' : ''}</p>` : '<p>No fillers or hedges were found.</p>'}<p class="small">The speech model often leaves out “um” and “uh”, so the real count may be higher.</p>${r.repeats.length ? `<p>You repeat ${r.repeats.map((x) => `<b>${esc(x.word)}</b> (${x.n})`).join(', ')}.</p>` : ''}</div>
    <div><h3>Numbers you said</h3>${r.numbers.length ? `<p>${dull.length ? `${r.numbers.length - dull.length} of ${r.numbers.length} landed. The rest passed at your usual level with no pause after.` : `All ${r.numbers.length} were stressed or followed by a pause.`}</p><ul class="chips">${[...dull, ...r.numbers.filter((n) => n.landed)].slice(0, 9).map((n) => `<li class="${n.landed ? 'ok' : 'no'}">${esc(n.text)} ${at(n.t)}</li>`).join('')}</ul>` : '<p>You gave no numbers. One figure makes a claim checkable, and people remember it.</p>'}</div></div></section>
  <section id="asked" class="hide"><h2>Questions you will get</h2><p>${ai ? 'Written by Claude from your transcript.' : 'Built from what you left out, most likely first.'} Cover the answer, say yours aloud, then compare.</p>
    <div class="asked">${qs.map((x) => `<details><summary>${esc(x.q)}</summary><p>${esc(x.a)}</p><p class="small">${esc(x.from)}</p></details>`).join('')}</div>
    ${r.mode === 'pitch' ? '<p class="small">Answer risk questions with growth. In a <a href="https://sciencespo.fr/women-business/sites/sciencespo.fr.women-business/files/EN_WE_ASK_MEN_TO_WIN_AND_WOMEN_NOT_TO_LOSE.pdf" target="_blank" rel="noopener">study of TechCrunch Disrupt pitches</a>, founders who answered “how will you avoid losses” questions with gains raised more money. That is a link, not proof of cause.</p>' : ''}</section>
  <section id="draft" class="hide"><h2>Your next draft</h2><p>${ai?.rewrite ? 'Rewritten by Claude. Check every fact before you use it.' : 'Your own lines in the usual order with fillers removed. Fill in the marked gaps, then record it again.'}</p>
    <div class="paper" id="paper">${ai?.rewrite ? ai.rewrite.split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('') : r.draft.map((d) => `<div style="--c:var(--${d.section})"><h3>${M.labels[d.section]}</h3><p>${d.lines.map((l) => (l.gap ? `<mark>[${esc(l.gap)}]</mark>` : esc(l.text))).join(' ')}</p></div>`).join('')}</div><p class="row"><button id="copy" class="main">Copy draft</button></p></section>
  ${rec.past?.length ? `<section id="compare" class="hide"><h2>Compared with an earlier talk</h2><label class="as">Compare with <select id="with">${rec.past.map((p) => `<option value="${esc(p.id)}"${p.id === other ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label><div id="diff"></div></section>` : ''}
  <section><h2>Where your time goes</h2><div class="share">${SECTIONS.filter((s) => r.share[s]).map((s) => `<span style="flex:${r.share[s]};background:var(--${s})" title="${label(s)} ${pct(r.share[s])}"><b>${label(s)}</b> ${pct(r.share[s])}</span>`).join('')}</div>
    <ul class="gaps hide">${r.gaps.map((g) => `<li>${esc(g.text)}</li>`).join('')}</ul>
    <p class="small hide">${r.guide.source === 'default' ? 'The guide is a starting point, not a research finding. It switches to your own best talks once people have rated eight.' : `The guide comes from ${r.guide.source}. These are patterns, not proven causes.`}</p></section>
  <section id="transcript"><h2>Transcript, set the way you said it</h2><p>Wider words were louder. Heavier words were higher. Fix a wrong section or word and everything updates.</p>
    <ol class="lines">${r.units.map((u, i) => `<li data-u="${i}" class="${u.section === 'skip' ? 'skip' : ''}"><select aria-label="Section for line ${i + 1}" style="background:var(--${u.section})">${[...M.order, 'other', 'skip'].map((s) => `<option value="${s}"${s === u.section ? ' selected' : ''}>${label(s)}</option>`).join('')}</select>
      <div><p>${u.words.map((w) => `<span data-t="${w.s}" style="${type(w)}">${esc(w.w)}</span>`).join(' ')}</p><p class="small">${[...u.tags, u.f.long && count(u.f.long, 'long pause')].filter(Boolean).join(', ') || 'close to your usual voice'}</p><p class="small" role="status"></p></div>
      <span class="do"><button class="edit" aria-label="Edit line ${i + 1}">Edit</button><button class="try" data-retake="${i}" aria-label="Say again, line ${i + 1}">Say again</button></span></li>`).join('')}</ol></section>
  <p class="row acts"><button id="rateBtn">Rate this talk</button><button id="export">Export JSON</button><button id="print">Print or save PDF</button>${rec.link ? `<a class="btn" href="${esc(rec.link)}" target="_blank" rel="noopener">Open the source</a>` : ''}${rec.id === 'demo' ? '' : '<button id="del">Delete</button>'}</p>
  ${rec.ratings?.length ? `<p class="small hide">People’s average: ${human(rec).toFixed(1)} from ${rec.ratings.length} rating${rec.ratings.length > 1 ? 's' : ''}.</p>` : ''}`;
  document.body.classList.toggle('blind', blind); $('rate').hidden = !blind; spans = [...document.querySelectorAll('.lines p span')]; lit = -1; chart(); diff();
}
function diff() {
  const p = rec.past?.find((x) => x.id === other), old = p && safe(p); if (!$('diff') || !old) return;
  $('diff').innerHTML = `<table><thead><tr><th></th><th>Then</th><th>Now</th></tr></thead><tbody>${compare(rep, old).map((x) => `<tr class="${x.up > 0.05 ? 'up' : x.up < -0.05 ? 'down' : ''}"><th>${x.name}</th><td>${x.a.toFixed(x.d ?? 0)}${x.unit}</td><td>${x.b.toFixed(x.d ?? 0)}${x.unit}</td></tr>`).join('')}</tbody></table>`;
}
function chart() {
  const w = $('chart').clientWidth, h = 292, L = 38, dur = end(), words = rep.flat, y = (st) => 118 - Math.max(-10, Math.min(10, st)) * 8.4;
  xOf = (s) => L + (s / dur) * (w - L - 4);
  const mark = (k) => (k.st == null ? '' : `M${xOf(k.s).toFixed(1)} ${y(k.st).toFixed(1)}H${Math.max(xOf(k.s) + 1.5, xOf(k.e)).toFixed(1)}`);
  const paths = rep.units.map((u) => `<path d="${u.words.map(mark).join('')}" stroke="var(--${u.section})" stroke-width="5"/>`).join('');
  const spots = blind ? '' : rep.moments.map((m) => `<rect class="${m.kind}" x="${xOf(m.t)}" width="${Math.max(3, xOf(m.e) - xOf(m.t))}" y="4" height="262"/>`).join('');
  const loud = `<path class="loud" d="${words.map((k) => { const v = Math.max(2, Math.min(44, 22 + k.db * 2.4)); return `M${xOf(k.s).toFixed(1)} 266v-${v.toFixed(1)}h${Math.max(1, xOf(k.e) - xOf(k.s) - 0.5).toFixed(1)}v${v.toFixed(1)}z`; }).join('')}"/>`;
  const gap = dur > 600 ? 120 : dur > 240 ? 60 : dur > 90 ? 30 : 10, ticks = Array.from({ length: Math.floor(dur / gap) + 1 }, (_, i) => `<text x="${xOf(i * gap)}" y="286">${fmt(i * gap)}</text>`).join('');
  $('chart').innerHTML = `<svg width="${w}" height="${h}" role="img" aria-label="Pitch of each word above, loudness below, over time">${spots}
    ${[8, 0, -8].map((s) => `<line x1="${L}" x2="${w}" y1="${y(s)}" y2="${y(s)}"${s ? ' stroke-dasharray="2 5"' : ''}/><text x="0" y="${y(s) + 4}">${s > 0 ? '+' : ''}${s}</text>`).join('')}
    ${paths}${loud}${ticks}<line id="head2d" y1="4" y2="266" x1="${xOf(t)}" x2="${xOf(t)}"/></svg>
    <p class="small">Marks show pitch in semitones from your usual voice. Bars show loudness. Shaded spans are the moments below. Click to jump.</p>`;
  $('chart').firstChild.onclick = (e) => seek(((e.offsetX - L) / (w - L - 4)) * dur);
}
let rw; addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(() => rep && $('chart') && chart(), 150); });

$('report').addEventListener('change', (e) => {
  const li = e.target.closest('[data-u]'); if (li && e.target.tagName === 'SELECT') { rec.units[li.dataset.u].section = e.target.value; edited(); }
  if (e.target.id === 'as') { rec.mode = e.target.value; for (const u of rec.units) if (u.section !== 'skip') delete u.section; edited(); $('as').focus(); }
  if (e.target.id === 'with') { other = e.target.value; diff(); }
});
function edited() { rec.llm = null; const y = scrollY; try { refresh(); save(); } catch (e) { say(e.message); } scrollTo(0, y); }
$('done').onclick = (e) => { if (e.target.id === 'again') { if (playing) pause(); state('start'); $('link').value = ''; $('link').focus(); } };
$('report').addEventListener('click', async (e) => {
  const id = e.target.id, li = e.target.closest('[data-u]');
  if (e.target.dataset.retake) retake(e.target);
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
  if (id === 'copy') { const text = $('paper').innerText; try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch { getSelection().selectAllChildren($('paper')); e.target.textContent = 'Selected, press copy'; } setTimeout(() => { if (e.target.isConnected) e.target.textContent = 'Copy draft'; }, 2500); }
  if (id === 'useAi') { $('aiMsg').textContent = ''; $('ai').showModal(); }
  if (id === 'print') print();
  if (id === 'export') download([rec], rec.name);
  if (id === 'rateBtn') { blind = true; draw(); $('rate').scrollIntoView({ block: 'center' }); $('rater').focus(); }
  if (id === 'del' && armed(e.target)) { await store.del(rec.id); open(demo()); state('start'); scrollTo(0, 0); }
});
$('report').addEventListener('input', (e) => { if (e.target.closest('#rate') && e.target.type === 'range') e.target.nextElementSibling.value = e.target.value; });
$('report').addEventListener('submit', (e) => {
  e.preventDefault();
  const rater = $('rater').value.trim(), scores = Object.fromEntries(MODES[rep.mode].criteria.map((c) => [c, +e.target.elements[c].value]));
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
const pack = ({ audio: _, guide: __, past: ___, ...p }) => ({ ...p, f0: [...p.f0].map((v) => +v.toFixed(1)), db: [...p.db].map((v) => +v.toFixed(1)) });
function download(list, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'pitch-analyzer', pitches: list.map((p) => ({ ...pack(p), report: (({ scores, overall, voice, share, tips }) => ({ scores, overall, voice, share, tips }))(analyze(p)) })) })], { type: 'application/json' }));
  a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, '-')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function library() {
  const list = (await store.all().catch(() => [])).sort((a, b) => b.at - a.at), rows = list.map((p) => ({ p, r: safe(p) }));
  $('libList').innerHTML = rows.length ? rows.map(({ p, r }) => `<p class="item"><button data-open="${esc(p.id)}">${esc(p.name)}</button><span>${MODES[p.mode || 'pitch'].name}, ${r ? r.overall.toFixed(1) : '–'}/5${p.ratings?.length ? `, people ${human(p).toFixed(1)}` : ''}</span><button data-del="${esc(p.id)}">Delete</button></p>`).join('') : '<p>Nothing saved yet. Analyse a recording and it will appear here, on this device only.</p>';
  const rated = rows.filter((x) => x.r && x.p.ratings?.length), { alpha, bootstrap, ndcg, spearman } = await import('./stats.js');
  const multi = rated.filter((x) => x.p.ratings.length > 1), al = alpha(multi.flatMap((x) => MODES[x.r.mode].criteria.map((c) => x.p.ratings.map((k) => k.scores[c]).filter(Number.isFinite))));
  const app = rated.map((x) => x.r.overall), ppl = rated.map((x) => human(x.p)), f = (v) => (Number.isFinite(v) ? v.toFixed(2) : 'not enough variation');
  const ci = rated.length >= 8 ? bootstrap(spearman, app, ppl) : null;
  $('study').innerHTML = `<h3>Does the score agree with people?</h3>${multi.length < 5 ? '' : `<p>Agreement between raters (Krippendorff’s alpha): <b>${f(al)}</b>. ${al >= 0.67 ? 'Good enough to use.' : 'Below 0.67, so fix the rating guide before collecting more.'}</p>`}${ci ? `<p>App against people (Spearman): <b>${f(spearman(app, ppl))}</b>${Number.isFinite(ci[0]) ? `, 95% interval ${f(ci[0])} to ${f(ci[1])}` : ''}. NDCG@10: <b>${f(ndcg(app, ppl))}</b>. From ${rated.length} talks.</p>` : `<p>${rated.length} of 8 rated talks needed for a first comparison. Aim for 100 before you trust it.</p>`}`;
}
$('openLib').onclick = async () => { await library(); $('lib').showModal(); };
$('libList').onclick = async (e) => {
  const { open: o, del } = e.target.dataset;
  if (o) { await open(await store.get(o)); $('lib').close(); state('done'); scrollTo(0, 0); }
  if (del && armed(e.target)) { await store.del(del); if (rec.id === del) { open(demo()); state('start'); } library(); }
};
$('exportAll').onclick = async () => download(await store.all(), 'my-talks');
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
      delete c.report; delete c.llm; delete c.past; c.mode = MODES[c.mode] ? c.mode : 'pitch'; for (const k of ['link', 'player']) if (c[k] && !/^https:\/\//.test(c[k])) delete c[k]; analyze(c); await store.put(c);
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
    const [{ createScene }] = await Promise.all([import('./scene.js'), document.fonts?.load('700 20px "Anybody Variable"').catch(() => {})]);
    view = createScene($('view'), {
      colors: COLORS, labels: () => MODES[rep.mode].labels, onPick: (w) => idle() && seek(w.s + 0.01), onScrub: (d) => idle() && seek(t + d),
      onHover: (w, e) => {
        const el = $('tip3d'); el.hidden = !w?.w; if (!w?.w) return;
        el.innerHTML = `<b>${esc(w.w)}</b> ${fmt(w.s)}, ${label(w.section).toLowerCase()}<br>${w.st == null ? 'no clear pitch' : `${w.st >= 0 ? '+' : ''}${w.st.toFixed(1)} semitones`}, ${w.db >= 0 ? '+' : ''}${w.db.toFixed(1)} dB`;
        const b = $('stage').getBoundingClientRect(); el.style.transform = `translate(${Math.min(e.clientX - b.left + 14, b.width - 210)}px,${e.clientY - b.top - 64}px)`;
      },
      inset: () => { const s = $('stage').getBoundingClientRect(), p = $('panel').getBoundingClientRect(), l = $('live').getBoundingClientRect(); return innerWidth > 1100 ? [p.right - s.left + 10, 74, l.width ? s.right - l.left + 10 : 40, 150] : [6, 6, 6, 6]; },
      onLayout: (x, y, r) => { const c = $('view'), st = $('core').style; st.transform = `translate(${c.offsetLeft + x}px,${c.offsetTop + y}px) translate(-50%,-50%)`; st.setProperty('--r', `${r}px`); $('caption').style.setProperty('--x', `${c.offsetLeft + x}px`); },
    });
    if (recorder || document.body.dataset.state === 'busy') return;
    view.set(rep); draw2d();
  } catch (e) { console.warn(e); document.body.classList.add('no3d'); }
};
'requestIdleCallback' in window ? requestIdleCallback(boot, { timeout: 600 }) : setTimeout(boot, 50);
// Opened from a phone's share sheet or a link such as /?link=https://…
const shared = new URLSearchParams(location.search), given = ['link', 'url', 'text'].map((k) => shared.get(k)).find((v) => v && readLink(v));
if (given) { $('link').value = readLink(given).page; history.replaceState(null, '', '/'); if (readLink(given).kind === 'embed') go(given); else say('Press Analyse to open this link.'); }
