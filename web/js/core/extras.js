// Job tracker extras: hidden companies and words, ATS keyword check, calendar files, company
// research links, application funnel and stale listings. Pure functions, tested in Node.

const DAY = 86400000;
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const companyKey = (c) => norm(c).replace(/\b(pvt|private|ltd|limited|inc|llp|llc|corp|corporation|technologies|technology|solutions|services|india)\b|[^a-z0-9]/g, '');

// ---------- Hidden companies and words ----------
export function parseList(text, max = 50) {
  return [...new Set(String(text || '').split(/[\n,]/).map((x) => x.trim()).filter(Boolean).map((x) => x.slice(0, 60)))].slice(0, max);
}

// Why a job is hidden, or '' when it is not. Company names match loosely ("Acme Pvt Ltd" = "acme").
export function hiddenReason(job, { hiddenCompanies = [], excludeWords = [] } = {}) {
  const ck = companyKey(job.company);
  const c = ck && hiddenCompanies.find((x) => companyKey(x) && companyKey(x) === ck);
  if (c) return `company: ${c}`;
  const title = ` ${norm(job.title).replace(/[^a-z0-9+#.]+/g, ' ')} `;
  const w = excludeWords.find((x) => { const k = norm(x); return k && title.includes(` ${k} `); });
  return w ? `word: ${w}` : '';
}

// ---------- ATS keyword check ----------
const STOP = new Set(('a about above across after again against all also an and any are as at be because been before being below between both but by can '
  + 'could did do does doing down during each etc few for from further had has have having he her here hers him his how i if in into is it its itself just '
  + 'least less made make many may me more most must my no nor not now of off on once only or other our ours out over own per please same she should '
  + 'so some such than that the their them then there these they this those through to too under until up upon us very via was we well were what when '
  + 'where which while who whom why will with within without would you your yours job role candidate candidates team teams work working company '
  + 'experience years year looking strong good ability able skills skill knowledge required requirements responsibilities preferred plus '
  + 'including include etc using use new based ensure across understanding excellent opportunity apply position location salary india '
  + 'day days time full part high level key environment within best great help join').split(' '));

// Words and two-word phrases the description repeats that the CV does not contain (what ATS filters look for)
export function atsKeywords(description, cvText, { max = 10, min = 2 } = {}) {
  const words = norm(description).replace(/[^a-z0-9+#./ -]+/g, ' ').split(/[\s/]+/).map((w) => w.replace(/^[.-]+|[.-]+$/g, '')).filter(Boolean);
  const counts = new Map();
  const add = (k) => counts.set(k, (counts.get(k) || 0) + 1);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const ok = (x) => x.length > 2 && !STOP.has(x) && !/^\d+$/.test(x);
    if (ok(w)) add(w);
    const n = words[i + 1];
    if (n && ok(w) && ok(n)) add(`${w} ${n}`);
  }
  const cv = ` ${norm(cvText).replace(/[^a-z0-9+#.]+/g, ' ').replace(/\.(?=\s|$)/g, '')} `;
  const has = (k) => cv.includes(` ${k} `) || (k.endsWith('s') && cv.includes(` ${k.slice(0, -1)} `)) || cv.includes(` ${k}s `);
  const missing = [...counts].filter(([k, n]) => n >= min && !has(k)).sort((a, b) => b[1] - a[1] || b[0].split(' ').length - a[0].split(' ').length);
  const out = [];
  for (const [k, n] of missing) {
    if (out.some((o) => o.word.includes(k) || k.includes(o.word))) continue; // skip overlaps like "cloud" vs "cloud migration"
    out.push({ word: k, count: n });
    if (out.length >= max) break;
  }
  return out;
}

// ---------- Calendar (.ics) ----------
const icsDate = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/[;,]/g, (m) => `\\${m}`).replace(/\r?\n/g, '\\n');
const fold = (line) => { const out = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ` ${s.slice(74)}`; } out.push(s); return out.join('\r\n'); };

