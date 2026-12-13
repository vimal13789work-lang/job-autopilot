'use strict';
// Prepares the static web app in web/: copies vendored browser libraries.
// Shared logic (skills, CV parsing, matching) lives once in web/js/core and is used by the desktop tool too.
// Run: npm run build:web
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const web = path.join(root, 'web');
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

copy(require.resolve('pdfjs-dist/build/pdf.min.mjs'), path.join(web, 'vendor/pdfjs/pdf.min.mjs'));
copy(require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'), path.join(web, 'vendor/pdfjs/pdf.worker.min.mjs'));
copy(path.join(path.dirname(require.resolve('mammoth/package.json')), 'mammoth.browser.min.js'), path.join(web, 'vendor/mammoth.browser.min.js'));

if (process.argv.includes('--check')) {
  // Vendored libraries must match the installed versions
  const same = (a, b) => fs.readFileSync(a).equals(fs.readFileSync(b));
  if (!same(require.resolve('pdfjs-dist/build/pdf.min.mjs'), path.join(web, 'vendor/pdfjs/pdf.min.mjs'))) { console.error('vendored pdf.js is stale: run npm run build:web'); process.exit(1); }
}
console.log('web app prepared');
