// Automatic helpers: in-hand salary, auto-archive, saved searches, today's practice questions.
// Pure functions (no DOM), shared by the web app and the tests.
const DAY = 86400000;

// ---------- In-hand salary (India, new tax regime, FY 2025-26 onwards) ----------
// An estimate only: assumes basic = 50% of fixed pay, PF at 12% of basic (employer share inside CTC),
// standard deduction ₹75,000, the ₹12 lakh rebate with marginal relief, surcharge and 4% cess.
const SLABS = [[400000, 0], [800000, 0.05], [1200000, 0.10], [1600000, 0.15], [2000000, 0.20], [2400000, 0.25], [Infinity, 0.30]];
export const STANDARD_DEDUCTION = 75000;

export function incomeTax(taxable) {
  const t = Math.max(0, Number(taxable) || 0);
  let tax = 0, prev = 0;
  for (const [upto, rate] of SLABS) {
    if (t > prev) tax += (Math.min(t, upto) - prev) * rate;
    prev = upto;
  }
  if (t <= 1200000) tax = 0; else tax = Math.min(tax, t - 1200000); // rebate u/s 87A + marginal relief
  const sur = t > 20000000 ? 0.25 : t > 10000000 ? 0.15 : t > 5000000 ? 0.10 : 0;
  tax *= 1 + sur;
  return Math.round(tax * 1.04);
}

export function inHand(fixedCtc, { basicPct = 0.5, pfInCtc = true, profTax = 0 } = {}) {
  const ctc = Math.max(0, Number(fixedCtc) || 0);
  if (!ctc) return null;
  const pf = Math.round(ctc * basicPct * 0.12);
  const gross = pfInCtc ? ctc - pf : ctc;
  const tax = incomeTax(gross - STANDARD_DEDUCTION);
  const yearly = Math.max(0, gross - pf - tax - profTax);
  return { gross, pf, tax, yearly, monthly: Math.round(yearly / 12) };
}

// ---------- Auto-archive ----------
// Closed, dismissed and low-match jobs move to the archive after `days`; untouched new jobs after days + 15.
export function archiveDue(job, days = 30, now = Date.now()) {
  if (!job || job.archived || !days) return false;
  const since = (iso) => (iso ? (now - Date.parse(iso)) / DAY : 0);
  if (['dismissed', 'rejected', 'low_match'].includes(job.status)) return since(job.statusAt || job.foundAt) >= days;
  if (job.status === 'new') return since(job.foundAt) >= days + 15;
  return false;
}

// ---------- Saved searches ----------
export function savedSearch(q, now = new Date()) {
  const text = String(q || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!text) return null;
  return { id: `s${now.getTime().toString(36)}`, q: text, seenAt: now.toISOString() };
}
// How many jobs found after the search was last opened match it. `match` is the app's text search.
export function savedHits(s, list, match) {
  const fresh = list.filter((j) => !j.archived && Date.parse(j.foundAt || 0) > Date.parse(s.seenAt || 0));
  return match(fresh, s.q).length;
}

// ---------- Today's practice questions ----------
// The same five questions all day, a new set every day, unpractised questions first.
function seeded(str) {
  let a = 0;
  for (const c of String(str)) a = (Math.imul(a ^ c.charCodeAt(0), 2654435761) + 1) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function dailyQuestions(groups, skills, practised = {}, day = '', n = 5, key = (s, q) => `${s}::${q}`) {
  const use = skills.filter((s) => groups[s]?.length);
  const pool = (use.length ? use : Object.keys(groups)).flatMap((s) => (groups[s] || []).map(([q, hint]) => ({ skill: s, q, hint, done: Boolean(practised[key(s, q)]) })));
  const rnd = seeded(day);
  return pool.map((x) => ({ x, k: rnd() + (x.done ? 1 : 0) })).sort((a, b) => a.k - b.k).slice(0, n).map((y) => y.x);
}
