#!/usr/bin/env node
/** Minimal static server for the built UPSI Open World app.
 *  Local only by default (127.0.0.1). --lan exposes it on the private network on request.
 *
 *    node scripts/serve.mjs --dist --port 4173 [--open] [--lan]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const useDist = has('--dist');
const port = Number(argVal('--port', useDist ? '4173' : '5173'));
const lan = has('--lan');
const open = has('--open');
const baseDir = useDist ? path.join(ROOT, 'dist') : ROOT;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.f32': 'application/octet-stream',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};

if (!fs.existsSync(baseDir)) {
  console.error(`Folder not found: ${baseDir}. Run "npm run build" first.`);
  process.exit(1);
}

const server = http.createServer((req, res) => {
  try {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let rel = urlPath.replace(/^\/+/, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const full = path.resolve(baseDir, rel);
    if (!full.startsWith(baseDir)) { res.writeHead(403).end('Forbidden'); return; }
    fs.stat(full, (err, st) => {
      if (err || !st.isFile()) {
        // SPA fallback to index.html for extension-less routes
        if (!path.extname(rel)) {
          const idx = path.join(baseDir, 'index.html');
          fs.readFile(idx, (e2, buf) => {
            if (e2) { res.writeHead(404).end('Not found'); return; }
            res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
            res.end(buf);
          });
          return;
        }
        res.writeHead(404).end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      const cache = useDist && /\.[0-9a-f]{8,}\./.test(path.basename(full)) ? 'public, max-age=31536000, immutable' : 'no-cache';
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': cache,
        'Accept-Ranges': 'bytes',
        'Service-Worker-Allowed': '/',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(full).pipe(res);
    });
  } catch (err) {
    res.writeHead(500).end('Server error');
  }
});

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  const local = `http://localhost:${port}/`;
  console.log('UPSI Open World server');
  console.log('  local :', local);
  if (lan) {
    console.log('  LAN   : (private network only — do not forward this port to the internet)');
    for (const a of lanAddresses()) console.log(`          http://${a}:${port}/`);
  }
  if (open) {
    const cmd = process.platform === 'win32' ? `start "" "${local}"` : process.platform === 'darwin' ? `open "${local}"` : `xdg-open "${local}"`;
    exec(cmd, () => undefined);
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log('\nShutting down UPSI Open World server…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 800);
  });
}
