import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stories } from './dist/data.js';

const dist = fileURLToPath(new URL('./dist', import.meta.url));
const snapshot = JSON.parse(await readFile(new URL('./content/catalog.json', import.meta.url)));
const catalogStories = new Map(stories.map(story => [story.id, story]));
for (const story of snapshot.stories) catalogStories.set(story.id, story);
const catalog = { ...snapshot, stories: [...catalogStories.values()] };
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.bin': 'application/octet-stream',
};

function json(response, status, body, headOnly = false) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'Content-Type': mimeTypes['.json'], 'Content-Length': Buffer.byteLength(payload), 'Cache-Control': 'no-store',
  });
  response.end(headOnly ? undefined : payload);
}

function rangeFor(value, size) {
  const parts = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!parts || (!parts[1] && !parts[2]) || size === 0) return null;
  const start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]));
  const end = parts[1] && parts[2] ? Math.min(size - 1, Number(parts[2])) : size - 1;
  return start < size && start <= end ? { start, end } : null;
}

const server = createServer(async (request, response) => {
  const headOnly = request.method === 'HEAD';
  const readable = headOnly || request.method === 'GET';
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    if (path.startsWith('/api/')) {
      if (readable && path === '/api/catalog') return json(response, 200, catalog, headOnly);
      if (readable && path === '/api/session') return json(response, 200, { authenticated: false, localGuest: true }, headOnly);
      return json(response, 403, { error: '本机访客模式暂未连接正式账号服务。' }, headOnly);
    }
    if (!readable) return response.writeHead(405, { Allow: 'GET, HEAD' }).end();

    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(dist + sep)) return response.writeHead(404).end();
    const info = await stat(file);
    if (!info.isFile()) return response.writeHead(404).end();

    const etag = `"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`;
    const fingerprinted = /^\/audio\/(?:continuous\/[a-z0-9-]+-[a-f0-9]{12}\.mp3|(?:qwen|stories)\/[a-f0-9]{64}\.(?:wav|mp3))$/.test(path);
    const staticMedia = /^\/(?:covers|banners|icons)\//.test(path);
    const headers = {
      'Content-Type': mimeTypes[extname(file)] || 'application/octet-stream',
      'Cache-Control': fingerprinted ? 'public, max-age=31536000, immutable' : staticMedia ? 'public, max-age=86400, stale-while-revalidate=604800' : 'no-cache',
      'Accept-Ranges': 'bytes', ETag: etag,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    };
    const matches = request.headers['if-none-match']?.split(/\s*,\s*/).some(tag => tag === '*' || tag.replace(/^W\//, '') === etag);
    if (matches) return response.writeHead(304, headers).end();

    const range = request.headers.range;
    if (range && (!request.headers['if-range'] || request.headers['if-range'] === etag)) {
      const part = rangeFor(range, info.size);
      if (!part) return response.writeHead(416, { ...headers, 'Content-Range': `bytes */${info.size}` }).end();
      headers['Content-Range'] = `bytes ${part.start}-${part.end}/${info.size}`;
      headers['Content-Length'] = part.end - part.start + 1;
      response.writeHead(206, headers);
      if (headOnly) return response.end();
      return sendFile(file, response, part);
    }
    response.writeHead(200, { ...headers, 'Content-Length': info.size });
    if (headOnly) return response.end();
    return sendFile(file, response);
  } catch (error) {
    if (response.headersSent) return response.destroy(error);
    const status = error instanceof URIError ? 400 : ['ENOENT', 'ENOTDIR'].includes(error.code) ? 404 : 500;
    return response.writeHead(status).end();
  }
});

function sendFile(file, response, part) {
  const input = createReadStream(file, part);
  response.on('close', () => input.destroy());
  input.on('error', error => response.destroy(error));
  input.pipe(response);
}

const port = Number(process.env.PORT ?? 4197);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT 必须是有效的端口号。');
server.listen(port, '127.0.0.1', () => {
  console.log(`小声岛已启动：http://127.0.0.1:${server.address().port}/`);
});
