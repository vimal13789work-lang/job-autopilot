// Job insights read from the listing itself: work mode, experience asked, notice period, salary,
// freshness, duplicates and similar jobs. Pure functions.
const DAY = 864e5;

export function workMode(j) {
  const t = `${j?.title || ''} ${j?.location || ''} ${j?.description || ''}`.toLowerCase();
  if (/\bhybrid\b/.test(t)) return 'Hybrid';
  if (/\b(remote|work from home|wfh|work-from-home)\b/.test(t) && !/\bno remote\b|\bnot remote\b/.test(t)) return 'Remote';
  if (/\b(on-?site|work from office|wfo|in-office)\b/.test(t)) return 'On-site';
  return '';
}

// "3-5 years", "5+ years", "minimum 4 years", "2 to 6 yrs"
export function experienceAsked(text) {
  const t = String(text || '');
  let m = t.match(/(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*\+?\s*(?:years|yrs|year)/i);
  if (m && Number(m[1]) <= Number(m[2]) && Number(m[2]) <= 40) return { min: Number(m[1]), max: Number(m[2]) };
  m = t.match(/(?:minimum|min\.?|at least|atleast)\s*(?:of\s*)?(\d{1,2})\s*\+?\s*(?:years|yrs)/i) || t.match(/(\d{1,2})\s*\+\s*(?:years|yrs)/i);
  if (m && Number(m[1]) <= 40) return { min: Number(m[1]), max: null };
  return null;
}

export function experienceFit(asked, years) {
  if (!asked || years === null || years === undefined) return null;
  if (years < asked.min - 1) return { level: 'under', text: `Asks ${asked.min}${asked.max ? `–${asked.max}` : '+'} yrs, you have ${years}` };
  if (asked.max !== null && years > asked.max + 3) return { level: 'over', text: `Asks ${asked.min}–${asked.max} yrs; you may be senior for it` };
  return { level: 'fit', text: `Experience fits (${asked.min}${asked.max ? `–${asked.max}` : '+'} yrs)` };
}

export const wantsImmediate = (j) => /\bimmediate(ly)?\s*(joiner|joining|start)|\bjoin(ing)?\s*(within|in)\s*(15|7|10)\s*days|\bserving notice\b/i.test(`${j?.title || ''} ${j?.description || ''}`);

// Salary text to a yearly rupee range when it is clear ("₹12-18 LPA", "10 lakh", "₹80,000 per month")
export function salaryRange(text) {
  const t = String(text || '').replace(/,/g, '');
  let m = t.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*(?:lpa|lakhs?|lacs?|lac\b|l\b)/i);
  if (m) return { min: Number(m[1]) * 1e5, max: Number(m[2]) * 1e5 };
  m = t.match(/(\d+(?:\.\d+)?)\s*(?:lpa|lakhs?|lacs?)/i);
  if (m) return { min: Number(m[1]) * 1e5, max: Number(m[1]) * 1e5 };
  m = t.match(/(?:₹|rs\.?|inr)\s*(\d{4,7})\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*(\d{4,7})\s*(?:\/|per)\s*(?:month|mo)/i);
  if (m) return { min: Number(m[1]) * 12, max: Number(m[2]) * 12 };
  m = t.match(/(?:₹|rs\.?|inr)\s*(\d{5,8})\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*(\d{5,8})(?!\s*(?:\/|per)\s*month)/i);
  if (m && Number(m[1]) >= 100000) return { min: Number(m[1]), max: Number(m[2]) };
  return null;
}

export function postedAgo(j, now = Date.now()) {
  const t = Date.parse(j?.postedAtIso || j?.postedAt || j?.foundAt || '');
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / DAY));
}

const norm = (s) => String(s || '').toLowerCase().replace(/\b(sr|senior|jr|junior|lead|ii|iii|i)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const dupKey = (j) => `${norm(j?.title)}|${norm(j?.company)}`;

// Ids of jobs that repeat an earlier job with the same title and company (often posted on several sites)
export function duplicateIds(list) {
  const seen = new Map(); const dups = new Set();
  for (const j of [...list].sort((a, b) => Date.parse(a.foundAt || 0) - Date.parse(b.foundAt || 0))) {
    const k = dupKey(j);
    if (!norm(j.title) || !norm(j.company)) continue;
    if (seen.has(k)) dups.add(j.id); else seen.set(k, j.id);
  }
  return dups;
}

export function similarJobs(job, list, n = 4) {
  const GENERIC = new Set(['developer', 'engineer', 'manager', 'analyst', 'executive', 'associate', 'specialist', 'consultant', 'software', 'and', 'the']);
  const words = new Set(norm(job.title).split(' ').filter((w) => w.length > 2 && !GENERIC.has(w)));
  const skills = new Set(job.matched || []);
  return list.filter((j) => j.id !== job.id && !['dismissed', 'rejected'].includes(j.status))
    .map((j) => ({ j, s: norm(j.title).split(' ').filter((w) => words.has(w)).length * 2 + (j.matched || []).filter((x) => skills.has(x)).length }))
    .filter((x) => x.s >= 2).sort((a, b) => b.s - a.s || (b.j.score || 0) - (a.j.score || 0)).slice(0, n).map((x) => x.j);
}

// Week-on-week numbers for the home page
export function weekReport(list, now = Date.now()) {
  const inWeek = (iso, w) => { const t = Date.parse(iso || ''); return Number.isFinite(t) && t <= now - w * 7 * DAY && t > now - (w + 1) * 7 * DAY; };
  const count = (field, w) => list.filter((j) => inWeek(j[field], w)).length;
  return ['foundAt', 'appliedAt', 'interviewAt'].map((f) => ({ field: f, now: count(f, 0), before: count(f, 1) }));
}

// Split a description into plain and highlighted parts for the skills the user has
export function highlightParts(text, terms) {
  const t = String(text || '');
  const list = [...new Set(terms.filter((x) => x && x.length > 1))].sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!list.length) return [{ text: t, hit: false }];
  const re = new RegExp(`(?<![\\w#+.])(${list.join('|')})(?![\\w#+])`, 'gi');
  const out = []; let last = 0;
  for (const m of t.matchAll(re)) { if (m.index > last) out.push({ text: t.slice(last, m.index), hit: false }); out.push({ text: m[0], hit: true }); last = m.index + m[0].length; }
  if (last < t.length) out.push({ text: t.slice(last), hit: false });
  return out;
}
