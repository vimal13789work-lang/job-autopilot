// Checks the user's subscription in Firestore. Only a hash of the email is ever sent.
import { CONFIG } from './config.js';
import { emailHash, parseLicenseDoc, licenseUrl, isEmail, normalizeEmail } from './core/license.js';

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
