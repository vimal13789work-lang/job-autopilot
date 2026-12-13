// Checks the user's subscription in Firestore. Only a hash of the email is ever sent.
import { CONFIG } from './config.js';
import { emailHash, parseLicenseDoc, licenseUrl, isEmail, normalizeEmail } from './core/license.js';
import { toFields, isUtr, isUpiId } from './core/admin.js';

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
  const e = normalizeEmail(email);
  const root = `projects/${CONFIG.firebaseProjectId}/databases/(default)/documents`;
  const body = { writes: [{
    update: { name: `${root}/payments/${await emailHash(e)}`, fields: toFields({ email: e, utr: String(utr).trim(), payerUpi: String(payerUpi || '').trim().toLowerCase(), amount: CONFIG.priceInr, days: CONFIG.planDays, status: 'pending' }) },
    updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
  }] };
  let res;
  try {
    res = await fetch(`https://firestore.googleapis.com/v1/${root}:commit?key=${encodeURIComponent(CONFIG.firebaseApiKey)}`, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch { throw new Error('Could not send. Check your connection and try again.'); }
  if (!res.ok) throw new Error(`Could not send (${res.status}). Please try again or contact support.`);
  return { email: e };
}
