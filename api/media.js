// Streams one public audio or video file through this site, because browsers may not read media from other sites.
// It stores nothing, refuses anything that is not media, and never connects to private addresses.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

export const config = { maxDuration: 300 };
const LIMIT = 300e6, EXT = /\.(mp4|m4v|mov|webm|ogv|mkv|mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i;
const NO = 'This page does not offer its video as a file.';

const blocked = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) blocked.addSubnet(a, n, 'ipv4');
const open6 = new net.BlockList(); open6.addSubnet('2000::', 3, 'ipv6');
for (const [a, n] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) blocked.addSubnet(a, n, 'ipv6');
export const isPublic = (ip) => (net.isIPv4(ip) ? !blocked.check(ip, 'ipv4') : net.isIPv6(ip) ? open6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6') : false);

// The address is checked at the moment of connecting, so a name cannot change its answer after the check.
const lookup = (host, opt, cb) => dns.lookup(host, { ...opt, all: true }, (e, list) => {
  if (e) return cb(e);
  if (!list.length || !list.every((x) => isPublic(x.address))) return cb(Object.assign(new Error('private address'), { code: 'EPRIVATE' }));
  opt.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
});

export function checkUrl(s, base) {
  let u; try { u = new URL(s, base); } catch { return null; }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || (u.port && !['80', '443'].includes(u.port))) return null;
  return net.isIP(host) && !isPublic(host) ? null : u;
}

const get = (u, signal) => new Promise((ok, no) => {
  const q = (u.protocol === 'http:' ? http : https).get(u, { lookup, signal, timeout: 15000, headers: { 'user-agent': 'Mozilla/5.0 (compatible; MediaRelay/1.0)', accept: 'video/*,audio/*,text/html;q=0.8,*/*;q=0.5', 'accept-encoding': 'identity' } }, ok);
  q.on('timeout', () => q.destroy(new Error('timeout'))); q.on('error', no);
});
async function follow(u, signal) {
  for (let hop = 0; hop < 6; hop++) {
    const r = await get(u, signal);
    if (r.statusCode < 300 || r.statusCode > 399 || !r.headers.location) return { r, u };
    r.destroy(); u = checkUrl(r.headers.location, u); if (!u) throw Object.assign(new Error('private address'), { code: 'EPRIVATE' });
  }
  throw new Error('too many redirects');
}

const plain = (s) => s.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&quot;/g, '"').replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
// Pages often name their own video file for link previews. Use that and nothing hidden.
export function findMedia(html, base) {
  const tags = html.match(/<(?:meta|video|source|audio)\b[^>]*>/gi) || [], attr = (t, n) => t.match(new RegExp(`\\b${n}\\s*=\\s*["']([^"']+)`, 'i'))?.[1];
  const all = [
    ...tags.filter((t) => /^<meta/i.test(t) && /^(og:video(:url|:secure_url)?|og:audio(:secure_url)?|twitter:player:stream)$/i.test(attr(t, 'property') || attr(t, 'name') || '')).map((t) => attr(t, 'content')),
    ...tags.filter((t) => !/^<meta/i.test(t)).map((t) => attr(t, 'src')), ...[...html.matchAll(/"contentUrl"\s*:\s*"([^"]+)"/g)].map((m) => m[1]),
  ].filter(Boolean).map((s) => checkUrl(plain(s), base)).filter(Boolean);
  const title = plain(tags.map((t) => /property\s*=\s*["']og:title/i.test(t) && attr(t, 'content')).find(Boolean) || html.match(/<title[^>]*>([^<]+)/i)?.[1] || '').trim();
  return { url: all.find((u) => EXT.test(u.pathname))?.href, title };
}

const text = async (r, max = 2e6) => { let s = ''; for await (const c of r.setEncoding('utf8')) { s += c; if (s.length > max) break; } return s; };

export default async function handler(req, res) {
  const fail = (code, error) => { if (res.headersSent) return res.destroy(); res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ error })); };
  if (req.method !== 'GET') return fail(405, 'Use GET.');
  if (!['same-origin', undefined].includes(req.headers['sec-fetch-site'])) return fail(403, 'This relay only serves its own app.');
  const u0 = checkUrl(new URL(req.url, 'http://x').searchParams.get('url') || ''); if (!u0) return fail(400, 'That link cannot be opened.');
  const stop = new AbortController(); res.on('close', () => stop.abort());
  try {
    let { r, u } = await follow(u0, stop.signal), title = '';
    if (/text\/html/i.test(r.headers['content-type'] || '') && r.statusCode < 400) {
      const m = findMedia(await text(r), u); r.destroy(); title = m.title;
      if (!m.url) return fail(422, NO);
      ({ r, u } = await follow(new URL(m.url), stop.signal));
    }
    if (r.statusCode >= 400) { r.destroy(); return fail(r.statusCode === 404 ? 404 : 422, r.statusCode === 404 ? 'Nothing was found at that link.' : 'The site refused to share this file. It may be private.'); }
    const type = (r.headers['content-type'] || '').split(';')[0].toLowerCase(), named = r.headers['content-disposition']?.match(/filename="?([^";]+)/i)?.[1] || decodeURIComponent(u.pathname.split('/').pop()), size = +r.headers['content-length'] || 0;
    if (!/^(video|audio)\//.test(type) && !(/octet-stream|^$/.test(type) && EXT.test(named)) || /mpegurl/.test(type)) { r.destroy(); return fail(422, NO); }
    if (size > LIMIT) { r.destroy(); return fail(413, 'That file is over 300 MB. Trim it to the talk itself, or upload a smaller copy.'); }
    res.writeHead(200, { 'content-type': type.startsWith('application') || !type ? 'video/mp4' : type, 'content-disposition': 'attachment', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'x-media-length': size, 'x-media-name': encodeURIComponent((title || named.replace(/\.\w+$/, '')).slice(0, 90)) });
    let got = 0;
    for await (const c of r) { got += c.length; if (got > LIMIT) return res.destroy(); if (!res.write(c)) await new Promise((ok) => { res.once('drain', ok); res.once('close', ok); }); if (stop.signal.aborted) return; }
    res.end();
  } catch (e) {
    fail(e.code === 'EPRIVATE' ? 400 : 502, e.code === 'EPRIVATE' ? 'That link cannot be opened.' : 'The site did not answer. Check the link and try again.');
  }
}
