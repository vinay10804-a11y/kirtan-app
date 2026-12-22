// Streams kirtan audio from R2 with HTTP Range support (needed for seeking,
// and by Safari for playback at all), and answers account requests at /api/*
// (worker/api.js) and shared kirtan links at /k/<id> (worker/share.js, with a
// preview for WhatsApp and the like). Everything else is a static asset.
// /stream/ holds the current, volume-levelled AAC files; /media/ and /audio/ older ones.
import { api } from './api.js';
import { tidyUp } from './guesses.js';
import { lectures } from './lectures.js';
import { checkRecentLectures } from './recent-lectures.js';
import { sharePage } from './share.js';

const AUDIO_PATH = /^\/(stream|media|audio)\//;
export default {
  // Every 6 hours (wrangler.jsonc "triggers"): new lectures from the library, without the Mac.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(checkRecentLectures(env).then(r => console.log('Recent lectures', JSON.stringify(r))));
    ctx.waitUntil(tidyUp(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    // The password-protected Lectures test section (worker/lectures.js).
    if (url.pathname === '/api/lectures' || url.pathname.startsWith('/api/lectures/') || url.pathname.startsWith('/lecture-audio/') || url.pathname.startsWith('/dm-audio/')) return lectures(request, env, url);
    if (url.pathname.startsWith('/api/')) return api(request, env, url);
    if (url.pathname.startsWith('/k/') && request.method === 'GET') return sharePage(request, env, url);
    if (AUDIO_PATH.test(url.pathname)) {
      return serveAudio(request, env, decodeURIComponent(url.pathname.slice(1)));
    }
    return env.ASSETS.fetch(request);
  },
};

async function serveAudio(request, env, key) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  // The app's "Download file": ?file=<name> saves the recording instead of playing it.
  const name = new URL(request.url).searchParams.get('file');
  if (name) headers.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name.replace(/[\\/]/g, '-'))}`);

  if (request.method === 'HEAD') {
    const head = await env.AUDIO.head(key);
    if (!head) return new Response('Not found', { status: 404 });
    head.writeHttpMetadata(headers);
    headers.set('ETag', head.httpEtag);
    headers.set('Content-Length', String(head.size));
    return new Response(null, { headers });
  }

  const hasRange = request.headers.has('range');
  // Asked for a part past the end of the file, R2 throws, which reached the player as a server error
  // (audit, 22 Dec 2026). The proper answer is 416 with the file's real size.
  const from = Number(/^bytes=(\d+)-/.exec(request.headers.get('range') || '')?.[1] ?? 0);
  const pastTheEnd = size => new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  let obj;
  try {
    obj = await env.AUDIO.get(key, hasRange ? { range: request.headers } : undefined);
  } catch (err) {
    const head = from > 0 && await env.AUDIO.head(key);
    if (head && from >= head.size) return pastTheEnd(head.size);
    throw err;
  }
  if (!obj) return new Response('Not found', { status: 404 });
  if (from > 0 && from >= obj.size) return pastTheEnd(obj.size);

  obj.writeHttpMetadata(headers);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'audio/mpeg');
  headers.set('ETag', obj.httpEtag);

  if (hasRange && obj.range) {
    const { offset, length } = resolveRange(obj.range, obj.size);
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    headers.set('Content-Length', String(length));
    return new Response(obj.body, { status: 206, headers });
  }

  headers.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers });
}

// R2 reports either {offset, length} or {suffix}; normalise to offset/length.
function resolveRange(range, size) {
  if ('suffix' in range && range.suffix !== undefined) {
    const length = Math.min(range.suffix, size);
    return { offset: size - length, length };
  }
  const offset = range.offset ?? 0;
  const length = range.length ?? size - offset;
  return { offset, length };
}