export function icsEvent({ uid, title, start, minutes = 60, description = '', location = '', url = '', alarmMinutes = 60 }, now = Date.now()) {
  const t = Date.parse(start);
  if (Number.isNaN(t)) throw new Error('Invalid date');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Job Autopilot//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${String(uid).replace(/[^\w.@-]/g, '')}@job-autopilot`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(t)}`, `DTEND:${icsDate(t + minutes * 60000)}`,
    `SUMMARY:${icsText(title)}`, description && `DESCRIPTION:${icsText(description)}`, location && `LOCATION:${icsText(location)}`,
    url && /^https:\/\//.test(url) && `URL:${url.replace(/[\r\n]/g, '')}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, `TRIGGER:-PT${Math.max(0, Math.round(alarmMinutes))}M`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

// ---------- Company research ----------
export function researchLinks(company) {
  const c = String(company || '').trim();
  if (!c) return [];
  const q = encodeURIComponent(c);
  return [
    ['AmbitionBox reviews and salaries', `https://www.ambitionbox.com/search?CompanyName=${q}`],
    ['Glassdoor reviews', `https://www.glassdoor.co.in/Search/results.htm?keyword=${q}`],
    ['LinkedIn company page', `https://www.linkedin.com/search/results/companies/?keywords=${q}`],
    ['People at the company (for referrals)', `https://www.linkedin.com/search/results/people/?keywords=${q}`],
    ['Latest news', `https://news.google.com/search?q=${q}`],
  ].map(([label, url]) => ({ label, url }));
}

// ---------- Application funnel ----------
const REPLIED = ['interview', 'offer', 'rejected'];
export function funnel(jobs) {
  const applied = jobs.filter((j) => j.appliedAt);
  const interviews = jobs.filter((j) => j.interviewAt || ['interview', 'offer'].includes(j.status));
  const offers = jobs.filter((j) => j.status === 'offer');
  const replied = applied.filter((j) => REPLIED.includes(j.status) || j.interviewAt);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const steps = [
    { label: 'Found', n: jobs.filter((j) => j.status !== 'low_match').length },
    { label: 'Approved', n: jobs.filter((j) => j.appliedAt || ['shortlisted', 'applied', 'interview', 'offer'].includes(j.status)).length },
    { label: 'Applied', n: applied.length },
    { label: 'Interview', n: interviews.length },
    { label: 'Offer', n: offers.length },
  ];
  const bySource = new Map();
  for (const j of applied) {
    const s = j.publisher || (String(j.id).startsWith('m') ? 'Added by you' : 'Other');
    const v = bySource.get(s) || { source: s, applied: 0, interviews: 0 };
    v.applied++; if (j.interviewAt || ['interview', 'offer'].includes(j.status)) v.interviews++;
    bySource.set(s, v);
  }
  const sources = [...bySource.values()].map((v) => ({ ...v, rate: pct(v.interviews, v.applied) })).sort((a, b) => b.rate - a.rate || b.applied - a.applied);
  return { steps, responseRate: pct(replied.length, applied.length), interviewRate: pct(interviews.filter((j) => j.appliedAt).length, applied.length), sources };
}

// ---------- Old listings ----------
export function staleDays(job, days = 14, now = Date.now()) {
  if (!['new', 'shortlisted'].includes(job.status) || !job.foundAt) return 0;
  const d = Math.floor((now - Date.parse(job.foundAt)) / DAY);
  return d >= days ? d : 0;
}

// "Search on job sites": ready-made searches that open the big portals in a new tab with the
// user's titles and cities filled in. Nothing is sent anywhere until the user opens a link.
const slug = (s) => String(s || '').toLowerCase().replace(/\.net\b/g, 'dot net').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export function portalSearchLinks(keyword, location = '', { years = null } = {}) {
  const k = String(keyword || '').trim().slice(0, 80);
  const l = String(location || '').trim().slice(0, 60);
  if (!k) return [];
  const remote = /^remote$/i.test(l);
  const city = remote ? '' : l;
  const naukriPath = `${slug(k)}-jobs${city ? `-in-${slug(city)}` : ''}`;
  const nq = new URLSearchParams({ k, ...(city ? { l: city } : {}), ...(Number.isInteger(years) && years >= 0 && years <= 40 ? { experience: String(years) } : {}) });
  return [
    { portal: 'Naukri', url: `https://www.naukri.com/${naukriPath}?${nq}` },
    { portal: 'LinkedIn', url: `https://www.linkedin.com/jobs/search/?${new URLSearchParams({ keywords: k, location: remote ? 'India' : city || 'India', ...(remote ? { f_WT: '2' } : {}) })}` },
    { portal: 'Indeed', url: `https://in.indeed.com/jobs?${new URLSearchParams({ q: k, l: remote ? 'Remote' : city })}` },
  ];
}

export const JOB_SOURCES = ['LinkedIn', 'Naukri', 'Indeed', 'Glassdoor', 'Jooble', 'Careerjet', 'Adzuna', 'Remotive', 'Greenhouse', 'Lever', 'Company site'];
export function jobSource(j) {
  const p = String(j?.publisher || '').toLowerCase();
  return JOB_SOURCES.find((s) => p.includes(s.toLowerCase())) || (p === 'manual' ? 'Manual' : 'Other');
}

// Career sites of large IT companies that run their own job pages (no open data feed), opened in a new
// tab with the job title filled in where the site supports it. Their jobs also reach Naukri and LinkedIn.
export const CAREER_SITES = [
  { name: 'TCS', url: () => 'https://ibegin.tcs.com/iBegin/jobs/search' },
  { name: 'Infosys', url: () => 'https://career.infosys.com/joblist' },
  { name: 'Wipro', url: (k) => `https://careers.wipro.com/search/?q=${encodeURIComponent(k)}&locationsearch=India` },
  { name: 'Accenture', url: (k) => `https://www.accenture.com/in-en/careers/jobsearch?jk=${encodeURIComponent(k)}&sb=1` },
  { name: 'HCLTech', url: () => 'https://www.hcltech.com/careers/careers-in-india' },
  { name: 'Tech Mahindra', url: () => 'https://careers.techmahindra.com/' },
  { name: 'Capgemini', url: (k) => `https://www.capgemini.com/in-en/careers/join-capgemini/job-search/?search_term=${encodeURIComponent(k)}` },
  { name: 'Cognizant', url: (k) => `https://careers.cognizant.com/global-en/jobs/?keyword=${encodeURIComponent(k)}&location=India` },
  { name: 'LTIMindtree', url: () => 'https://www.ltimindtree.com/careers/' },
  { name: 'Deloitte', url: () => 'https://apply.deloitte.com/careers/SearchJobs' },
];
export function careerSiteLinks(keyword) {
  const k = String(keyword || '').trim().slice(0, 80);
  return CAREER_SITES.map((c) => ({ name: c.name, url: c.url(k) }));
}

// LinkedIn people searches for the recruiters and the likely hiring manager of a job
export function recruiterLinks(job) {
  const c = String(job?.company || '').trim().slice(0, 80);
  if (!c) return [];
  const people = (q) => `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: q })}`;
  const role = String(job.title || '').replace(/\b(senior|sr\.?|junior|jr\.?|lead)\b/gi, '').replace(/\s+/g, ' ').trim();
  return [
    { label: `Recruiters at ${c}`, url: people(`${c} recruiter OR "talent acquisition"`) },
    { label: `Hiring managers at ${c}`, url: people(`${c} ${/develop|engineer|program/i.test(role) ? 'engineering manager' : `${role} manager`}`) },
  ];
}

// Morning digest: once a day after the chosen hour, the day's top jobs (not applied, not dismissed)
export function digestDue(lastDay, now = new Date(), hour = 9) {
  const today = now.toDateString();
  return lastDay !== today && now.getHours() >= hour;
}
export function digestText(picks, siteUrl = 'https://jobs.privacy360.online/') {
  return picks.map(({ job, rank }, i) => `${i + 1}. ${job.title} at ${job.company || 'company not shown'} (${job.location || 'location not shown'})\n   CV match ${job.score}% · Expectations match ${rank}%\n   ${job.url || ''}`).join('\n\n')
    + `\n\nOpen Job Autopilot: ${siteUrl}`;
}

// A Gemini key copied from Google AI Studio
export const looksLikeGeminiKey = (s) => /^AIza[\w-]{35}$/.test(String(s || '').trim());
