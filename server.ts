import express from 'express';
import { createReadStream, existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('.', import.meta.url));
const storyRoot = resolve(rootDir, 'story-island');
const distDir = resolve(storyRoot, 'dist');
const localCloneDist = '/tmp/story-island/dist';
const upstreamOrigin = 'https://xsd.anti.beer';

const mimeTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.bin': 'application/octet-stream',
};

function parseRange(value: string, size: number) {
  const parts = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!parts || (!parts[1] && !parts[2]) || size === 0) return null;
  const start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]));
  const end = parts[1] && parts[2] ? Math.min(size - 1, Number(parts[2])) : size - 1;
  return start < size && start <= end ? { start, end } : null;
}

async function loadCatalog() {
  const dataModule = await import(new URL('./story-island/dist/data.js', import.meta.url).href);
  const snapshotRaw = await readFile(resolve(storyRoot, 'content/catalog.json'), 'utf8');
  const snapshot = JSON.parse(snapshotRaw);
  const catalogStories = new Map<string, unknown>(
    (dataModule.stories as Array<{ id: string }>).map((story) => [story.id, story])
  );
  for (const story of snapshot.stories as Array<{ id: string }>) {
    catalogStories.set(story.id, story);
  }
  return { ...snapshot, stories: [...catalogStories.values()] };
}

async function startServer() {
  const catalog = await loadCatalog();
  const app = express();
  const port = Number(process.env.PORT ?? 3000);

  app.disable('x-powered-by');

  // Local guest API routes (compatible with story-island start-local.mjs)
  app.get('/api/catalog', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(catalog);
  });

  app.get('/api/session', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ authenticated: false, localGuest: true });
  });

  app.all('/api/*splat', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({ error: '本机访客模式暂未连接正式账号服务。' });
  });

  // Serve repaired story-island static assets with Range, ETag, Cache-Control, and security headers
  app.use(async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).setHeader('Allow', 'GET, HEAD').end();
      return;
    }

    let pathname: string;
    try {
      pathname = decodeURIComponent(req.path);
    } catch {
      res.status(400).end();
      return;
    }

    const rel = pathname === '/' ? '/index.html' : pathname;
    const primaryFile = resolve(distDir, '.' + rel);
    const fallbackFile = resolve(localCloneDist, '.' + rel);

    let targetFile: string | null = null;
    if (primaryFile.startsWith(distDir + sep) && existsSync(primaryFile)) {
      targetFile = primaryFile;
    } else if (fallbackFile.startsWith(localCloneDist + sep) && existsSync(fallbackFile)) {
      targetFile = fallbackFile;
    }

    if (targetFile) {
      try {
        const info = await stat(targetFile);
        if (!info.isFile()) {
          res.status(404).end();
          return;
        }
        const etag = `"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`;
        const fingerprinted =
          /^\/audio\/(?:continuous\/[a-z0-9-]+-[a-f0-9]{12}\.mp3|(?:qwen|stories)\/[a-f0-9]{64}\.(?:wav|mp3))$/.test(
            pathname
          );
        const staticMedia = /^\/(?:covers|banners|icons)\//.test(pathname);
        res.setHeader('Content-Type', mimeTypes[extname(targetFile)] || 'application/octet-stream');
        res.setHeader(
          'Cache-Control',
          fingerprinted
            ? 'public, max-age=31536000, immutable'
            : staticMedia
            ? 'public, max-age=86400, stale-while-revalidate=604800'
            : 'no-cache'
        );
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('ETag', etag);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');

        const ifNoneMatch = req.headers['if-none-match'];
        if (
          typeof ifNoneMatch === 'string' &&
          ifNoneMatch.split(/\s*,\s*/).some((tag) => tag === '*' || tag.replace(/^W\//, '') === etag)
        ) {
          res.status(304).end();
          return;
        }

        const rangeHeader = req.headers.range;
        if (
          typeof rangeHeader === 'string' &&
          (!req.headers['if-range'] || req.headers['if-range'] === etag)
        ) {
          const part = parseRange(rangeHeader, info.size);
          if (!part) {
            res.setHeader('Content-Range', `bytes */${info.size}`);
            res.status(416).end();
            return;
          }
          res.setHeader('Content-Range', `bytes ${part.start}-${part.end}/${info.size}`);
          res.setHeader('Content-Length', String(part.end - part.start + 1));
          res.status(206);
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          createReadStream(targetFile, part).pipe(res);
          return;
        }

        res.setHeader('Content-Length', String(info.size));
        res.status(200);
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        createReadStream(targetFile).pipe(res);
        return;
      } catch {
        res.status(500).end();
        return;
      }
    }

    // Transparently proxy large immutable audio/model/vosk assets from upstream if not present locally
    if (
      pathname.startsWith('/audio/') ||
      pathname.startsWith('/models/') ||
      pathname === '/vendor/vosk.js'
    ) {
      try {
        const upstreamUrl = new URL(pathname, upstreamOrigin).toString();
        const headers: Record<string, string> = {};
        if (typeof req.headers.range === 'string') headers.range = req.headers.range;
        const upstreamRes = await fetch(upstreamUrl, { method: req.method, headers });
        res.status(upstreamRes.status);
        upstreamRes.headers.forEach((value, key) => {
          if (!['content-encoding', 'transfer-encoding', 'connection'].includes(key.toLowerCase())) {
            res.setHeader(key, value);
          }
        });
        if (req.method === 'HEAD' || !upstreamRes.body) {
          res.end();
          return;
        }
        const buf = Buffer.from(await upstreamRes.arrayBuffer());
        res.end(buf);
        return;
      } catch {
        res.status(502).end();
        return;
      }
    }

    next();
  });

  app.use((_req, res) => {
    res.status(404).end();
  });

  app.listen(port, '0.0.0.0', () => {
    console.log(`小声岛（已修复版）运行于 http://0.0.0.0:${port}/`);
  });
}

void startServer();
