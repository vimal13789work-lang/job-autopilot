// Company snapshot: everything the app can say about a company, built automatically from the
// jobs already on this device (no paid API, nothing sent anywhere). Pure functions, tested in Node.
import { findSkills } from './skills.js';
import { salaryRange, workMode, experienceAsked, postedAgo } from './jobplus.js';

const DAY = 864e5;
const SUFFIX = /\b(pvt|private|ltd|limited|inc|llp|llc|corp|corporation|co|technologies|technology|solutions|services|india|global|software|systems)\b/g;

// "Infosys Ltd." and "INFOSYS LIMITED" are the same company
export function companyKey(name) {
  const base = String(name || '').toLowerCase().replace(/&/g, ' and ');
  const short = base.replace(SUFFIX, '').replace(/[^a-z0-9]/g, '');
  return short || base.replace(/[^a-z0-9]/g, '');
}

const titleKey = (t) => String(t || '').toLowerCase().replace(/\b(sr|senior|jr|junior|lead|principal|staff|ii|iii|i|associate)\b/g, '').replace(/[^a-z0-9#+.]+/g, ' ').trim();
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

// Salary range from listings, ignoring jobs without a clear figure
export function salaryStats(list) {
  const r = list.map((j) => salaryRange(j.salary)).filter(Boolean);
  if (!r.length) return null;
  return { min: Math.min(...r.map((x) => x.min)), max: Math.max(...r.map((x) => x.max)), mid: median(r.map((x) => (x.min + x.max) / 2)), n: r.length };
}

// Market pay for the same role at other companies, to compare with this company
export function marketPay(job, all) {
  const key = titleKey(job.title);
  const ck = companyKey(job.company);
  if (!key) return null;
  return salaryStats(all.filter((j) => j.id !== job.id && companyKey(j.company) !== ck && titleKey(j.title) === key));
}

// One question per skill the company asks for most, then general questions, without repeats
export function likelyQuestions(skills, interview = {}, general = [], n = 6) {
  const out = [];
  for (const s of skills) {
    const q = (interview[s] || [])[0];
    if (q) out.push({ skill: s, q: q[0], cover: q[1] });
    if (out.length >= n - 2) break;
  }
  for (const g of general) { if (out.length >= n) break; out.push({ skill: 'General', q: g[0], cover: g[1] }); }
  return out;
}

// Ready searches for reviews, salaries and interview experiences. Opened only when the user taps.
export function companyLinks(company) {
  const c = String(company || '').trim();
  if (!c) return [];
  const q = encodeURIComponent(c);
  const g = (s) => `https://www.google.com/search?q=${encodeURIComponent(s)}`;
  return [
    { group: 'Reviews', label: 'AmbitionBox reviews', url: `https://www.ambitionbox.com/search?CompanyName=${q}` },
    { group: 'Reviews', label: 'Glassdoor reviews', url: `https://www.glassdoor.co.in/Search/results.htm?keyword=${q}` },
    { group: 'Salaries', label: 'Salaries on AmbitionBox', url: g(`site:ambitionbox.com ${c} salaries`) },
    { group: 'Salaries', label: 'Salaries on Glassdoor', url: g(`site:glassdoor.co.in ${c} salaries`) },
    { group: 'Interview', label: 'Interview questions on AmbitionBox', url: g(`site:ambitionbox.com ${c} interview questions`) },
    { group: 'Interview', label: 'Interview experiences on Glassdoor', url: g(`site:glassdoor.co.in ${c} interview`) },
    { group: 'Interview', label: 'Interview experiences on LeetCode and GeeksforGeeks', url: g(`${c} interview experience site:leetcode.com OR site:geeksforgeeks.org`) },
    { group: 'Company', label: 'LinkedIn company page', url: `https://www.linkedin.com/search/results/companies/?keywords=${q}` },
    { group: 'Company', label: 'People at the company (for referrals)', url: `https://www.linkedin.com/search/results/people/?keywords=${q}` },
    { group: 'Company', label: 'Latest news', url: `https://news.google.com/search?q=${q}` },
  ];
}

const DONE = ['applied', 'interview', 'offer', 'rejected'];

// Warning signs in a listing. "danger" = common in job scams in India; "warn" = worth asking about.
const FLAGS = [
  ['danger', /\b(registration|processing|security|training|joining|kit|onboarding)\s*(fee|fees|charges?|deposit|amount)\b|\bpay\s*(a\s*)?(refundable\s*)?(fee|deposit)\b|\brefundable\s*(fee|deposit|amount)\b/i, 'Asks you to pay a fee or deposit. Genuine employers never charge candidates.'],
  ['danger', /\b(whats\s*app|telegram)\s*(only|me|us|on)\b|\bcontact\s*(on|via)\s*(whats\s*app|telegram)\b/i, 'Asks you to talk only on WhatsApp or Telegram.'],
  ['danger', /\b(earn|income)\s*(of\s*)?(₹|rs\.?|inr)?\s*\d[\d,]*\s*(per|\/|a)\s*(day|week)\b|\bwork\s*from\s*home.{0,30}\b(daily|weekly)\s*payout\b/i, 'Promises daily or weekly earnings: a common scam pattern.'],
  ['danger', /\b(no\s*interview|without\s*interview|direct\s*(joining|selection)|100%\s*(job|placement)\s*(guarantee|guaranteed)?)\b/i, 'Promises a job without an interview or a guaranteed placement.'],
  ['warn', /\b(service\s*agreement|bond\s*(of|for)?\s*\d|\d\s*(years?|yrs?)\s*bond|bond\s*period)\b/i, 'Mentions a service bond: ask the amount and the length before you accept.'],
  ['warn', /\b(original\s*(certificates?|documents?)\s*(will\s*be\s*)?(kept|retained|submitted|deposited))\b/i, 'Wants to keep your original documents.'],
  ['warn', /\b(6|six)\s*days?\s*(a\s*week|working)|\bsaturday\s*working\b|\brotational\s*(shifts?|week\s*offs?)\b|\bnight\s*shifts?\b/i, 'Long or rotating working days or night shifts.'],
  ['warn', /\b(unpaid|stipend\s*(of\s*)?(₹|rs\.?)?\s*0|no\s*salary)\b/i, 'Unpaid or no salary mentioned.'],
];

export function redFlags(job) {
  const t = `${job?.title || ''}\n${job?.description || ''}\n${job?.salary || ''}`;
  const seen = new Set();
  const out = [];
  for (const [level, re, text] of FLAGS) if (re.test(t) && !seen.has(text)) { seen.add(text); out.push({ level, text }); }
  return out;
}

// Staffing firms and consultancies post jobs for their clients: the real employer is someone else
const AGENCY = /\b(consultan(cy|ts?)|staffing|placements?|recruit(ment|ers?|ing)|manpower|hr\s*(services|solutions)|talent\s*(acquisition|solutions)|headhunt\w*|search\s*partners)\b/i;
const CLIENT = /\b(for\s*(our|a|one\s*of\s*our)\s*(client|mnc|leading)|our\s*client\s*(is|,)|on\s*(the\s*)?payroll\s*of|c2h|contract\s*to\s*hire|third[-\s]?party\s*payroll)\b/i;
export function postedByAgency(job) {
  if (AGENCY.test(job?.company || '')) return { why: 'The company name looks like a recruitment agency.' };
  if (CLIENT.test(job?.description || '')) return { why: 'The listing says the job is for a client or on another payroll.' };
  return null;
}

// Well-known Indian IT service companies, to tell service from product roles
const SERVICE = ['tcs', 'tataconsultancy', 'infosys', 'wipro', 'hcl', 'hcltech', 'techmahindra', 'cognizant', 'capgemini', 'accenture', 'ltimindtree', 'mindtree', 'lti', 'larsentoubro', 'mphasis', 'hexaware', 'persistent', 'coforge', 'birlasoft', 'zensar', 'cyient', 'kpit', 'sonata', 'nttdata', 'dxc', 'ibm', 'virtusa', 'ust', 'mastek', 'niit', 'happiestminds', 'sasken', 'deloitte', 'ey', 'kpmg', 'pwc'];
export function companyType(name, job) {
  const k = companyKey(name);
  if (!k) return '';
  if (postedByAgency({ company: name, description: job?.description })) return 'Recruitment agency';
  if (SERVICE.some((s) => k === s || k.startsWith(s))) return 'IT services';
  if (/\b(startup|start-up|seed|series\s*[a-d]|founding\s*team)\b/i.test(job?.description || '')) return 'Startup';
  if (/\b(our\s*product|saas|product\s*company|product\s*based)\b/i.test(job?.description || '')) return 'Product company';
  return '';
}

// How this company answered the user's own applications (from the tracker, nothing guessed)
export function replyStats(theirs, now = Date.now()) {
  const applied = theirs.filter((j) => j.appliedAt);
  if (!applied.length) return null;
  const replied = applied.filter((j) => j.interviewAt || ['interview', 'offer', 'rejected'].includes(j.status));
  const days = replied.map((j) => {
    const a = Date.parse(j.appliedAt);
    const r = Date.parse(j.interviewAt && j.status !== 'rejected' ? j.interviewAt : j.statusAt || '');
    return Number.isFinite(a) && Number.isFinite(r) && r >= a ? Math.round((r - a) / DAY) : null;
  }).filter((d) => d !== null);
  const waiting = applied.filter((j) => j.status === 'applied' && !j.interviewAt);
  return {
    applied: applied.length,
    replied: replied.length,
    rate: Math.round((replied.length / applied.length) * 100),
    avgDays: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    interviews: applied.filter((j) => j.interviewAt || ['interview', 'offer'].includes(j.status)).length,
    offers: applied.filter((j) => j.status === 'offer').length,
    waitingDays: waiting.length ? Math.max(...waiting.map((j) => Math.floor((now - Date.parse(j.appliedAt)) / DAY))) : null,
  };
}

// All companies in the tracker, for the Companies page
export function companyDirectory(all, { profileSkills = [], now = Date.now() } = {}) {
  const by = new Map();
  for (const j of all) {
    const k = companyKey(j.company);
    if (!k) continue;
    if (!by.has(k)) by.set(k, { key: k, name: j.company, jobs: [] });
    by.get(k).jobs.push(j);
  }
  return [...by.values()].map((c) => {
    const best = [...c.jobs].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
    const flags = c.jobs.flatMap(redFlags);
    const ages = c.jobs.map((j) => postedAgo(j, now)).filter((d) => d !== null);
    return {
      key: c.key, name: c.name, count: c.jobs.length,
      open: c.jobs.filter((j) => !j.archived && j.status !== 'dismissed').length,
      bestScore: best?.score ?? 0, bestId: best?.id,
      pay: salaryStats(c.jobs),
      type: companyType(c.name, best),
      danger: flags.some((f) => f.level === 'danger'),
      recent: ages.filter((d) => d <= 30).length,
      reply: replyStats(c.jobs, now),
      skillFit: (() => { const s = new Set(c.jobs.flatMap((j) => findSkills(`${j.title} ${j.description || ''}`))); const mine = new Set(profileSkills); return s.size ? Math.round(([...s].filter((x) => mine.has(x)).length / s.size) * 100) : null; })(),
    };
  });
}

export const COMPANY_SORTS = { best: 'Best match', open: 'Most openings', recent: 'Hiring most recently', pay: 'Highest pay', name: 'A to Z' };
export function sortCompanies(list, sort = 'best') {
  const by = {
    best: (a, b) => b.bestScore - a.bestScore,
    open: (a, b) => b.open - a.open,
    recent: (a, b) => b.recent - a.recent,
    pay: (a, b) => (b.pay?.max || 0) - (a.pay?.max || 0),
    name: (a, b) => a.name.localeCompare(b.name),
  }[sort] || ((a, b) => b.bestScore - a.bestScore);
  return [...list].sort((a, b) => by(a, b) || a.name.localeCompare(b.name));
}

export function companySnapshot(job, all = [], { profileSkills = [], interview = {}, general = [], now = Date.now() } = {}) {
  const ck = companyKey(job?.company);
  if (!ck) return null;
  const theirs = all.filter((j) => companyKey(j.company) === ck);
  if (!theirs.some((j) => j.id === job.id)) theirs.push(job);
  const open = theirs.filter((j) => !j.archived && j.status !== 'dismissed');

  // Skills the company asks for most across its listings
  const count = new Map();
  for (const j of theirs) for (const s of findSkills(`${j.title} ${j.description || ''}`)) count.set(s, (count.get(s) || 0) + 1);
  const mine = new Set(profileSkills);
  const skills = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8)
    .map(([skill, n]) => ({ skill, n, have: mine.has(skill) }));

  const exp = theirs.map((j) => experienceAsked(j.description)).filter(Boolean);
  const modes = [...new Set(theirs.map(workMode).filter(Boolean))];
  const cities = [...new Set(theirs.flatMap((j) => String(j.location || '').split(/[,/|]/).map((x) => x.trim())).filter((x) => x && !/^india$/i.test(x)))].slice(0, 6);
  const ages = theirs.map((j) => postedAgo(j, now)).filter((d) => d !== null);
  const recent = ages.filter((d) => d <= 30).length;

  const pay = salaryStats(theirs);
  const market = marketPay(job, all);
  let payVerdict = '';
  if (pay && market && market.n >= 2) {
    const diff = (pay.mid - market.mid) / market.mid;
    payVerdict = diff > 0.1 ? 'above' : diff < -0.1 ? 'below' : 'similar';
  }

  return {
    name: job.company,
    openings: open.length,
    roles: [...new Set(open.map((j) => j.title).filter(Boolean))].slice(0, 5),
    recent,
    hiring: recent >= 3 ? 'Hiring actively' : recent >= 1 ? 'Hiring' : ages.length ? 'No new posts in 30 days' : '',
    cities,
    modes,
    experience: exp.length ? { min: Math.min(...exp.map((e) => e.min)), max: Math.max(...exp.map((e) => e.max ?? e.min)) } : null,
    pay,
    market,
    payVerdict,
    skills,
    skillFit: skills.length ? Math.round((skills.filter((s) => s.have).length / skills.length) * 100) : null,
    type: companyType(job.company, job),
    agency: postedByAgency(job),
    flags: redFlags(job),
    reply: replyStats(theirs, now),
    history: theirs.filter((j) => j.id !== job.id && DONE.includes(j.status)).map((j) => ({ id: j.id, title: j.title, status: j.status, at: j.appliedAt || j.foundAt || null })),
    questions: likelyQuestions(skills.map((s) => s.skill), interview, general),
    links: companyLinks(job.company),
  };
}

export const daysAgoText = (d) => (d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`);
export { DAY };
