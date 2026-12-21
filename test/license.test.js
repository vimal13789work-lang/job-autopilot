'use strict';
// Subscription tests: licence logic, the owner's admin script, and the in-app plan flow with Firestore mocked.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createServer } = require('../scripts/serve-web');
const admin = require('../scripts/license');

const ROOT = path.join(__dirname, '..');
const imp = (p) => import(path.join(ROOT, 'web/js', p));
const DAY = 86400000;

test('app and admin script hash emails identically', async () => {
  const { emailHash } = await imp('core/license.js');
  assert.strictEqual(await emailHash('  Vimal@Example.com '), admin.emailHash('vimal@example.com'));
  assert.match(admin.emailHash('a@b.co'), /^[a-f0-9]{64}$/);
});

test('licence status: free, trial, active, expired', async () => {
  const { licenseStatus } = await imp('core/license.js');
  const cfg = { licensingEnabled: true, trialDays: 7 };
  const now = Date.parse('2026-12-13T00:00:00Z');
  assert.strictEqual(licenseStatus({}, { ...cfg, licensingEnabled: false }, now).mode, 'free');
  assert.deepStrictEqual(licenseStatus({ trialStartedAt: new Date(now - 2 * DAY).toISOString() }, cfg, now).daysLeft, 5);
  const exp = licenseStatus({ trialStartedAt: new Date(now - 8 * DAY).toISOString() }, cfg, now);
  assert.strictEqual(exp.mode, 'expired'); assert.strictEqual(exp.canSearch, false);
  const act = licenseStatus({ trialStartedAt: new Date(now - 30 * DAY).toISOString(), license: { expiresAt: new Date(now + 10 * DAY).toISOString() } }, cfg, now);
  assert.strictEqual(act.mode, 'active'); assert.strictEqual(act.daysLeft, 10);
  const lapsed = licenseStatus({ trialStartedAt: new Date(now - 30 * DAY).toISOString(), license: { expiresAt: new Date(now - DAY).toISOString() } }, cfg, now);
  assert.strictEqual(lapsed.mode, 'expired');
});

test('UPI link, Firestore URL validation and document parsing', async () => {
  const { upiLink, licenseUrl, parseLicenseDoc } = await imp('core/license.js');
  const u = new URL(upiLink({ upiId: 'shop@okaxis', payeeName: 'Job Autopilot', amount: 99, note: 'plan - a@b.co' }));
  assert.strictEqual(u.protocol, 'upi:');
  assert.strictEqual(u.searchParams.get('pa'), 'shop@okaxis');
  assert.strictEqual(u.searchParams.get('am'), '99');
  assert.strictEqual(u.searchParams.get('cu'), 'INR');
  assert.throws(() => licenseUrl('bad/../project', 'k', 'a'.repeat(64)));
  assert.throws(() => licenseUrl('my-project', 'k', '../../x'));
  assert.match(licenseUrl('my-project', 'k', 'a'.repeat(64)), /\/licenses\/a{64}\?key=k$/);
  assert.deepStrictEqual(parseLicenseDoc({ fields: { plan: { stringValue: 'monthly' }, expiresAt: { timestampValue: '2027-01-12T00:00:00Z' } } }), { plan: 'monthly', expiresAt: '2027-01-12T00:00:00.000Z' });
  assert.strictEqual(parseLicenseDoc({ fields: { expiresAt: { stringValue: 'not a date' } } }), null);
});

