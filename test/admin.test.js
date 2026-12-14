'use strict';
// Admin page tests: plan maths and reports, plus the full flow in a browser against a fake Firebase
// (Auth + Firestore REST) that applies the same access model as firebase/firestore.rules.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { createServer } = require('../scripts/serve-web');
const { emailHash } = require('../scripts/license');

const ROOT = path.join(__dirname, '..');
const imp = (p) => import(path.join(ROOT, 'web/js', p));
const DAY = 86400000;
const OWNER = 'vimal13789.work@gmail.com';

test('plan maths: months, renewals on top of an active plan, lifetime', async () => {
  const A = await imp('core/admin.js');
  const now = Date.parse('2026-01-31T10:00:00Z');
  assert.strictEqual(A.newExpiry(null, '1m', now), '2026-02-28T10:00:00.000Z', 'month end is clamped');
  assert.strictEqual(A.newExpiry('2026-03-10T00:00:00Z', '2m', now), '2026-05-10T00:00:00.000Z', 'adds on top of an active plan');
  assert.strictEqual(A.newExpiry('2025-03-10T00:00:00Z', '12m', now), '2027-01-31T10:00:00.000Z', 'lapsed plan starts from now');
  assert.strictEqual(A.newExpiry(null, 'lifetime', now), A.LIFETIME_END);
  assert.throws(() => A.newExpiry(null, 'forever', now));
  assert.strictEqual(A.planForDays(30), '1m');
  assert.strictEqual(A.planForDays(365), '12m');
  assert.ok(A.isUpiId('name.1@okaxis') && !A.isUpiId('not a upi'));
  assert.ok(A.isUtr('123456789012') && !A.isUtr('12345'));
  const doc = { name: 'projects/p/databases/(default)/documents/grants/x1', fields: A.toFields({ email: 'a@b.co', amount: 9, expiresAt: new Date(A.LIFETIME_END), payerUpi: '' }) };
  assert.deepStrictEqual(A.fromDoc(doc), { id: 'x1', email: 'a@b.co', amount: 9, expiresAt: A.LIFETIME_END });
});

test('customer summary and revenue figures', async () => {
  const A = await imp('core/admin.js');
  const now = Date.now();
  const at = (d) => new Date(now - d * DAY).toISOString();
  const grants = [
    { email: 'a@x.in', plan: '1m', source: 'upi', amount: 9, payerUpi: 'a@okaxis', utr: '111111111111', grantedAt: at(40), expiresAt: at(10) },
    { email: 'a@x.in', plan: '1m', source: 'upi', amount: 9, utr: '222222222222', grantedAt: at(0), expiresAt: new Date(now + 30 * DAY).toISOString() },
    { email: 'mom@x.in', plan: 'lifetime', source: 'free', amount: 0, grantedAt: at(1), expiresAt: A.LIFETIME_END },
    { email: 'b@x.in', plan: '1m', source: 'other', amount: 9, grantedAt: at(60), expiresAt: at(30) },
    { email: 'c@x.in', plan: '1m', source: 'upi', amount: 9, grantedAt: at(2), expiresAt: new Date(now + 2 * DAY).toISOString() },
    { email: 'c@x.in', plan: 'revoked', source: 'revoke', amount: 0, grantedAt: at(1), expiresAt: at(1) },
  ];
  const { rows, stats } = A.summarize(grants, now);
  const a = rows.find((r) => r.email === 'a@x.in');
  assert.deepStrictEqual([a.active, a.totalPaid, a.grants, a.payerUpi], [true, 18, 2, 'a@okaxis']);
  assert.strictEqual(rows.find((r) => r.email === 'c@x.in').active, false, 'revoked is inactive');
  assert.strictEqual(stats.active, 2);
  assert.strictEqual(stats.activeFree, 1);
  assert.strictEqual(stats.revenue, 36);
  assert.strictEqual(stats.customers, 4);
  assert.ok(A.usedUtr(grants, '111111111111') && !A.usedUtr(grants, '999999999999'));
});

