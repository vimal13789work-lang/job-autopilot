// Subscription logic (pure functions, tested in Node).
// A licence lives in Firestore at licenses/{sha256("job-autopilot:" + email)} and holds only
// { plan, expiresAt }: no email, name or phone, so the database stores no personal data.
const DAY = 86400000;

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isEmail(email) {
  return /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

export async function emailHash(email) {
  const data = new TextEncoder().encode(`job-autopilot:${normalizeEmail(email)}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Firestore REST document -> { plan, expiresAt } (or null if malformed)
export function parseLicenseDoc(doc) {
  const f = doc?.fields || {};
  const expiresAt = f.expiresAt?.timestampValue || f.expiresAt?.stringValue;
  if (!expiresAt || Number.isNaN(Date.parse(expiresAt))) return null;
  return { plan: f.plan?.stringValue || 'monthly', expiresAt: new Date(expiresAt).toISOString() };
}

// What the user may do right now.
// mode: 'free' (licensing off) | 'trial' | 'active' | 'expired'
export function licenseStatus({ license, trialStartedAt }, config, now = Date.now()) {
  if (!config.licensingEnabled) return { mode: 'free', canSearch: true };
  if (license?.expiresAt && Date.parse(license.expiresAt) > now) {
    return { mode: 'active', canSearch: true, expiresAt: license.expiresAt, daysLeft: Math.ceil((Date.parse(license.expiresAt) - now) / DAY) };
  }
  const start = trialStartedAt ? Date.parse(trialStartedAt) : now;
  const trialEnd = start + config.trialDays * DAY;
  if (now < trialEnd) return { mode: 'trial', canSearch: true, expiresAt: new Date(trialEnd).toISOString(), daysLeft: Math.ceil((trialEnd - now) / DAY) };
  return { mode: 'expired', canSearch: false, expiredAt: license?.expiresAt || new Date(trialEnd).toISOString() };
}

// UPI deep link: opens GPay/PhonePe/Paytm on phones with the amount and note filled in
export function upiLink({ upiId, payeeName, amount, note }) {
  const p = new URLSearchParams({ pa: upiId, pn: payeeName, am: String(amount), cu: 'INR', tn: note });
  return `upi://pay?${p.toString()}`;
}

export function licenseUrl(projectId, apiKey, hash) {
  if (!/^[a-z0-9-]{4,40}$/.test(projectId) || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid licence settings');
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/licenses/${hash}?key=${encodeURIComponent(apiKey)}`;
}
