'use strict';
// Minimal static server for trying the web app locally: npm run web  ->  http://127.0.0.1:5173
// (GitHub Pages serves the same files in production.)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

// options.licensing: true/false forces CONFIG.licensingEnabled in the served config.js
// (tests use false so they never contact the live Firebase project; leave unset to serve the file as it is).
function createServer(options = {}) {
  return http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      if (typeof options.licensing === 'boolean' && p === '/js/config.js') {
        data = Buffer.from(String(data).replace(/licensingEnabled:\s*(true|false)/, `licensingEnabled: ${options.licensing}`));
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(data);
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 5173;
  createServer().listen(port, '127.0.0.1', () => console.log(`Web app: http://127.0.0.1:${port}/`));
}
module.exports = { createServer };
