'use strict';
// Owner email alerts (Cloudflare Worker): input checks, the email, rate limit, origin check, missing setup.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const imp = () => import(path.join(__dirname, '..', 'worker/notify.js'));
const ENV = { OWNER_EMAIL: 'owner@example.com', SENDER_EMAIL: 'alerts@privacy360.online' };

class FakeMessage { constructor(from, to, raw) { Object.assign(this, { from, to, raw }); } }
function fakeCache() { const m = new Map(); return { match: async (k) => m.get(k.url), put: async (k, v) => { m.set(k.url, v); } }; }
const req = (body, headers = {}) => new Request('https://jobs.privacy360.online/api/notify', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('payload checks and the email text', async () => {
  const W = await imp();
  const p = W.parsePayload({ kind: 'payment', email: ' Asha@Example.com ', utr: '123456789012', payerUpi: 'asha@okaxis\r\nBcc: x@y.z', amount: '9' });
  assert.deepStrictEqual(p, { kind: 'payment', email: 'asha@example.com', utr: '123456789012', payerUpi: 'asha@okaxis Bcc: x@y.z', amount: 9 });
  assert.throws(() => W.parsePayload({ kind: 'payment', email: 'a@b.co', utr: '123' }), /utr/);
  assert.throws(() => W.parsePayload({ kind: 'coupon', email: 'a@b.co', coupon: 'bad code' }), /coupon/);
  assert.throws(() => W.parsePayload({ kind: 'spam', email: 'a@b.co' }), /kind/);
  assert.throws(() => W.parsePayload({ kind: 'coupon', email: 'x\r\nBcc: a@b.co', coupon: 'FREE1' }), /email/);

  const { raw, subject } = W.buildEmail(p, { from: ENV.SENDER_EMAIL, to: ENV.OWNER_EMAIL, site: 'https://jobs.privacy360.online', now: new Date('2026-12-14T10:00:00Z'), id: 'abc' });
  assert.strictEqual(subject, 'New payment request (9012)');
  const cut = raw.indexOf('\r\n\r\n');
  const head = raw.slice(0, cut); const body = raw.slice(cut + 4);
  assert.match(head, /^From: Job Autopilot <alerts@privacy360\.online>\r\nTo: <owner@example\.com>\r\nSubject: New payment request \(9012\)/);
  assert.strictEqual(head.split('\r\n').filter((l) => /^Bcc:/i.test(l)).length, 0, 'no header injection');
  assert.match(body, /Email: asha@example\.com\r\nUPI transaction ID \(UTR\): 123456789012\r\nPaid from UPI ID: asha@okaxis Bcc: x@y\.z\r\nAmount: Rs 9/);
  assert.match(body, /https:\/\/jobs\.privacy360\.online\/#admin/);
  assert.match(W.buildEmail({ kind: 'coupon', email: 'a@b.co', coupon: 'FRIENDS' }, { from: 'a@x.in', to: 'b@y.in' }).subject, /coupon request \(FRIENDS\)/);
});

test('handler: sends once, rate limits, checks origin and setup', async () => {
  const W = await imp();
  const sent = [];
  const env = { ...ENV, NOTIFY: { send: async (m) => { sent.push(m); } } };
  const handle = W.makeHandler({ EmailMessage: FakeMessage, cache: fakeCache() });
  const body = { kind: 'coupon', email: 'a@b.co', coupon: 'FRIENDS' };

  let r = await handle(req(body), env);
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(await r.json(), { sent: true });
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].to, 'owner@example.com', 'always the owner, never the customer');
  assert.match(sent[0].raw, /Coupon: FRIENDS/);

  r = await handle(req(body), env);
  assert.strictEqual(r.status, 429, 'second alert from the same IP within 10 minutes');
  assert.strictEqual(sent.length, 1);
  assert.strictEqual((await handle(req(body, { 'CF-Connecting-IP': '5.6.7.8' }), env)).status, 200);

  assert.strictEqual((await handle(req(body, { Origin: 'https://evil.example', 'CF-Connecting-IP': '9.9.9.9' }), env)).status, 403);
  assert.strictEqual((await handle(req('{bad', { 'CF-Connecting-IP': '9.9.9.8' }), env)).status, 400);
  assert.strictEqual((await handle(req('x'.repeat(3000)), env)).status, 413);
  assert.strictEqual((await handle(new Request('https://jobs.privacy360.online/api/notify'), env)).status, 405);
  assert.strictEqual((await handle(new Request('https://jobs.privacy360.online/api/other', { method: 'POST' }), env)).status, 404);
  const noSetup = await handle(req(body, { 'CF-Connecting-IP': '7.7.7.7' }), ENV);
  assert.strictEqual(noSetup.status, 202);
  assert.deepStrictEqual(await noSetup.json(), { sent: false, reason: 'email alerts are not set up' });

  const failing = W.makeHandler({ EmailMessage: FakeMessage, cache: fakeCache() });
  assert.strictEqual((await failing(req(body), { ...ENV, NOTIFY: { send: async () => { throw new Error('x'); } } })).status, 502);
});
