// Admin access to Firebase over REST (no SDK). The admin signs in with Firebase Authentication
// (email + password); every read and write is then checked by the Firestore security rules,
// which allow only the owner and the admins they add. Tokens live in memory only: closing the
// tab signs the admin out.
import { CONFIG } from './config.js';
import { emailHash, normalizeEmail, isEmail } from './core/license.js';
import { toFields, fromDoc, tokenClaims, newExpiry, daysLeft, LIFETIME_END, normalizeCoupon, isCouponCode, PLANS } from './core/admin.js';

const DAY = 86400000;

const AUTH = 'https://identitytoolkit.googleapis.com/v1';
const TOKEN = 'https://securetoken.googleapis.com/v1/token';
const root = () => `projects/${CONFIG.firebaseProjectId}/databases/(default)/documents`;
const api = () => `https://firestore.googleapis.com/v1/${root()}`;
const enc = encodeURIComponent;

const AUTH_ERRORS = {
  INVALID_LOGIN_CREDENTIALS: 'Wrong email or password.',
  INVALID_PASSWORD: 'Wrong email or password.',
  EMAIL_NOT_FOUND: 'Wrong email or password.',
  USER_DISABLED: 'This account is disabled.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many attempts. Try again later.',
  INVALID_ID_TOKEN: 'Your session ended. Sign in again.',
  TOKEN_EXPIRED: 'Your session ended. Sign in again.',
};

async function post(url, body, form) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
      body: form ? new URLSearchParams(body) : JSON.stringify(body),
    });
  } catch { throw new Error('Could not reach Firebase. Check your connection.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = String(data?.error?.message || '').split(' ')[0];
    throw new Error(AUTH_ERRORS[code] || `Request failed (${res.status}${code ? `: ${code}` : ''})`);
  }
  return data;
}

// ---------- session (memory only) ----------
let session = null; // { idToken, refreshToken, expiresAt, email, verified }

const setSession = (idToken, refreshToken, expiresIn) => {
  const c = tokenClaims(idToken);
  session = { idToken, refreshToken, expiresAt: Date.now() + (Number(expiresIn) || 3600) * 1000 - 60000, email: normalizeEmail(c.email), verified: c.email_verified === true };
  return session;
};

export const currentAdmin = () => session && { email: session.email, verified: session.verified };
export const isOwnerEmail = (email) => !!CONFIG.ownerEmail && normalizeEmail(email) === normalizeEmail(CONFIG.ownerEmail);

export async function signIn(email, password) {
  const d = await post(`${AUTH}/accounts:signInWithPassword?key=${enc(CONFIG.firebaseApiKey)}`, { email: normalizeEmail(email), password, returnSecureToken: true });
  return setSession(d.idToken, d.refreshToken, d.expiresIn);
}

export function signOut() { session = null; }

async function token() {
  if (!session) throw new Error('Sign in first.');
  if (Date.now() > session.expiresAt) {
    const d = await post(`${TOKEN}?key=${enc(CONFIG.firebaseApiKey)}`, { grant_type: 'refresh_token', refresh_token: session.refreshToken }, true);
    setSession(d.id_token, d.refresh_token, d.expires_in);
  }
  return session.idToken;
}

export async function sendVerification() {
  await post(`${AUTH}/accounts:sendOobCode?key=${enc(CONFIG.firebaseApiKey)}`, { requestType: 'VERIFY_EMAIL', idToken: await token() });
}

export async function sendPasswordReset(email) {
  if (!isEmail(email)) throw new Error('Enter your admin email first.');
  await post(`${AUTH}/accounts:sendOobCode?key=${enc(CONFIG.firebaseApiKey)}`, { requestType: 'PASSWORD_RESET', email: normalizeEmail(email) });
}

// ---------- Firestore ----------
async function fs(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${api()}${path}`, {
      method, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      headers: { Authorization: `Bearer ${await token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) { throw e.message?.startsWith('Sign in') || e.message?.startsWith('Your session') ? e : new Error('Could not reach Firebase. Check your connection.'); }
  if (res.status === 404 && method === 'GET') return null;
  if (res.status === 403) throw new Error('Access denied. This account is not an admin, or its email is not verified yet.');
  if (res.status === 401) { session = null; throw new Error('Your session ended. Sign in again.'); }
  if (!res.ok) throw new Error(`Firebase request failed (${res.status})`);
  return res.json();
}

