#!/usr/bin/env node
'use strict';
// Owner tool: activate, extend, check or revoke a customer's subscription in Firestore.
// Runs on the owner's computer only, using a Firebase service-account key that must never be committed.
//
//   npm run license -- grant  customer@example.com 30 9 # add 30 days, ₹9 received (extends an active plan)
//   npm run license -- check  customer@example.com
//   npm run license -- revoke customer@example.com
//
// Key file: set FIREBASE_SERVICE_ACCOUNT=/path/to/key.json (default: ./firebase-service-account.json)
// Only sha256("job-autopilot:" + email) is stored, never the email itself.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DAY = 86400000;

const normalizeEmail = (e) => String(e || '').trim().toLowerCase();
const isEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(normalizeEmail(e));
const emailHash = (e) => crypto.createHash('sha256').update(`job-autopilot:${normalizeEmail(e)}`).digest('hex');
const b64url = (buf) => Buffer.from(buf).toString('base64url');

function loadServiceAccount(file) {
  const p = path.resolve(file || process.env.FIREBASE_SERVICE_ACCOUNT || 'firebase-service-account.json');
  let sa;
  try { sa = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { throw new Error(`Service-account key not found or unreadable: ${p}`); }
  if (!sa.client_email || !sa.private_key || !sa.project_id) throw new Error('This is not a Firebase service-account key file');
  try { if (process.platform !== 'win32' && (fs.statSync(p).mode & 0o077)) console.warn(`Warning: ${p} is readable by other users. Run: chmod 600 "${p}"`); } catch { /* ignore */ }
  return sa;
}

// Signed JWT for the OAuth 2.0 service-account flow (RS256), no external libraries
function makeJwt(sa, now = Math.floor(Date.now() / 1000)) {
  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = { iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 };
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key);
  return `${unsigned}.${b64url(sig)}`;
}

async function accessToken(sa, fetchImpl = fetch) {
  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: makeJwt(sa) }),
  });
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status}). Check the key file.`);
  return (await res.json()).access_token;
}

const docUrl = (projectId, hash) => `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/licenses/${hash}`;

async function getDoc(sa, token, hash, fetchImpl) {
  const res = await fetchImpl(docUrl(sa.project_id, hash), { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Read failed (${res.status})`);
  const f = (await res.json()).fields || {};
  return { plan: f.plan?.stringValue, expiresAt: f.expiresAt?.timestampValue, updatedAt: f.updatedAt?.timestampValue };
}

// New expiry: extends from the current expiry if still active, otherwise from now
function newExpiry(current, days, now = Date.now()) {
  const base = current && Date.parse(current) > now ? Date.parse(current) : now;
  return new Date(base + days * DAY).toISOString();
}

// Adds a record to the subscription history shown on the admin page (grants collection)
async function addHistory(sa, token, fetchImpl, fields) {
  const f = {
    email: { stringValue: fields.email }, plan: { stringValue: fields.plan }, source: { stringValue: fields.source },
    amount: { integerValue: String(fields.amount || 0) }, expiresAt: { timestampValue: fields.expiresAt },
    grantedAt: { timestampValue: new Date().toISOString() }, grantedBy: { stringValue: `cli:${sa.client_email}` },
  };
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/grants`;
  const res = await fetchImpl(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: f }) });
  if (!res.ok) throw new Error(`Saved the plan, but could not add it to the history (${res.status})`);
}

async function run(argv, { fetchImpl = fetch, log = console.log, sa: saIn } = {}) {
  const [cmd, email, daysArg, amountArg] = argv;
  if (!['grant', 'check', 'revoke'].includes(cmd) || !isEmail(email)) {
    log('Usage: npm run license -- grant|check|revoke <email> [days] [amount in rupees]');
    return 1;
  }
  const sa = saIn || loadServiceAccount();
  const token = await accessToken(sa, fetchImpl);
  const hash = emailHash(email);
  const current = await getDoc(sa, token, hash, fetchImpl);

  if (cmd === 'check') {
    log(current ? `${normalizeEmail(email)}: ${Date.parse(current.expiresAt) > Date.now() ? 'ACTIVE' : 'EXPIRED'} until ${current.expiresAt}` : `${normalizeEmail(email)}: no subscription`);
    return 0;
  }
  if (cmd === 'revoke') {
    if (!current) { log('Nothing to revoke'); return 0; }
    const res = await fetchImpl(docUrl(sa.project_id, hash), { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Revoke failed (${res.status})`);
    await addHistory(sa, token, fetchImpl, { email: normalizeEmail(email), plan: 'revoked', source: 'revoke', amount: 0, expiresAt: new Date().toISOString() });
    log(`Revoked ${normalizeEmail(email)}`);
    return 0;
  }
  const days = Number(daysArg ?? 30);
  if (!Number.isInteger(days) || days < 1 || days > 3660) { log('Days must be a whole number from 1 to 3660'); return 1; }
  const expiresAt = newExpiry(current?.expiresAt, days);
  const body = { fields: { plan: { stringValue: days >= 365 ? 'yearly' : 'monthly' }, expiresAt: { timestampValue: expiresAt }, updatedAt: { timestampValue: new Date().toISOString() } } };
  const res = await fetchImpl(docUrl(sa.project_id, hash), { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`Activation failed (${res.status})`);
  const amount = Number(amountArg ?? 0);
  await addHistory(sa, token, fetchImpl, { email: normalizeEmail(email), plan: days >= 365 ? '12m' : days >= 180 ? '6m' : days >= 90 ? '3m' : days >= 60 ? '2m' : '1m', source: amount > 0 ? 'other' : 'free', amount: Number.isInteger(amount) && amount > 0 ? amount : 0, expiresAt });
  log(`Activated ${normalizeEmail(email)} until ${expiresAt}`);
  return 0;
}

if (require.main === module) {
  run(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(e.message); process.exit(1); });
}

module.exports = { run, makeJwt, emailHash, newExpiry, isEmail };
