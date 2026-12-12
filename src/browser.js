'use strict';
// Ek hi browser (user ki apni login session ke saath), ek waqt me ek hi kaam (mutex).
// Password kabhi code me nahi aata: user khud browser window me login karta hai, session isi computer par rehti hai.
const fs = require('node:fs');
const { PATHS } = require('./config');

let ctxPromise = null;
let chain = Promise.resolve();

function loadPlaywright() {
  try { return require('playwright'); } catch {
    throw new Error('Playwright install nahi hai. Chalayein: npm install && npx playwright install chromium');
  }
}

async function getContext({ headless = false } = {}) {
  if (ctxPromise) {
    const ctx = await ctxPromise.catch(() => null);
    if (ctx && ctx.pages && !ctx._closed) return ctx;
  }
  const { chromium } = loadPlaywright();
  fs.mkdirSync(PATHS.browserProfile, { recursive: true, mode: 0o700 });
  const opts = { headless, viewport: { width: 1280, height: 860 }, locale: 'en-US', args: ['--disable-blink-features=AutomationControlled'] };
  ctxPromise = (async () => {
    let ctx;
    // Pehle user ka asli Chrome try karo, na mile to Playwright ka Chromium
    try { ctx = await chromium.launchPersistentContext(PATHS.browserProfile, { ...opts, channel: 'chrome' }); }
    catch { ctx = await chromium.launchPersistentContext(PATHS.browserProfile, opts); }
    ctx.on('close', () => { ctx._closed = true; ctxPromise = null; });
    return ctx;
  })();
  return ctxPromise;
}

// Browser ke saare kaam line me, ek ke baad ek
function withBrowser(fn, opts) {
  const run = chain.then(async () => {
    const ctx = await getContext(opts);
    const page = await ctx.newPage();
    try { return await fn(page, ctx); } finally { await page.close().catch(() => {}); }
  });
  chain = run.catch(() => {});
  return run;
}

async function openForLogin(url, opts) {
  const ctx = await getContext({ ...opts, headless: false });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return true; // window khuli rehti hai; user login karke band kar sakta hai
}

async function closeBrowser() {
  const ctx = ctxPromise && (await ctxPromise.catch(() => null));
  ctxPromise = null;
  if (ctx) await ctx.close().catch(() => {});
}

module.exports = { withBrowser, openForLogin, closeBrowser };
