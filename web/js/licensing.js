// Checks the user's subscription in Firestore. Only a hash of the email is ever sent.
import { CONFIG } from './config.js';
import { emailHash, parseLicenseDoc, licenseUrl, isEmail, normalizeEmail } from './core/license.js';
import { toFields, fromDoc, isUtr, isUpiId, isCouponCode, normalizeCoupon } from './core/admin.js';

export { CONFIG };

// Returns { found, license? }. Network problems throw, so the caller can keep the cached licence.
export async function lookupLicense(email) {
  if (!isEmail(email)) throw new Error('Enter the email address you used when paying');
  const hash = await emailHash(email);
  let res;
  try {
    res = await fetch(licenseUrl(CONFIG.firebaseProjectId, CONFIG.firebaseApiKey, hash), { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch {
    throw new Error('Could not reach the licence server. Check your connection.');
  }
  if (res.status === 404) return { found: false, email: normalizeEmail(email), hash };
  if (res.status === 403) return { found: false, email: normalizeEmail(email), hash };
  if (!res.ok) throw new Error(`Licence check failed (${res.status})`);
  const lic = parseLicenseDoc(await res.json());
  if (!lic) return { found: false, email: normalizeEmail(email), hash };
  return { found: true, email: normalizeEmail(email), hash, license: { ...lic, checkedAt: new Date().toISOString() } };
}

// "I have paid": sends the customer's payment details so the owner can verify and activate the plan.
// Stored in Firestore under payments/{hash}; only the owner and admins can read it.
export async function submitPaymentRequest({ email, utr, payerUpi }) {
  if (!isEmail(email)) throw new Error('Enter the email address you want the plan on');
  if (!isUtr(utr)) throw new Error('The UPI transaction ID (UTR) has 12 digits. Find it in your UPI app under the payment.');
  if (payerUpi && !isUpiId(payerUpi)) throw new Error('That UPI ID does not look right (example: name@okaxis). You can leave it empty.');
  if (!/^[a-z0-9-]{4,40}$/.test(CONFIG.firebaseProjectId)) throw new Error('Payments are not set up yet');
  const out = await sendRequest(email, { utr: String(utr).trim(), payerUpi: String(payerUpi || '').trim().toLowerCase(), amount: CONFIG.priceInr, days: CONFIG.planDays });
  notifyOwner({ kind: 'payment', email: out.email, utr: String(utr).trim(), payerUpi: String(payerUpi || '').trim().toLowerCase(), amount: CONFIG.priceInr });
  return out;
}

// Coupon: the rules accept the request only if the code exists, is on, not expired and not used up.
export async function submitCouponRequest({ email, coupon }) {
  if (!isEmail(email)) throw new Error('Enter the email address you want the plan on');
  if (!isCouponCode(coupon)) throw new Error('Enter the coupon code (letters, numbers and dashes)');
  if (!/^[a-z0-9-]{4,40}$/.test(CONFIG.firebaseProjectId)) throw new Error('Coupons are not set up yet');
  const out = await sendRequest(email, { coupon: normalizeCoupon(coupon), amount: 0, days: CONFIG.planDays }, 'This coupon is not valid, has expired or has been used up.');
  notifyOwner({ kind: 'coupon', email: out.email, coupon: normalizeCoupon(coupon) });
  return out;
}

// Email the owner about a new request through the site's own Worker (/api/notify).
// Best effort: the request is already saved in Firestore, so a failed alert changes nothing.
export function notifyOwner(payload) {
  if (!['https:'].includes(location.protocol)) return Promise.resolve(false);
  return fetch('/api/notify', {
    method: 'POST', credentials: 'omit', cache: 'no-store', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }).then((r) => r.ok, () => false);
}

async function sendRequest(email, fields, deniedMessage) {
  const e = normalizeEmail(email);
  const root = `projects/${CONFIG.firebaseProjectId}/databases/(default)/documents`;
  const body = { writes: [{
    update: { name: `${root}/payments/${await emailHash(e)}`, fields: toFields({ email: e, ...fields, status: 'pending' }) },
    updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
  }] };
  let res;
  try {
    res = await fetch(`https://firestore.googleapis.com/v1/${root}:commit?key=${encodeURIComponent(CONFIG.firebaseApiKey)}`, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch { throw new Error('Could not send. Check your connection and try again.'); }
  if (res.status === 403 && deniedMessage) throw new Error(deniedMessage);
  if (!res.ok) throw new Error(`Could not send (${res.status}). Please try again or contact support.`);
  return { email: e };
}

// In-app announcement set by the owner on the admin page (public, read-only)
export async function fetchAnnouncement() {
  if (!CONFIG.licensingEnabled || !/^[a-z0-9-]{4,40}$/.test(CONFIG.firebaseProjectId)) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${CONFIG.firebaseProjectId}/databases/(default)/documents/settings/announcement?key=${encodeURIComponent(CONFIG.firebaseApiKey)}`;
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Announcement check failed (${res.status})`);
  const a = fromDoc(await res.json());
  return a.active && a.text ? { text: String(a.text).slice(0, 280), level: a.level === 'warning' ? 'warning' : 'info', updatedAt: a.updatedAt } : null;
}