async function listAll(collection, orderBy) {
  const out = [];
  let pageToken = '';
  for (let i = 0; i < 20; i++) {
    const q = new URLSearchParams({ pageSize: '300', ...(orderBy ? { orderBy } : {}), ...(pageToken ? { pageToken } : {}) });
    const d = await fs(`/${collection}?${q}`);
    out.push(...(d?.documents || []).map(fromDoc));
    pageToken = d?.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

const commit = (writes) => fs(':commit', { method: 'POST', body: { writes } });
const docName = (path) => `${root()}/${path}`;
const now = (...fieldPaths) => fieldPaths.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' }));
const randomId = () => [...crypto.getRandomValues(new Uint8Array(15))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20);

export const listGrants = () => listAll('grants', 'grantedAt desc');
export const listPayments = () => listAll('payments', 'createdAt desc');
export const listAdmins = () => listAll('admins');

export async function getLicense(email) {
  const d = await fs(`/licenses/${await emailHash(email)}`);
  return d ? fromDoc(d) : null;
}

// Give or extend a subscription. Writes the licence, an audit record and (if any) closes the payment request, atomically.
export async function grant({ email, plan, source, amount = 0, payerUpi = '', utr = '', note = '', paymentId = '', coupon = '' }) {
  if (!isEmail(email)) throw new Error('Enter a valid email address.');
  const e = normalizeEmail(email);
  const hash = await emailHash(e);
  const current = await getLicense(e);
  const expiresAt = newExpiry(current?.expiresAt, plan);
  const writes = [
    { update: { name: docName(`licenses/${hash}`), fields: toFields({ plan, expiresAt: new Date(expiresAt) }) }, updateTransforms: now('updatedAt') },
    { update: { name: docName(`grants/${randomId()}`), fields: toFields({ email: e, plan, source, amount: Math.max(0, Math.round(Number(amount) || 0)), payerUpi: payerUpi.trim(), utr: utr.trim(), note: note.trim(), coupon, expiresAt: new Date(expiresAt), grantedBy: session?.email }) }, updateTransforms: now('grantedAt'), currentDocument: { exists: false } },
  ];
  if (paymentId) writes.push(closePayment(paymentId, 'approved'));
  // Count a coupon use (the rules refuse it if that would exceed the limit)
  if (coupon) writes.push({ transform: { document: docName(`coupons/${coupon}`), fieldTransforms: [{ fieldPath: 'uses', increment: { integerValue: '1' } }] } });
  await commit(writes);
  return { email: e, expiresAt };
}

export async function revoke(email) {
  if (!isEmail(email)) throw new Error('Enter a valid email address.');
  const e = normalizeEmail(email);
  await commit([
    { delete: docName(`licenses/${await emailHash(e)}`) },
    { update: { name: docName(`grants/${randomId()}`), fields: toFields({ email: e, plan: 'revoked', source: 'revoke', amount: 0, expiresAt: new Date(), grantedBy: session?.email }) }, updateTransforms: now('grantedAt'), currentDocument: { exists: false } },
  ]);
}

function closePayment(id, status) {
  return { update: { name: docName(`payments/${id}`), fields: toFields({ status, handledBy: session?.email }) }, updateMask: { fieldPaths: ['status', 'handledBy'] }, updateTransforms: now('handledAt'), currentDocument: { exists: true } };
}

export const rejectPayment = (id) => commit([closePayment(id, 'rejected')]);

export async function addAdmin(email) {
  if (!isEmail(email)) throw new Error('Enter a valid email address.');
  await commit([{ update: { name: docName(`admins/${normalizeEmail(email)}`), fields: {} }, updateTransforms: now('addedAt'), currentDocument: { exists: false } }]);
}

export const removeAdmin = (email) => commit([{ delete: docName(`admins/${normalizeEmail(email)}`) }]);

// ---------- pause and resume ----------
const history = (email, extra) => ({ update: { name: docName(`grants/${randomId()}`), fields: toFields({ email, amount: 0, grantedBy: session?.email, ...extra }) }, updateTransforms: now('grantedAt'), currentDocument: { exists: false } });

// Pause: the plan stops now and the remaining days are kept for later
export async function pausePlan(email) {
  const e = normalizeEmail(email);
  const lic = await getLicense(e);
  if (!lic || Date.parse(lic.expiresAt) <= Date.now()) throw new Error('This email has no active plan to pause.');
  if (lic.expiresAt === LIFETIME_END) throw new Error('Lifetime plans cannot be paused. Use End plan instead.');
  const pausedDays = Math.max(1, daysLeft(lic.expiresAt));
  const plan = PLANS.some((p) => p.code === lic.plan) ? lic.plan : '1m';
  await commit([
    { update: { name: docName(`licenses/${await emailHash(e)}`), fields: toFields({ plan, expiresAt: new Date() }) }, updateTransforms: now('updatedAt') },
    history(e, { plan: 'paused', source: 'pause', pausedDays, expiresAt: new Date() }),
  ]);
  return { email: e, pausedDays };
}

// Resume: gives back the days that were left when the plan was paused
export async function resumePlan(email, pausedDays, lastPlan = '1m') {
  const e = normalizeEmail(email);
  const days = Math.round(Number(pausedDays));
  if (!Number.isInteger(days) || days < 1) throw new Error('This plan is not paused.');
  const plan = PLANS.some((p) => p.code === lastPlan) ? lastPlan : '1m';
  const expiresAt = new Date(Date.now() + days * DAY);
  await commit([
    { update: { name: docName(`licenses/${await emailHash(e)}`), fields: toFields({ plan, expiresAt }) }, updateTransforms: now('updatedAt') },
    history(e, { plan, source: 'resume', expiresAt, note: `${days} days given back` }),
  ]);
  return { email: e, expiresAt: expiresAt.toISOString() };
}

// ---------- coupons ----------
export const listCoupons = () => listAll('coupons');

export async function createCoupon({ code, plan, maxUses, validDays, note = '' }) {
  const c = normalizeCoupon(code);
  if (!isCouponCode(c)) throw new Error('Coupon code: 3 to 20 letters, numbers or dashes.');
  if (!PLANS.some((p) => p.code === plan)) throw new Error('Choose what the coupon gives.');
  const uses = Math.round(Number(maxUses));
  if (!Number.isInteger(uses) || uses < 1 || uses > 10000) throw new Error('Uses must be between 1 and 10,000.');
  const days = Math.round(Number(validDays));
  if (!Number.isInteger(days) || days < 1 || days > 3660) throw new Error('Valid for 1 to 3,660 days.');
  await commit([{ update: { name: docName(`coupons/${c}`), fields: toFields({ plan, maxUses: uses, uses: 0, active: true, expiresAt: new Date(Date.now() + days * DAY), note: note.trim(), createdBy: session?.email }) }, updateTransforms: now('createdAt'), currentDocument: { exists: false } }]);
  return c;
}

export const setCouponActive = (code, active) => commit([{ update: { name: docName(`coupons/${code}`), fields: toFields({ active }) }, updateMask: { fieldPaths: ['active'] }, currentDocument: { exists: true } }]);
export const deleteCoupon = (code) => commit([{ delete: docName(`coupons/${code}`) }]);

// ---------- announcement ----------
export async function getAnnouncement() {
  const d = await fs('/settings/announcement');
  return d ? fromDoc(d) : null;
}

export async function setAnnouncement({ text, level, active }) {
  const t = String(text || '').trim();
  if (t.length > 280) throw new Error('Keep the announcement under 280 characters.');
  if (active && !t) throw new Error('Write the announcement first.');
  await commit([{ update: { name: docName('settings/announcement'), fields: { ...toFields({ level: level === 'warning' ? 'warning' : 'info', active: !!active, updatedBy: session?.email }), text: { stringValue: t } } }, updateTransforms: now('updatedAt') }]);
}