test('admin script: signed token, grant extends an active plan, check and revoke', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = { client_email: 'admin@demo.iam.gserviceaccount.com', project_id: 'demo-proj', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  const jwt = admin.makeJwt(sa, 1000);
  const [h, c, s] = jwt.split('.');
  assert.ok(crypto.createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url')));
  assert.strictEqual(JSON.parse(Buffer.from(c, 'base64url')).scope, 'https://www.googleapis.com/auth/datastore');

  const store = new Map();
  const calls = [];
  const history = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', auth: opts.headers?.Authorization });
    const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (url === 'https://oauth2.googleapis.com/token') return json(200, { access_token: 'tok' });
    if (url.endsWith('/documents/grants') && opts.method === 'POST') { history.push(JSON.parse(opts.body).fields); return json(200, {}); }
    const id = url.split('/licenses/')[1];
    if (opts.method === 'PATCH') { store.set(id, JSON.parse(opts.body)); return json(200, {}); }
    if (opts.method === 'DELETE') { store.delete(id); return json(200, {}); }
    return store.has(id) ? json(200, store.get(id)) : json(404, {});
  };
  const out = [];
  const log = (m) => out.push(m);
  assert.strictEqual(await admin.run(['grant', 'Buyer@Example.com', '30'], { fetchImpl, log, sa }), 0);
  const id = admin.emailHash('buyer@example.com');
  const first = Date.parse(store.get(id).fields.expiresAt.timestampValue);
  assert.ok(Math.abs(first - (Date.now() + 30 * DAY)) < 60000);
  assert.ok(!JSON.stringify([...store.values()]).includes('buyer'), 'no email in the public licence document');
  assert.strictEqual(history.at(-1).email.stringValue, 'buyer@example.com', 'admin-only history records the grant');
  await admin.run(['grant', 'buyer@example.com', '30'], { fetchImpl, log, sa });
  assert.ok(Math.abs(Date.parse(store.get(id).fields.expiresAt.timestampValue) - (first + 30 * DAY)) < 60000, 'extends from current expiry');
  await admin.run(['check', 'buyer@example.com'], { fetchImpl, log, sa });
  assert.match(out.at(-1), /ACTIVE/);
  await admin.run(['revoke', 'buyer@example.com'], { fetchImpl, log, sa });
  assert.ok(!store.has(id));
  assert.deepStrictEqual(history.map((g) => g.plan.stringValue), ['1m', '1m', 'revoked']);
  assert.ok(calls.filter((x) => x.url.includes('firestore')).every((x) => x.auth === 'Bearer tok'));
  assert.strictEqual(await admin.run(['grant', 'not-an-email'], { fetchImpl, log, sa }), 1);
  assert.strictEqual(await admin.run(['grant', 'a@b.co', '0'], { fetchImpl, log, sa }), 1);
});

test('new expiry starts from now when the old plan has lapsed', () => {
  const now = Date.parse('2026-12-13T00:00:00Z');
  assert.strictEqual(admin.newExpiry('2026-01-01T00:00:00Z', 30, now), new Date(now + 30 * DAY).toISOString());
});

// ---------- In-app flow ----------
let srv, browser, base;
test.before(async () => {
  srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  base = `http://127.0.0.1:${srv.address().port}/`;
  browser = await require('playwright').chromium.launch();
});
test.after(async () => { await browser?.close(); srv?.close(); });

