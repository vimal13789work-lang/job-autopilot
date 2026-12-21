// Helpers for: ghost jobs, apply-early alerts, the salary ask, referral searches, CV version results,
// and "Save this job" (bookmark button and phone Share). Pure functions, shared by the app and tests.
import { companyKey } from './company.js';

const DAY = 864e5;
const t = (v) => { const x = Date.parse(v || ''); return Number.isFinite(x) ? x : null; };

// ---------- Ghost jobs ----------
// A job that keeps being reposted for weeks, or whose listing is very old, is often not really hiring.
export function ghostInfo(job, now = Date.now()) {
  const posted = t(job.postedAt);
  const found = t(job.foundAt);
  const seen = t(job.lastSeenAt);
  if (posted && now - posted > 45 * DAY) return { ghost: true, why: `Posted ${Math.round((now - posted) / DAY)} days ago and still listed` };
  if (found && seen && seen - found > 30 * DAY && now - seen < 4 * DAY) return { ghost: true, why: `Still being reposted ${Math.round((seen - found) / DAY)} days after you first saw it` };
  if ((job.repostCount || 0) >= 4 && found && now - found > 21 * DAY) return { ghost: true, why: `Reposted ${job.repostCount} times in ${Math.round((now - found) / DAY)} days` };
  return { ghost: false, why: '' };
}

// ---------- Apply early ----------
// Posted in the last 24 hours (or found then, when the site gives no date) and a strong CV match
export function applyEarly(job, minScore = 70, now = Date.now()) {
  if (!['new', 'shortlisted'].includes(job.status) || job.archived) return false;
  if ((job.score || 0) < minScore) return false;
  const when = t(job.postedAt) ?? t(job.foundAt);
  return when !== null && now - when <= DAY;
}

// ---------- Salary ask ----------
// What to say when asked "expected CTC?": a range from real listings at your level and your current pay.
export function salaryAsk({ years = null, currentCtc = 0, expectedCtc = 0, market = null, companyPay = null } = {}) {
  const L = (n) => Math.round(n / 1e4) / 10; // lakh with one decimal
  const mid = (st) => (st ? (st.min + st.max) / 2 : null);
  const marketMid = mid(companyPay) || mid(market);
  const hike = currentCtc > 0 ? currentCtc * (years >= 8 ? 1.35 : 1.3) : 0;
  let low = Math.max(hike, marketMid ? marketMid * 0.95 : 0, expectedCtc > 0 ? expectedCtc * 0.95 : 0);
  if (!low) return null;
  let high = Math.max(low * 1.15, marketMid ? (companyPay || market).max : 0, expectedCtc || 0);
  if (high > low * 1.4) high = low * 1.4;
  low = Math.round(low / 5e4) * 5e4;
  high = Math.round(high / 5e4) * 5e4;
  const basis = [
    currentCtc > 0 && `about ${years >= 8 ? 35 : 30}% over your current ₹${L(currentCtc)} lakh`,
    companyPay ? `this company's listings (₹${L(companyPay.min)}–${L(companyPay.max)} lakh)` : market ? `similar jobs at your level (₹${L(market.min)}–${L(market.max)} lakh)` : null,
  ].filter(Boolean);
  return {
    low, high,
    text: `Ask for ₹${L(low)}–${L(high)} lakh a year`,
    basis: basis.length ? `Based on ${basis.join(' and ')}.` : '',
    script: [
      `"Based on my ${years ? `${years} years of ` : ''}experience and the market for this role, I am looking for ₹${L(low)} to ${L(high)} lakh per annum."`,
      '"I am flexible for the right role; could you share the budget you have in mind for this position?"',
      currentCtc > 0 ? `"My current CTC is ₹${L(currentCtc)} lakh, so I am looking for a hike in this range."` : '"I would like to understand the full structure (fixed, variable, benefits) before we close the number."',
    ],
  };
}

// ---------- Referrals ----------
const INSTITUTION = /\b([A-Z][\w.&'-]*(?:\s+(?:of|and|&|[A-Z][\w.&'-]*))*\s+(?:University|College|Institute|Vidyapeeth|Vishwavidyalaya)(?:\s+of\s+[A-Z][\w.&'-]*(?:\s+[A-Z][\w.&'-]*)*)?|IIT\s*[A-Z][a-z]+|NIT\s*[A-Z][a-z]+|IIIT\s*[A-Z][a-z]+|BITS\s*[A-Z][a-z]+|AKTU|VTU|IIM\s*[A-Z][a-z]+|Amity\s+University|Manipal[\w ]*|Anna University|Delhi University|DU|IP University|GGSIPU|Uttarakhand Technical University|UTU)\b/g;
export function institutions(lines = []) {
  const out = [];
  for (const l of lines) for (const m of String(l).matchAll(INSTITUTION)) { const n = m[0].trim(); if (n.length >= 2 && !out.includes(n)) out.push(n); }
  return out.slice(0, 3);
}

