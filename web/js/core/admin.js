// Admin logic shared by the admin page and the payment form (pure functions, tested in Node).
//
// Firestore layout (see firebase/firestore.rules):
//   licenses/{hash}   { plan, expiresAt, updatedAt }                     public get by hash, admin write
//   grants/{id}       { email, plan, source, amount, payerUpi, utr, note,
//                       expiresAt, grantedAt, grantedBy }                admin only, append-only history
//   payments/{hash}   { email, utr, payerUpi, amount, days, status,
//                       createdAt, handledAt, handledBy }                customer creates, admin reads/handles
//   admins/{email}    { addedAt }                                       owner manages
const DAY = 86400000;

export const LIFETIME_END = '2099-12-31T23:59:59.000Z';

export const PLANS = [
  { code: '1m', label: '1 month', months: 1 },
  { code: '2m', label: '2 months', months: 2 },
  { code: '3m', label: '3 months', months: 3 },
  { code: '6m', label: '6 months', months: 6 },
  { code: '12m', label: '1 year', months: 12 },
  { code: 'lifetime', label: 'Lifetime', months: null },
];

export const SOURCES = [
  { code: 'upi', label: 'Paid by UPI' },
  { code: 'other', label: 'Paid another way' },
  { code: 'free', label: 'Free (family, friends, promotion)' },
];

export const planLabel = (code) => PLANS.find((p) => p.code === code)?.label || ({ revoked: 'Ended', paused: 'Paused' }[code]) || code || '';
export const sourceLabel = (code) => SOURCES.find((s) => s.code === code)?.label || ({ revoke: 'Ended by admin', pause: 'Paused by admin', resume: 'Resumed', coupon: 'Coupon' }[code]) || code || '';

// Coupon codes: upper-case letters, digits and dashes
export const normalizeCoupon = (s) => String(s || '').trim().toUpperCase();
export const isCouponCode = (s) => /^[A-Z0-9-]{3,20}$/.test(normalizeCoupon(s));
export function couponState(c, now = Date.now()) {
  if (!c) return 'missing';
  if (!c.active) return 'off';
  if (Date.parse(c.expiresAt) <= now) return 'expired';
  if ((c.uses || 0) >= c.maxUses) return 'used up';
  return 'valid';
}
// Remaining whole days of an active plan (for pausing)
export const daysLeft = (iso, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY));

// Plan that matches a number of days asked for in a payment request
export function planForDays(days) {
  const m = Math.max(1, Math.round((Number(days) || 30) / 30));
  return (PLANS.find((p) => p.months === m) || PLANS[0]).code;
}

// New expiry: added on top of an active plan (so renewing early loses nothing), else from now.
export function newExpiry(currentIso, planCode, now = Date.now()) {
  const plan = PLANS.find((p) => p.code === planCode);
  if (!plan) throw new Error('Choose a plan');
  if (!plan.months) return LIFETIME_END;
  const cur = currentIso ? Date.parse(currentIso) : NaN;
  const base = new Date(Number.isFinite(cur) && cur > now ? cur : now);
  const day = base.getUTCDate();
  base.setUTCDate(1);
  base.setUTCMonth(base.getUTCMonth() + plan.months);
  const lastDay = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  base.setUTCDate(Math.min(day, lastDay)); // 31 Jan + 1 month = 28/29 Feb
  return base.toISOString();
}

export const isUtr = (s) => /^\d{12}$/.test(String(s || '').trim());
export const isUpiId = (s) => /^[a-z0-9._-]{2,64}@[a-z][a-z0-9.-]{1,40}$/i.test(String(s || '').trim());

// ---------- Firestore REST value encoding ----------
export function toFields(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === '') continue;
    if (v instanceof Date) out[k] = { timestampValue: v.toISOString() };
    else if (typeof v === 'number') out[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    else if (typeof v === 'boolean') out[k] = { booleanValue: v };
    else if (v === null) out[k] = { nullValue: null };
    else out[k] = { stringValue: String(v) };
  }
  return out;
}

export function fromDoc(doc) {
  const o = { id: decodeURIComponent(String(doc?.name || '').split('/').pop()) };
  for (const [k, v] of Object.entries(doc?.fields || {})) {
    if ('stringValue' in v) o[k] = v.stringValue;
    else if ('integerValue' in v) o[k] = Number(v.integerValue);
    else if ('doubleValue' in v) o[k] = v.doubleValue;
    else if ('booleanValue' in v) o[k] = v.booleanValue;
    else if ('timestampValue' in v) o[k] = new Date(v.timestampValue).toISOString();
    else o[k] = null;
  }
  return o;
}

// Reads the claims of a Firebase ID token for display only. The security rules check the real token.
export function tokenClaims(idToken) {
  try {
    const part = String(idToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
  } catch { return {}; }
}

// ---------- Reporting ----------
// One row per customer from the grant history: current plan, totals and the latest payment details.
export function summarize(grants, now = Date.now()) {
  const byEmail = new Map();
  const sorted = [...grants].sort((a, b) => Date.parse(a.grantedAt) - Date.parse(b.grantedAt));
  for (const g of sorted) {
    const s = byEmail.get(g.email) || { email: g.email, totalPaid: 0, grants: 0, firstAt: g.grantedAt };
    s.grants += 1;
    s.totalPaid += g.amount || 0;
    s.plan = g.plan;
    s.pausedDays = g.plan === 'paused' ? g.pausedDays : undefined;
    if (g.plan !== 'paused' && g.plan !== 'revoked') s.lastPlan = g.plan;
    s.source = g.source;
    s.expiresAt = g.expiresAt;
    s.lastAt = g.grantedAt;
    if (g.payerUpi) s.payerUpi = g.payerUpi;
    if (g.amount > 0) { s.lastPaidAt = g.grantedAt; s.lastAmount = g.amount; }
    byEmail.set(g.email, s);
  }
  const rows = [...byEmail.values()].map((s) => ({ ...s, active: !['revoked', 'paused'].includes(s.plan) && Date.parse(s.expiresAt) > now }));
  rows.sort((a, b) => Number(b.active) - Number(a.active) || Date.parse(b.lastAt) - Date.parse(a.lastAt));
  const monthStart = new Date(now); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const paid = grants.filter((g) => g.amount > 0);
  return {
    rows,
    stats: {
      active: rows.filter((r) => r.active).length,
      activeFree: rows.filter((r) => r.active && r.source === 'free').length,
      customers: rows.length,
      revenue: paid.reduce((n, g) => n + g.amount, 0),
      revenueThisMonth: paid.filter((g) => Date.parse(g.grantedAt) >= monthStart.getTime()).reduce((n, g) => n + g.amount, 0),
      expiringSoon: rows.filter((r) => r.active && Date.parse(r.expiresAt) - now < 5 * DAY).length,
    },
  };
}

// A transaction ID that was already used for an earlier grant (likely a duplicate request)
export const usedCoupon = (grants, email, code) => grants.some((g) => g.email === email && g.coupon === code);

export function usedUtr(grants, utr) {
  return !!utr && grants.some((g) => g.utr === utr);
}