test('trial ends, search is blocked, payment details shown, activation unlocks search', async () => {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const errors = [];
  // Serve an owner config with licensing switched on
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body:
    "export const CONFIG = { licensingEnabled: true, firebaseProjectId: 'demo-proj', firebaseApiKey: 'web-key', priceInr: 99, planDays: 30, trialDays: 7, upiId: 'shop@okaxis', payeeName: 'Job Autopilot', supportContact: '' };" }));
  const paid = admin.emailHash('buyer@example.com');
  const lookups = [];
  await ctx.route('https://firestore.googleapis.com/**', (r) => {
    const url = r.request().url();
    lookups.push(url);
    const ok = url.includes(`/licenses/${paid}?key=web-key`);
    r.fulfill({ status: ok ? 200 : 404, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(ok ? { fields: { plan: { stringValue: 'monthly' }, expiresAt: { timestampValue: new Date(Date.now() + 20 * DAY).toISOString() } } } : { error: { code: 404 } }) });
  });
  await ctx.route('https://jsearch.p.rapidapi.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: [] }) }));
  await ctx.route('**/api/jobs?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jobs: [] }) }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForSelector('#app:not([hidden])');
  assert.match(await page.locator('#plan-link').innerText(), /Trial: 7d left/);

  // Pretend the trial started 8 days ago and a profile exists
  await page.evaluate(() => { const s = window.__ja.state; s.trialStartedAt = new Date(Date.now() - 8 * 864e5).toISOString(); s.profile = { name: 'A', skills: ['.NET'], titles: [], suggestedKeywords: ['Developer'] }; s.keys.rapidApiKey = 'k'; });
  await page.goto(`${base}#jobs`);
  await page.click('#btn-search');
  await page.locator('#view h3', { hasText: /^Subscription needed$/ }).waitFor();
  assert.ok(page.url().endsWith('#plan'));
  const pay = page.locator('a.btn', { hasText: 'Pay ₹99 with UPI' });
  assert.match(await pay.getAttribute('href'), /^upi:\/\/pay\?pa=shop%40okaxis&pn=Job\+Autopilot&am=99&cu=INR/);

  // Unpaid email: not activated, and the email itself is never sent
  await page.fill('input[aria-label="Licence email"]', 'someone@example.com');
  await page.click('button:has-text("Activate")');
  await page.waitForSelector('text=No active subscription found');
  assert.ok(lookups.every((u) => !u.includes('example.com')), 'only the hash leaves the device');

  // Paid email: activated
  await page.fill('input[aria-label="Licence email"]', 'Buyer@Example.com');
  await page.click('button:has-text("Activate")');
  await page.locator('#view h3', { hasText: /^Subscribed$/ }).waitFor();
  assert.match(await page.locator('#plan-link').innerText(), /Plan: active/);
  assert.strictEqual(await page.evaluate(() => window.__ja.state.licenseEmail), 'buyer@example.com');

  // Search works again
  await page.goto(`${base}#jobs`);
  await page.click('#btn-search');
  await page.getByText(/Found 0 jobs/).waitFor();
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('with licensing off the app is fully free', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(base);
  await page.waitForSelector('#app:not([hidden])');
  assert.strictEqual(await page.locator('#plan-link').isHidden(), true);
  await ctx.close();
});

test('Firestore rules: public can only read one licence and send a payment request; the rest is admin-only', () => {
  const rules = fs.readFileSync(path.join(ROOT, 'firebase/firestore.rules'), 'utf8');
  const block = (name) => rules.match(new RegExp(`match /${name}/\\{\\w+\\} \\{([\\s\\S]*?)\\n    \\}`))[1];
  // Admin = signed in, verified email, and the owner or listed in admins/
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  const { CONFIG } = { CONFIG: { ownerEmail: fs.readFileSync(path.join(ROOT, 'web/js/config.js'), 'utf8').match(/ownerEmail: '([^']+)'/)[1] } };
  assert.ok(rules.includes(`myEmail() == '${CONFIG.ownerEmail}'`), 'owner email in rules matches config.js');
  // licences: public get by hash only, writes by admins
  assert.match(block('licenses'), /allow get: if isHash\(id\);/);
  assert.match(block('licenses'), /allow list, delete: if isAdmin\(\);/);
  assert.match(block('licenses'), /allow create, update: if isAdmin\(\)/);
  // history: admins only, never changed
  assert.match(block('grants'), /allow get, list: if isAdmin\(\);/);
  assert.match(block('grants'), /allow update, delete: if false;/);
  // payments: public write is validated and cannot read back
  assert.match(block('payments'), /allow get, list, delete: if isAdmin\(\);/);
  assert.match(block('payments'), /allow create, update: if isHash\(id\) && validRequest/);
  assert.match(rules, /d\.status == 'pending'/);
  // admins: only the owner manages them
  assert.match(block('admins'), /allow create: if isOwner\(\)/);
  assert.match(block('admins'), /allow delete: if isOwner\(\);/);
  // coupons: admins only; customers can only quote a valid code inside a request
  assert.match(block('coupons'), /allow get, list, delete: if isAdmin\(\);/);
  assert.match(rules, /c\.active == true && c\.uses < c\.maxUses && c\.expiresAt > request\.time/);
  assert.match(rules, /match \/settings\/announcement \{\s*allow get: if true;\s*allow create, update: if isAdmin\(\)/);
  // every read rule is gated: no rule opens reads to everyone
  assert.doesNotMatch(rules, /allow (read|list)[^;]*: if true/);
  assert.strictEqual((rules.match(/allow get: if true;/g) || []).length, 1, 'only the announcement is public');
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});