// ---------- Fake Firebase ----------
function fakeFirebase() {
  const users = {
    [OWNER]: { password: 'owner-pass-123', verified: true },
    'helper@example.com': { password: 'helper-pass-123', verified: true },
    'stranger@example.com': { password: 'stranger-pass-123', verified: true },
    'unverified@example.com': { password: 'unverified-pass-1', verified: false },
  };
  const docs = new Map(); // "collection/id" -> { fields, createTime }
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = (email) => `${b64({ alg: 'none' })}.${b64({ email, email_verified: users[email].verified })}.sig`;
  const claims = (auth) => { try { return JSON.parse(Buffer.from(String(auth).replace('Bearer ', '').split('.')[1], 'base64url')); } catch { return null; } };
  const isAdmin = (c) => !!c && c.email_verified && (c.email === OWNER || docs.has(`admins/${c.email}`));
  const reply = (status, body) => ({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });

  function handle(req) {
    const url = new URL(req.url());
    const method = req.method();
    if (method === 'OPTIONS') return { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } };
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    if (url.host === 'identitytoolkit.googleapis.com') {
      if (url.pathname.endsWith('accounts:signInWithPassword')) {
        const u = users[body.email];
        if (!u || u.password !== body.password) return reply(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
        return reply(200, { idToken: jwt(body.email), refreshToken: 'r', expiresIn: '3600', email: body.email });
      }
      return reply(200, { email: 'x' }); // sendOobCode
    }
    const c = claims(req.headers().authorization);
    const p = url.pathname.split('/documents')[1] || '';
    if (p === ':commit') {
      const now = new Date().toISOString();
      for (const w of body.writes) {
        const key = (w.update?.name || w.delete || w.transform.document).split('/documents/')[1];
        const col = key.split('/')[0];
        if (w.transform) { // increment
          if (!isAdmin(c)) return reply(403, {});
          const f = docs.get(key).fields;
          for (const t of w.transform.fieldTransforms) f[t.fieldPath] = { integerValue: String(Number(f[t.fieldPath]?.integerValue || 0) + Number(t.increment.integerValue)) };
          if (col === 'coupons' && Number(f.uses.integerValue) > Number(f.maxUses.integerValue)) return reply(403, {});
          continue;
        }
        const coupon = w.update?.fields?.coupon?.stringValue;
        const cp = coupon && docs.get(`coupons/${coupon}`)?.fields;
        const couponOk = !coupon || (cp && cp.active.booleanValue && Number(cp.uses.integerValue) < Number(cp.maxUses.integerValue) && Date.parse(cp.expiresAt.timestampValue) > Date.now());
        const publicPayment = !c && col === 'payments' && w.update?.fields?.status?.stringValue === 'pending' && couponOk;
        if (!publicPayment && !isAdmin(c)) return reply(403, { error: { code: 403 } });
        if (col === 'admins' && c?.email !== OWNER) return reply(403, { error: { code: 403 } });
        if (w.delete) { docs.delete(key); continue; }
        if (w.currentDocument?.exists === false && docs.has(key)) return reply(409, {});
        if (w.currentDocument?.exists === true && !docs.has(key)) return reply(404, {});
        const prev = docs.get(key)?.fields || {};
        const fields = w.updateMask ? { ...prev, ...w.update.fields } : { ...w.update.fields };
        for (const t of w.updateTransforms || []) fields[t.fieldPath] = { timestampValue: now };
        docs.set(key, { fields });
      }
      return reply(200, { commitTime: now });
    }
    const parts = p.split('/').filter(Boolean);
    if (parts.length === 1) { // list
      if (!isAdmin(c)) return reply(403, { error: { code: 403 } });
      const list = [...docs].filter(([k]) => k.startsWith(`${parts[0]}/`)).map(([k, v]) => ({ name: `projects/demo-proj/databases/(default)/documents/${k}`, fields: v.fields }));
      return reply(200, { documents: list.reverse() });
    }
    const key = parts.map(decodeURIComponent).join('/');
    if (parts[0] === 'licenses' || parts[0] === 'settings' || isAdmin(c)) return docs.has(key) ? reply(200, { name: key, fields: docs.get(key).fields }) : reply(404, {});
    return reply(403, {});
  }
  return { handle, docs };
}

let srv, browser, base;
test.before(async () => {
  srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  base = `http://127.0.0.1:${srv.address().port}/`;
  browser = await require('playwright').chromium.launch();
});
test.after(async () => { await browser?.close(); srv?.close(); });

