// Turns any pasted link into something that can be watched and heard.
// file: the server relay can fetch the media itself. embed: the site only offers its own player, so the app listens to the tab while it plays.
const EMBED = [
  ['YouTube', /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/, (m) => `https://www.youtube-nocookie.com/embed/${m[1]}?enablejsapi=1&playsinline=1&rel=0`],
  ['Vimeo', /vimeo\.com\/(?:video\/|channels\/[\w-]+\/|groups\/[\w-]+\/videos\/)?(\d+)(?:\/(\w+)|.*[?&]h=(\w+))?/, (m) => `https://player.vimeo.com/video/${m[1]}?api=1${m[2] || m[3] ? `&h=${m[2] || m[3]}` : ''}`],
  ['Loom', /loom\.com\/(?:share|embed)\/([\w-]+)/, (m) => `https://www.loom.com/embed/${m[1]}`],
  ['Dailymotion', /(?:dailymotion\.com\/video\/|dai\.ly\/)(\w+)/, (m) => `https://geo.dailymotion.com/player.html?video=${m[1]}`],
  ['TikTok', /tiktok\.com\/.*\/video\/(\d+)/, (m) => `https://www.tiktok.com/player/v1/${m[1]}`, 1],
  ['Instagram', /instagram\.com\/(?:[\w.]+\/)?(p|reels?|tv)\/([\w-]+)/, (m) => `https://www.instagram.com/${m[1].replace('reels', 'reel')}/${m[2]}/embed`, 1],
  ['Facebook', /(?:facebook\.com\/.*(?:videos?|watch|reel|share)|fb\.watch\/)/, (m, u) => `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u)}&show_text=false`],
  ['X', /(?:twitter|x)\.com\/\w+\/status\/(\d+)/, (m) => `https://platform.twitter.com/embed/Tweet.html?id=${m[1]}`, 1],
  ['LinkedIn', /linkedin\.com\/.*(?:activity|ugcPost)[:-](\d+)/, (m) => `https://www.linkedin.com/embed/feed/update/urn:li:activity:${m[1]}`],
  ['Wistia', /wistia\.(?:com|net)\/(?:medias|embed\/iframe)\/(\w+)/, (m) => `https://fast.wistia.net/embed/iframe/${m[1]}`],
];
// Share pages whose real file has a known address.
const DIRECT = [
  ['Google Drive', /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?.*id=)([\w-]+)/, (m) => `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t`, (m) => `https://drive.google.com/file/d/${m[1]}/preview`],
  ['Dropbox', /dropbox\.com\/(?:s|scl)\//, (m, u) => { const x = new URL(u); x.searchParams.delete('dl'); x.searchParams.set('raw', '1'); return x.href; }],
  ['GitHub', /github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)/, (m) => `https://raw.githubusercontent.com/${m[1]}/${m[2]}`],
];

export function readLink(text) {
  const raw = (text.match(/https?:\/\/\S+/)?.[0] ?? text.trim()).replace(/[)\].,]+$/, '');
  let u; try { u = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
  const href = u.href;
  for (const [site, re, to, player] of DIRECT) { const m = href.match(re); if (m) return { kind: 'file', site, src: to(m, href), page: href, player: player?.(m) }; }
  for (const [site, re, to, tall] of EMBED) { const m = href.match(re); if (m) return { kind: 'embed', site, player: to(m, href), page: href, tall: !!tall || /\/shorts\//.test(href) }; }
  return { kind: 'file', site: u.hostname.replace(/^www\./, ''), src: href, page: href };
}

export const relay = (src) => `/api/media?url=${encodeURIComponent(src)}`;

export async function download(src, onProgress, signal) {
  const r = await fetch(relay(src), { signal });
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => null))?.error || 'The link could not be opened.'), { status: r.status });
  const total = +r.headers.get('x-media-length') || 0, parts = []; let got = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(got, total); }
  if (total && got < total) throw new Error('The download stopped early. Try again, or upload the file.');
  return { blob: new Blob(parts, { type: r.headers.get('content-type') }), name: decodeURIComponent(r.headers.get('x-media-name') || '') };
}

// Tab sound can be captured only by desktop Chrome, Edge and other Chromium browsers.
export const canListen = () => !!navigator.mediaDevices?.getDisplayMedia && !!navigator.userAgentData && !navigator.userAgentData.mobile;

export async function shareTab(thisTab) {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'browser', frameRate: 24, height: { max: 720 } }, audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    preferCurrentTab: thisTab, selfBrowserSurface: thisTab ? 'include' : 'exclude', systemAudio: 'include', surfaceSwitching: 'exclude',
  });
  if (!stream.getAudioTracks().length) { stream.getTracks().forEach((t) => t.stop()); throw new Error('That share had no sound. Press Listen again, choose the tab, and keep “Also share tab audio” switched on.'); }
  return stream;
}

// YouTube and Vimeo accept play, seek and mute messages. Other players are started by hand.
export function remote(frame, onState) {
  const yt = /youtube/.test(frame.src), vm = /vimeo/.test(frame.src), origin = new URL(frame.src).origin;
  const send = (o) => frame.contentWindow?.postMessage(JSON.stringify(o), origin);
  const cmd = (func, ...args) => (yt ? send({ event: 'command', func, args }) : vm && send({ method: { playVideo: 'play', pauseVideo: 'pause', seekTo: 'setCurrentTime', mute: 'setVolume', unMute: 'setVolume' }[func], value: { mute: 0, unMute: 1 }[func] ?? args[0] }));
  const hear = (e) => {
    if (e.source !== frame.contentWindow || e.origin !== origin) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (yt && d.info) { if (d.info.playerState === 0) onState('ended'); if (d.info.playerState === 1) onState('playing'); if (d.info.currentTime != null) onState('time', d.info.currentTime); }
    if (vm) { if (d.event === 'ready') for (const value of ['play', 'finish', 'timeupdate']) send({ method: 'addEventListener', value }); if (d.event === 'finish') onState('ended'); if (d.event === 'play') onState('playing'); if (d.event === 'timeupdate') onState('time', d.data?.seconds); }
  };
  addEventListener('message', hear);
  const hello = () => yt && send({ event: 'listening', id: 1 }); frame.addEventListener('load', hello);
  return { auto: yt || vm, play: () => cmd('playVideo'), pause: () => cmd('pauseVideo'), seek: (s) => cmd('seekTo', s, true), mute: (m) => cmd(m ? 'mute' : 'unMute'), close: () => removeEventListener('message', hear) };
}
