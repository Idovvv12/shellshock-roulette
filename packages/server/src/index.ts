import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { attachGameServer } from './server';

const PORT = Number(process.env.PORT ?? 8080);
const ORIGIN = process.env.CLIENT_ORIGIN ?? '*';

// Built client (single-service deploys). Absent in dev, where Vite serves it.
const CLIENT_DIST = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../client/dist');
const HAS_CLIENT = existsSync(join(CLIENT_DIST, 'index.html'));

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const httpServer = createServer((req, res) => {
  void (async () => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
      return;
    }

    if (HAS_CLIENT && (req.method === 'GET' || req.method === 'HEAD')) {
      const pathname = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
      let filePath = resolve(CLIENT_DIST, '.' + join('/', pathname));
      if (!filePath.startsWith(CLIENT_DIST + sep) && filePath !== CLIENT_DIST) {
        res.writeHead(403);
        res.end();
        return;
      }
      let body: Buffer;
      try {
        if (filePath === CLIENT_DIST || pathname.endsWith('/')) throw new Error('dir');
        body = await readFile(filePath);
      } catch {
        // SPA fallback: unknown routes load the app shell.
        filePath = join(CLIENT_DIST, 'index.html');
        try {
          body = await readFile(filePath);
        } catch {
          res.writeHead(404);
          res.end();
          return;
        }
      }
      const ext = extname(filePath).toLowerCase();
      // Hashed bundles under /assets/ are immutable; everything else revalidates
      // so PWA updates (index.html, sw.js, manifest) roll out immediately.
      const cache = pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache';
      res.writeHead(200, {
        'content-type': MIME[ext] ?? 'application/octet-stream',
        'cache-control': cache,
      });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }

    res.writeHead(404);
    res.end();
  })();
});

const io = new Server(httpServer, {
  cors: { origin: ORIGIN === '*' ? true : ORIGIN.split(','), methods: ['GET', 'POST'] },
});

attachGameServer(io);

httpServer.listen(PORT, () => {
  console.log(`shellshock server listening on :${PORT}${HAS_CLIENT ? ' (serving client)' : ''}`);
});