test('payment request, approval, manual plans, customers and admins', async () => {
  const fb = fakeFirebase();
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body:
    `export const CONFIG = { licensingEnabled: true, firebaseProjectId: 'demo-proj', firebaseApiKey: 'web-key', ownerEmail: '${OWNER}', priceInr: 9, planDays: 30, trialDays: 7, upiId: 'shop@aubank', payeeName: 'Job Autopilot', supportContact: '' };` }));
  for (const host of ['firestore', 'identitytoolkit', 'securetoken']) await ctx.route(`https://${host}.googleapis.com/**`, (r) => r.fulfill(fb.handle(r.request())));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());

  // Customer: no admin link anywhere; sends "I have paid"
  await page.goto(`${base}#plan`);
  await page.waitForSelector('text=Already paid?');
  assert.strictEqual(await page.locator('a[href="#admin"]:visible').count(), 0, 'no visible admin link for users');
  await page.fill('input[aria-label="Plan email"]', 'Buyer@Example.com');
  await page.fill('input[aria-label="UPI transaction ID"]', '12345');
  await page.click('button:has-text("Send")');
  await page.waitForSelector('text=has 12 digits');
  await page.fill('input[aria-label="UPI transaction ID"]', '401234567890');
  await page.fill('input[aria-label="Your UPI ID"]', 'buyer@okhdfc');
  await page.click('button:has-text("Send")');
  await page.waitForSelector('text=Thank you!');
  const reqKey = `payments/${emailHash('buyer@example.com')}`;
  assert.strictEqual(fb.docs.get(reqKey).fields.utr.stringValue, '401234567890');
  assert.strictEqual(fb.docs.get(reqKey).fields.amount.integerValue, '9');

  // A signed-in non-admin sees nothing
  await page.goto(`${base}#admin`);
  await page.fill('input[aria-label="Admin email"]', 'stranger@example.com');
  await page.fill('input[aria-label="Admin password"]', 'wrong');
  await page.click('button:has-text("Sign in")');
  await page.waitForSelector('#toast:has-text("Wrong email or password")');
  await page.fill('input[aria-label="Admin password"]', 'stranger-pass-123');
  await page.click('button:has-text("Sign in")');
  await page.waitForSelector('#toast:has-text("Access denied")');
  assert.strictEqual(await page.locator('text=Waiting for approval').count(), 0);
  assert.ok(await page.locator('#nav-admin').isHidden(), 'no Admin tab for a non-admin');
  await page.click('button:has-text("Sign out")').catch(() => {});

  // Unverified email must verify first
  await page.goto(`${base}#home`); await page.goto(`${base}#admin`);
  await page.fill('input[aria-label="Admin email"]', 'unverified@example.com');
  await page.fill('input[aria-label="Admin password"]', 'unverified-pass-1');
  await page.click('button:has-text("Sign in")');
  await page.waitForSelector('text=Verify your email');
  await page.click('button:has-text("Sign in again")');

  // Owner signs in and approves the request
  await page.fill('input[aria-label="Admin email"]', OWNER);
  await page.fill('input[aria-label="Admin password"]', 'owner-pass-123');
  await page.click('button:has-text("Sign in")');
  await page.waitForSelector('text=Active subscribers');
  assert.ok(await page.locator('#nav-admin').isVisible(), 'Admin tab appears after the owner signs in');
  assert.match(await page.locator('.stats').innerText(), /Payment requests\s*\n?\s*Waiting for you/);
  await page.click('[role=tab]:has-text("Requests (1)")');
  const card = page.locator('.admin-req');
  assert.match(await card.innerText(), /buyer@example\.com[\s\S]*₹9[\s\S]*401234567890[\s\S]*buyer@okhdfc/);
  await card.locator('button:has-text("Approve")').click();
  await page.waitForSelector('#toast:has-text("Approved")');
  const lic = fb.docs.get(`licenses/${emailHash('buyer@example.com')}`).fields;
  assert.strictEqual(lic.plan.stringValue, '1m');
  assert.ok(!JSON.stringify(lic).includes('buyer'), 'public licence holds no personal data');
  assert.strictEqual(fb.docs.get(reqKey).fields.status.stringValue, 'approved');
  assert.strictEqual(fb.docs.get(reqKey).fields.handledBy.stringValue, OWNER);

  // Give a free lifetime plan to a relative
  await page.click('[role=tab]:has-text("Give plan")');
  await page.fill('input[aria-label="Customer email"]', 'mom@example.com');
  await page.selectOption('select[aria-label="Plan"]', 'lifetime');
  await page.selectOption('select[aria-label="Payment type"]', 'free');
  assert.strictEqual(await page.inputValue('input[aria-label="Amount received (₹)"]'), '0');
  await page.click('.card button:has-text("Give plan")');
  await page.waitForSelector('#toast:has-text("active for life")');
  assert.strictEqual(fb.docs.get(`licenses/${emailHash('mom@example.com')}`).fields.expiresAt.timestampValue, '2099-12-31T23:59:59.000Z');

  // Customers list shows who, how much, when and from which UPI ID
  await page.click('[role=tab]:has-text("Customers")');
  const rows = await page.locator('.admin-row').allInnerTexts();
  const buyer = rows.find((r) => r.includes('buyer@example.com'));
  assert.match(buyer, /Active[\s\S]*1 month · Paid by UPI[\s\S]*Paid in total ₹9[\s\S]*UPI buyer@okhdfc/);
  assert.match(rows.find((r) => r.includes('mom@example.com')), /Lifetime · Free/);
  await page.fill('input[aria-label="Search customers"]', 'okhdfc');
  assert.strictEqual(await page.locator('.admin-row').count(), 1);

  // History records everything
  await page.click('[role=tab]:has-text("History")');
  assert.strictEqual(await page.locator('.admin-row').count(), 2);

  // End a plan
  await page.click('[role=tab]:has-text("Give plan")');
  await page.fill('input[aria-label="Customer email"]', 'mom@example.com');
  await page.click('button:has-text("End plan")');
  await page.waitForSelector('#toast:has-text("Plan ended")');
  assert.ok(!fb.docs.has(`licenses/${emailHash('mom@example.com')}`));

  // Owner adds an admin; the helper can then manage customers but not admins
  await page.click('[role=tab]:has-text("Admins")');
  await page.fill('input[aria-label="New admin email"]', 'helper@example.com');
  await page.click('button:has-text("Add")');
  await page.waitForSelector('#toast:has-text("Admin added")');
  await page.click('button:has-text("Sign out")');
  await page.fill('input[aria-label="Admin email"]', 'helper@example.com');
  await page.fill('input[aria-label="Admin password"]', 'helper-pass-123');
  await page.click('button:has-text("Sign in")');

  await page.waitForSelector('text=Active subscribers');
  await page.click('[role=tab]:has-text("Admins")');
  await page.waitForSelector('text=Only the owner can add or remove admins.');
  assert.strictEqual(await page.locator('input[aria-label="New admin email"]').count(), 0);

  // Signing out forgets the session; nothing about the admin is stored in the browser
  await page.click('button:has-text("Sign out")');
  const stored = await page.evaluate(() => JSON.stringify(localStorage) + document.cookie);
  assert.ok(!stored.includes('helper') && !stored.includes('Bearer'));
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('coupons, announcements, pause and resume', async () => {
  const A = await imp('core/admin.js');
  assert.strictEqual(A.couponState({ active: true, uses: 1, maxUses: 1, expiresAt: new Date(Date.now() + 1e6).toISOString() }), 'used up');
  assert.strictEqual(A.couponState({ active: true, uses: 0, maxUses: 1, expiresAt: new Date(Date.now() - 1).toISOString() }), 'expired');
  assert.ok(A.isCouponCode('friends-3m') && !A.isCouponCode('a b'));
  const { rows } = A.summarize([
    { email: 'p@x.in', plan: '1m', source: 'upi', amount: 9, grantedAt: new Date(Date.now() - 5e6).toISOString(), expiresAt: new Date(Date.now() + 20 * 864e5).toISOString() },
    { email: 'p@x.in', plan: 'paused', source: 'pause', amount: 0, pausedDays: 20, grantedAt: new Date().toISOString(), expiresAt: new Date().toISOString() },
  ]);
  assert.deepStrictEqual([rows[0].active, rows[0].pausedDays, rows[0].lastPlan], [false, 20, '1m']);

  const fb = fakeFirebase();
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body:
    `export const CONFIG = { licensingEnabled: true, firebaseProjectId: 'demo-proj', firebaseApiKey: 'web-key', ownerEmail: '${OWNER}', priceInr: 9, planDays: 30, trialDays: 7, upiId: 'shop@aubank', payeeName: 'Job Autopilot', supportContact: '' };` }));
  for (const host of ['firestore', 'identitytoolkit', 'securetoken']) await ctx.route(`https://${host}.googleapis.com/**`, (r) => r.fulfill(fb.handle(r.request())));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());

  // Owner: coupon + announcement
  await page.goto(`${base}#admin`);
  await page.fill('input[aria-label="Admin email"]', OWNER);
  await page.fill('input[aria-label="Admin password"]', 'owner-pass-123');
  await page.click('button:has-text("Sign in")');
  await page.waitForSelector('text=Active subscribers');
  await page.click('[role=tab]:has-text("Coupons")');
  await page.fill('input[aria-label="Coupon code"]', 'friends-3m');
  await page.selectOption('select[aria-label="Coupon gives"]', '3m');
  await page.fill('input[aria-label="How many people can use it"]', '1');
  await page.click('button:has-text("Create coupon")');
  await page.waitForSelector('#toast:has-text("Coupon FRIENDS-3M created")');
  await page.click('[role=tab]:has-text("Announce")');
  await page.fill('textarea[aria-label="Announcement text"]', 'New: learning paths are live!');
  await page.click('button:has-text("Publish")');
  await page.waitForSelector('#toast:has-text("live for all users")');
  await page.click('button:has-text("Sign out")');

  // Customer: sees the banner, closes it; applies a wrong and a right coupon
  await page.goto(`${base}#home`);
  await page.evaluate(() => { window.__ja.state.announcementCheckedAt = null; return window.__ja.refreshAnnouncement(); });
  await page.waitForSelector('.announce:has-text("learning paths are live")');
  await page.click('button[aria-label="Close announcement"]');
  assert.strictEqual(await page.locator('.announce').count(), 0);
  await page.goto(`${base}#plan`);
  await page.click('summary:has-text("Have a coupon?")');
  await page.fill('input[aria-label="Coupon email"]', 'friend@example.com');
  await page.fill('input[aria-label="Coupon code"]', 'WRONG1');
  await page.click('button:has-text("Apply coupon")');
  await page.waitForSelector('text=not valid, has expired or has been used up');
  await page.fill('input[aria-label="Coupon code"]', 'friends-3m');
  await page.click('button:has-text("Apply coupon")');
  await page.waitForSelector('text=Coupon accepted');

  // Owner approves: 3 months, coupon use counted; then pause and resume
  await page.goto(`${base}#home`); await page.goto(`${base}#admin`);
  await page.fill('input[aria-label="Admin email"]', OWNER);
  await page.fill('input[aria-label="Admin password"]', 'owner-pass-123');
  await page.click('button:has-text("Sign in")');
  await page.click('[role=tab]:has-text("Requests (1)")');
  assert.match(await page.locator('.admin-req').innerText(), /Coupon: FRIENDS-3M \(valid, 0\/1 used, gives 3 months\)/);
  await page.click('.admin-req button:has-text("Approve")');
  await page.waitForSelector('#toast:has-text("Approved")');
  assert.strictEqual(fb.docs.get('coupons/FRIENDS-3M').fields.uses.integerValue, '1');
  assert.strictEqual(fb.docs.get(`licenses/${emailHash('friend@example.com')}`).fields.plan.stringValue, '3m');

  await page.click('[role=tab]:has-text("Give plan")');
  await page.fill('input[aria-label="Customer email"]', 'friend@example.com');
  await page.click('button:has-text("Pause / resume")');
  await page.waitForSelector('#toast:has-text("Paused with")');
  const lic = () => Date.parse(fb.docs.get(`licenses/${emailHash('friend@example.com')}`).fields.expiresAt.timestampValue);
  assert.ok(lic() <= Date.now());
  await page.click('[role=tab]:has-text("Customers")');
  assert.match(await page.locator('.admin-row').first().innerText(), /Paused[\s\S]*days kept/);
  await page.click('[role=tab]:has-text("Give plan")');
  await page.fill('input[aria-label="Customer email"]', 'friend@example.com');
  await page.click('button:has-text("Pause / resume")');
  await page.waitForSelector('#toast:has-text("Resumed")');
  assert.ok(lic() > Date.now() + 80 * 864e5, 'about three months given back');

  // A used-up coupon is refused
  await page.click('button:has-text("Sign out")');
  await page.goto(`${base}#plan`);
  await page.click('summary:has-text("Have a coupon?")');
  await page.fill('input[aria-label="Coupon email"]', 'other@example.com');
  await page.fill('input[aria-label="Coupon code"]', 'FRIENDS-3M');
  await page.click('button:has-text("Apply coupon")');
  await page.waitForSelector('text=not valid, has expired or has been used up');
  assert.deepStrictEqual(errors.filter((e) => !/403/.test(e)), []);
  await ctx.close();
});