export function referralLinks(job, { colleges = [], pastCompanies = [] } = {}) {
  const c = String(job?.company || '').trim();
  if (!c) return [];
  const people = (q) => `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: q })}`;
  const out = [];
  for (const col of colleges.slice(0, 2)) out.push({ label: `${col} alumni at ${c}`, url: people(`${c} ${col}`) });
  for (const p of pastCompanies.filter((x) => companyKey(x) && companyKey(x) !== companyKey(c)).slice(0, 2)) out.push({ label: `Ex-${p} people at ${c}`, url: people(`${c} ${p}`) });
  return out;
}

// ---------- CV versions ----------
// Which CV went to which job, and how each CV did: replies (interview, offer or rejection) and interviews.
export function cvVersionStats(list) {
  const by = new Map();
  for (const j of list) {
    if (!j.cvUsed || !['applied', 'interview', 'offer', 'rejected'].includes(j.status)) continue;
    const s = by.get(j.cvUsed) || { name: j.cvUsed, sent: 0, replies: 0, interviews: 0 };
    s.sent++;
    if (['interview', 'offer', 'rejected'].includes(j.status) || j.repliedAt) s.replies++;
    if (['interview', 'offer'].includes(j.status) || j.interviewAt) s.interviews++;
    by.set(j.cvUsed, s);
  }
  return [...by.values()].map((s) => ({ ...s, interviewRate: s.sent ? Math.round((s.interviews / s.sent) * 100) : 0 }))
    .sort((a, b) => b.interviewRate - a.interviewRate || b.sent - a.sent);
}
// The CV a just-applied job most likely used: one tailored for it, else the last one downloaded in 7 days
export function cvForApply(job, lastDownload, now = Date.now()) {
  if (!lastDownload) return null;
  if (lastDownload.jobId && lastDownload.jobId === job.id) return lastDownload.name;
  if (!lastDownload.jobId && now - (t(lastDownload.at) || 0) <= 7 * DAY) return lastDownload.name;
  return null;
}

// ---------- Save this job ----------
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export function savedJobFromParams(p) {
  let url = '';
  try { const u = new URL(String(p.get('u') || p.get('url') || '')); if (['https:', 'http:'].includes(u.protocol)) url = u.href; } catch { /* no link */ }
  // Android "Share" often puts the link inside the text
  if (!url) { const m = String(p.get('text') || p.get('d') || '').match(/https?:\/\/\S+/); if (m) { try { url = new URL(m[0]).href; } catch { /* ignore */ } } }
  let title = clean(p.get('t') || p.get('title'), 200);
  let company = clean(p.get('c'), 120);
  // "Senior .NET Developer - Acme Ltd | Naukri.com" → title and company
  const parts = title.split(/\s+[|–—-]\s+/);
  if (!company && parts.length >= 2) { title = parts[0]; company = /naukri|linkedin|indeed|glassdoor|careers?|jobs?/i.test(parts[1]) ? '' : parts[1]; }
  title = title.replace(/^(job|jobs|hiring|opening)\s*[:-]\s*/i, '').replace(/\s*\b(job|jobs)\s+in\s+.*$/i, '');
  const description = String(p.get('d') || p.get('text') || '').replace(/https?:\/\/\S+/g, ' ').slice(0, 12000).trim();
  if (!title && !url) return null;
  let host = '';
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* none */ }
  const publisher = /naukri/.test(host) ? 'Naukri' : /linkedin/.test(host) ? 'LinkedIn' : /indeed/.test(host) ? 'Indeed' : /glassdoor/.test(host) ? 'Glassdoor' : 'Saved';
  let hash = 7; for (const ch of url || title) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return { sourceId: `saved:${hash}`, title: title || 'Saved job', company, location: clean(p.get('l'), 120), url, description, publisher, postedAt: null, salary: null };
}

// The "Save this job" bookmark: reads the page you are on and opens Job Autopilot with it.
export function bookmarkletCode(origin) {
  const js = `(()=>{const q=(s)=>{const e=document.querySelector(s);return e?e.innerText.trim():''};`
    + `const m=(n)=>{const e=document.querySelector('meta[property="'+n+'"],meta[name="'+n+'"]');return e?e.content:''};`
    + `const t=q('h1')||m('og:title')||document.title;`
    + `const c=q('[class*=comp-name],[class*=company-name],[class*=companyName],[data-company],.topcard__org-name-link,.job-details-jobs-unified-top-card__company-name')||m('og:site_name');`
    + `const l=q('[class*=location],[class*=Location]');`
    + `const sel=String(getSelection()).trim();`
    + `const d=sel||q('[class*=job-desc],[class*=jobDesc],[class*=description],[class*=Description],article,main')||document.body.innerText;`
    + `const p=new URLSearchParams({u:location.href,t:t.slice(0,200),c:c.slice(0,120),l:l.slice(0,120),d:d.slice(0,6000)});`
    + `window.open('${origin}/#add?'+p.toString(),'_blank');})();`;
  return `javascript:${encodeURIComponent(js)}`;
}
