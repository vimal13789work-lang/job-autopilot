// Job facts at a glance: a short summary of a listing (must-haves, nice-to-haves, work mode,
// experience, notice, pay, warnings), notice-period fit, the form-autofill bookmark, the interview
// prep pack timing and layoff-news parsing. Pure functions, shared by the app and tests.
import { findSkills } from './skills.js';
import { experienceAsked, experienceFit, workMode } from './jobplus.js';
import { redFlags } from './company.js';

// ---------- Notice period ----------
// The longest notice the listing accepts, in days (0 = immediate joiners), or null when it does not say
export function noticeWanted(job) {
  const t = `${job?.title || ''}\n${job?.description || ''}`;
  if (/\bimmediate(ly)?\s*(joiners?|joining|start|available)|\bserving notice\b/i.test(t)) {
    const m = t.match(/(?:within|upto|up to|max(?:imum)?|less than|not more than|<=?)\s*(\d{1,3})\s*days/i);
    return m ? Number(m[1]) : 0;
  }
  let m = t.match(/notice\s*(?:period)?\s*(?:of|:)?\s*(?:upto|up to|max(?:imum)?|less than|not more than|within|<=?)\s*(\d{1,3})\s*(days|months?)/i)
    || t.match(/join(?:ing)?\s*(?:within|in)\s*(\d{1,3})\s*(days|months?)/i)
    || t.match(/(\d{1,3})\s*(days|months?)\s*(?:notice|or less notice)/i);
  if (!m) return null;
  const n = Number(m[1]) * (/month/i.test(m[2]) ? 30 : 1);
  return n > 0 && n <= 180 ? n : null;
}
export function noticeFit(job, myDays) {
  const want = noticeWanted(job);
  if (want === null || myDays === null || myDays === undefined || myDays === '') return null;
  const mine = Number(myDays);
  if (!Number.isFinite(mine)) return null;
  const label = want === 0 ? 'immediate joiners' : `notice up to ${want} days`;
  return mine <= Math.max(want, 0) || (want > 0 && mine <= want + 5)
    ? { level: 'fit', text: `Wants ${label}; yours (${mine === 0 ? 'immediate' : `${mine} days`}) fits` }
    : { level: 'mismatch', text: `Wants ${label}; yours is ${mine} days` };
}

// ---------- Short summary ----------
const NICE = /(good|nice)\s*to\s*have|preferred|plus|bonus|added advantage|desirable|optional/i;
function niceSection(text) {
  const lines = String(text || '').split(/\r?\n|(?<=[.;])\s+/);
  const out = [];
  let inNice = false;
  for (const l of lines) {
    if (NICE.test(l)) { inNice = true; out.push(l); continue; }
    if (inNice && /^(responsibilit|what you|about|requirements|must|qualif|role|benefits)/i.test(l.trim())) inNice = false;
    if (inNice) out.push(l);
  }
  return out.join(' ');
}
export function jobSummary(job, { years = null, noticeDays = null, mySkills = [] } = {}) {
  const desc = String(job?.description || '');
  const all = findSkills(`${job?.title || ''}\n${desc}`);
  const nice = findSkills(niceSection(desc)).filter((s) => all.includes(s));
  const must = all.filter((s) => !nice.includes(s));
  const have = new Set(mySkills);
  const asked = experienceAsked(job?.experience || '') || experienceAsked(desc);
  const fit = experienceFit(asked, years);
  const nfit = noticeFit(job, noticeDays);
  const mode = workMode(job);
  const flags = redFlags(job).map((f) => f.text);
  const lines = [];
  if (must.length) lines.push({ k: 'Must have', v: must.slice(0, 10).map((s) => (have.has(s) ? `✓ ${s}` : `✗ ${s}`)).join(', ') });
  if (nice.length) lines.push({ k: 'Good to have', v: nice.slice(0, 8).join(', ') });
  lines.push({ k: 'Work', v: [mode || 'Mode not stated', job?.location].filter(Boolean).join(' · ') });
  if (asked) lines.push({ k: 'Experience', v: `${asked.min}${asked.max ? `–${asked.max}` : '+'} years${fit ? ` (${fit.level === 'fit' ? 'fits you' : fit.level === 'under' ? 'more than you have' : 'you may be senior for it'})` : ''}` });
  if (nfit) lines.push({ k: 'Notice', v: nfit.text });
  if (job?.salary) lines.push({ k: 'Pay', v: job.salary });
  if (flags.length) lines.push({ k: 'Watch out', v: flags.slice(0, 3).join('; ') });
  return { lines, must, nice, mode, fit, notice: nfit, flags };
}

