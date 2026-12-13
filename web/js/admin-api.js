// Admin access to Firebase over REST (no SDK). The admin signs in with Firebase Authentication
// (email + password); every read and write is then checked by the Firestore security rules,
// which allow only the owner and the admins they add. Tokens live in memory only: closing the
// tab signs the admin out.
import { CONFIG } from './config.js';
import { emailHash, normalizeEmail, isEmail } from './core/license.js';
import { toFields, fromDoc, tokenClaims, newExpiry } from './core/admin.js';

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
export async function grant({ email, plan, source, amount = 0, payerUpi = '', utr = '', note = '', paymentId = '' }) {
  if (!isEmail(email)) throw new Error('Enter a valid email address.');
  const e = normalizeEmail(email);
  const hash = await emailHash(e);
  const current = await getLicense(e);
  const expiresAt = newExpiry(current?.expiresAt, plan);
  const writes = [
    { update: { name: docName(`licenses/${hash}`), fields: toFields({ plan, expiresAt: new Date(expiresAt) }) }, updateTransforms: now('updatedAt') },
    { update: { name: docName(`grants/${randomId()}`), fields: toFields({ email: e, plan, source, amount: Math.max(0, Math.round(Number(amount) || 0)), payerUpi: payerUpi.trim(), utr: utr.trim(), note: note.trim(), expiresAt: new Date(expiresAt), grantedBy: session?.email }) }, updateTransforms: now('grantedAt'), currentDocument: { exists: false } },
  ];
  if (paymentId) writes.push(closePayment(paymentId, 'approved'));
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