// ---------- Form autofill bookmark ----------
// A bookmark that fills the common fields of an application form on any site with the user's saved
// answers. It never submits. The values live only inside the bookmark on the user's own browser.
export function autofillValues(profile = {}, answers = {}) {
  const [first, ...rest] = String(profile.name || '').trim().split(/\s+/);
  return {
    first: first || '', last: rest.join(' '), full: String(profile.name || '').trim(),
    email: profile.email || '', phone: String(answers.phone || profile.phone || '').replace(/[^\d+]/g, ''),
    city: profile.city || '', linkedin: answers.linkedin || profile.linkedin || '', site: answers.portfolio || profile.github || '',
    years: answers.totalYears ?? profile.totalYears ?? '', notice: answers.noticePeriodDays ?? profile.noticePeriodDays ?? '',
    ctc: answers.currentCtc || '', ectc: answers.expectedCtc || '', title: profile.titles?.[0] || '',
  };
}
export function autofillBookmarklet(v) {
  const data = JSON.stringify(v).replace(/</g, '\\u003c');
  const js = `(()=>{const V=${data};`
    + `const R=[[/first.?name|given.?name|fname/i,'first'],[/last.?name|sur.?name|family.?name|lname/i,'last'],[/full.?name|^name$|your.?name|candidate.?name/i,'full'],`
    + `[/e-?mail/i,'email'],[/phone|mobile|contact.?(no|number)|tel/i,'phone'],[/city|current.?location|location/i,'city'],[/linkedin/i,'linkedin'],[/portfolio|website|github|personal.?site/i,'site'],`
    + `[/total.?(exp|experience)|years.?of.?exp|experience.?\\(?years|work.?experience/i,'years'],[/notice/i,'notice'],[/expected.?(ctc|salary|compensation)|ectc/i,'ectc'],[/current.?(ctc|salary|compensation)|\\bctc\\b/i,'ctc'],[/current.?(title|designation|role)|job.?title|designation/i,'title']];`
    + `const lab=(e)=>{let t=[e.name,e.id,e.placeholder,e.getAttribute('aria-label'),e.getAttribute('autocomplete'),e.getAttribute('data-automation-id')].join(' ');`
    + `if(e.id){const l=document.querySelector('label[for="'+CSS.escape(e.id)+'"]');if(l)t+=' '+l.innerText}const p=e.closest('label');if(p)t+=' '+p.innerText;return t};`
    + `const set=(e,val)=>{const pr=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;const d=Object.getOwnPropertyDescriptor(pr,'value');d.set.call(e,val);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};`
    + `let n=0;document.querySelectorAll('input:not([type=hidden]):not([type=password]):not([type=file]):not([type=checkbox]):not([type=radio]),textarea').forEach((e)=>{if(e.value||e.disabled||e.readOnly)return;const t=lab(e);for(const[re,k]of R){if(re.test(t)&&V[k]!==''&&V[k]!==null){set(e,String(V[k]));e.style.outline='2px solid #22c55e';n++;break}}});`
    + `alert(n?('Job Autopilot filled '+n+' field(s). Check them, then submit yourself.'):'Job Autopilot found no empty fields it knows on this page.')})();`;
  return `javascript:${encodeURIComponent(js)}`;
}

// ---------- Interview prep pack ----------
// Remind once, the day before: between 30 and 6 hours before the interview
export function prepPackDue(job, now = Date.now()) {
  const at = Date.parse(job?.interviewAt || '');
  if (!Number.isFinite(at) || job.prepPackSentFor === job.interviewAt) return false;
  const h = (at - now) / 36e5;
  return h <= 30 && h >= 6;
}

// ---------- Layoff news (GDELT) ----------
export function parseLayoffNews(json, company, now = Date.now()) {
  const key = String(company || '').toLowerCase().replace(/\b(pvt|private|ltd|limited|inc|technologies|technology|solutions|services|india)\b/g, '').replace(/[^a-z0-9 ]/g, ' ').trim().split(/\s+/)[0] || '';
  const out = [];
  for (const a of json?.articles || []) {
    const title = String(a.title || '').replace(/\s+/g, ' ').trim();
    if (!title || !key || !title.toLowerCase().includes(key) || !/layoffs?|lays? off|laid off|laying off|job cuts|cut\s+\d+[,\d]*\s*(jobs|employees|staff)|retrench|downsiz/i.test(title)) continue;
    let url = '';
    try { const u = new URL(a.url); if (/^https?:$/.test(u.protocol)) url = u.href; } catch { /* skip */ }
    const d = String(a.seendate || '').match(/^(\d{4})(\d{2})(\d{2})/);
    const when = d ? `${d[1]}-${d[2]}-${d[3]}` : null;
    if (when && now - Date.parse(when) > 190 * 864e5) continue;
    if (url && !out.some((x) => x.title === title)) out.push({ title: title.slice(0, 200), url, when, source: String(a.domain || '').slice(0, 80) });
  }
  return out.slice(0, 5);
}
