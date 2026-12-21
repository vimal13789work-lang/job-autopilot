// Picking the best jobs, not just the most jobs: company type (product, client/service, startup),
// an overall rank that adds company type and pay to the CV match, and typical pay at the user's
// experience level, all from data already on the device. Pure functions, shared by web and tests.
import { companyKey, companyType, salaryStats } from './company.js';
import { salaryRange } from './jobplus.js';

export const COMPANY_KINDS = {
  product: 'Product-based',
  service: 'Client / service-based',
  startup: 'Startup',
  agency: 'Recruitment agency',
  unknown: 'Not known yet',
};

// Well-known product companies hiring in India (own products, not client projects)
const PRODUCT = ['microsoft', 'google', 'alphabet', 'amazon', 'aws', 'adobe', 'oracle', 'salesforce', 'sap', 'intuit', 'atlassian',
  'servicenow', 'autodesk', 'vmware', 'broadcom', 'cisco', 'nvidia', 'qualcomm', 'intel', 'amd', 'samsung', 'apple', 'meta', 'linkedin',
  'uber', 'walmart', 'walmartglobaltech', 'flipkart', 'myntra', 'paytm', 'phonepe', 'razorpay', 'zomato', 'swiggy', 'zoho', 'freshworks',
  'cred', 'meesho', 'nykaa', 'makemytrip', 'policybazaar', 'pbfintech', 'ola', 'olaelectric', 'groww', 'zerodha', 'juspay', 'browserstack',
  'postman', 'chargebee', 'innovaccer', 'thoughtspot', 'dream11', 'sharechat', 'inmobi', 'mobikwik', 'delhivery', 'lenskart', 'udaan',
  'dunzo', 'urbancompany', 'upgrad', 'unacademy', 'physicswallah', 'byjus', 'naukri', 'infoedge', 'indiamart', 'justdial', 'paypal',
  'visa', 'mastercard', 'americanexpress', 'goldmansachs', 'jpmorgan', 'morganstanley', 'expedia', 'booking', 'airbnb', 'netflix',
  'spotify', 'twilio', 'okta', 'zscaler', 'paloaltonetworks', 'crowdstrike', 'nutanix', 'druva', 'darwinbox', 'leadsquared', 'clevertap',
  'moengage', 'whatfix', 'sprinklr', 'hasura', 'perfios', 'slice', 'jupiter', 'zeta', 'bharatpe', 'cars24', 'spinny', 'oyo', 'rapido',
  'blinkit', 'zepto', 'bigbasket', 'tataneu', 'jio', 'jioplatforms', 'airtel', 'hike', 'dailyhunt', 'pine labs', 'pinelabs', 'yellowai',
  'haptik', 'gupshup', 'icertis', 'mindtickle', 'highradius', 'tekion', 'rubrik', 'cohesity', 'commvault', 'veritas', 'citrix', 'redhat',
  'ptc', 'siemens', 'philips', 'ge', 'bosch', 'honeywell', 'thomsonreuters', 'wolterskluwer', 'elsevier', 'mathworks', 'synopsys', 'cadence'];

const STARTUP_RE = /\b(startup|start-up|early[-\s]stage|seed\s*(stage|funded|round)?|series\s*[a-d]\b|founding\s*(team|engineer)|funded\s*by|backed\s*by|y\s*combinator|sequoia|accel|peak\s*xv|lightspeed|blume|elevation\s*capital|matrix\s*partners|tiger\s*global)\b/i;
const PRODUCT_RE = /\b(our\s*(own\s*)?(product|platform|saas)|saas\s*(product|platform|company)|product[-\s](company|based|organi[sz]ation|first)|b2b\s*saas|we\s*build\s*(products?|a\s*platform))\b/i;
const SERVICE_RE = /\b(client\s*(projects?|engagements?|location|site|deliverables?)|for\s*(our|a|one\s*of\s*our)\s*(client|clients|leading\s*mnc)|onsite\s*client|it\s*services|services\s*company|offshore\s*delivery|delivery\s*centre|consulting\s*(firm|company)|outsourc\w*|staff\s*augmentation)\b/i;

const inList = (k, list) => list.some((s) => { const x = s.replace(/[^a-z0-9]/g, ''); return k === x || (x.length >= 4 && k.startsWith(x)); });

// What kind of company posted this job. The user can override it per company (overrides[companyKey]).
export function companyKind(job, overrides = {}) {
  const k = companyKey(job?.company);
  if (!k) return 'unknown';
  if (overrides[k] && COMPANY_KINDS[overrides[k]]) return overrides[k];
  const t = companyType(job.company, job);
  if (t === 'Recruitment agency') return 'agency';
  if (t === 'IT services') return 'service';
  if (inList(k, PRODUCT)) return 'product';
  const d = `${job.description || ''}`;
  if (STARTUP_RE.test(d)) return 'startup';
  if (PRODUCT_RE.test(d)) return 'product';
  if (SERVICE_RE.test(d)) return 'service';
  return 'unknown';
}

// Years range from "5-9 Yrs", "3 to 6 years", "5+ years"
export function experienceRange(text) {
  const s = String(text || '');
  let m = s.match(/(\d{1,2})\s*(?:-|to|–)\s*(\d{1,2})\s*(?:yrs?|years?)/i);
  if (m) return { min: Number(m[1]), max: Number(m[2]) };
  m = s.match(/(\d{1,2})\s*\+\s*(?:yrs?|years?)/i);
  if (m) return { min: Number(m[1]), max: Number(m[1]) + 5 };
  return null;
}
const jobExp = (j) => experienceRange(j.experience) || experienceRange(j.description?.slice(0, 2000));

// The same job posted on several portals: same company, same title (minus seniority words and
// punctuation) and same first city. Used to show "Also on Naukri, LinkedIn…" instead of a duplicate.
const CITY_ALIAS = { gurgaon: 'gurugram', bangalore: 'bengaluru', bombay: 'mumbai', 'new delhi': 'delhi', 'delhi ncr': 'delhi' };
export function crossKey(j) {
  const ck = companyKey(j?.company);
  const t = String(j?.title || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\bdot\s*net\b/g, '.net').replace(/[^a-z0-9.#+]+/g, ' ')
    .split(' ').map((w) => w.replace(/\.+$/, '')).filter((w) => w && !['sr', 'senior', 'jr', 'junior', 'urgent', 'hiring', 'opening', 'immediate', 'joiner', 'joiners', 'for', 'the', 'a'].includes(w)).join(' ');
  let city = String(j?.location || '').toLowerCase().split(/[,/|(-]/)[0].trim();
  city = CITY_ALIAS[city] || city.replace(/^greater\s+/, '');
  if (!ck || !t) return '';
  return `${ck}|${t}|${city}`;
}

// Typical pay this company lists for someone with the user's experience, then the same for the market.
// Only real figures from listings on this device are used; with none, the answer says so.
export function typicalPay(job, all, years) {
  const ck = companyKey(job.company);
  const fits = (j) => { if (years == null) return true; const r = jobExp(j); return !r || (years >= r.min - 1 && years <= r.max + 1); };
  const theirs = all.filter((j) => companyKey(j.company) === ck && salaryRange(j.salary));
  const company = salaryStats(theirs.filter(fits)) || salaryStats(theirs);
  const market = salaryStats(all.filter((j) => companyKey(j.company) !== ck && salaryRange(j.salary) && fits(j)));
  return { company, companyAtLevel: !!salaryStats(theirs.filter(fits)), market, years };
}

// Overall rank 0-100: CV match first, then the company types the user prefers, pay and freshness.
export function bestRank(job, { preferKinds = [], all = [], overrides = {}, now = Date.now() } = {}) {
  const match = Number(job.score) || 0;
  const kind = companyKind(job, overrides);
  let rank = match * 0.7;
  if (preferKinds.length) rank += preferKinds.includes(kind) ? 15 : kind === 'unknown' ? 5 : 0;
  else rank += 7.5;
  const pay = salaryRange(job.salary);
  if (pay) {
    const mids = all.map((j) => salaryRange(j.salary)).filter(Boolean).map((r) => (r.min + r.max) / 2).sort((a, b) => a - b);
    const mid = (pay.min + pay.max) / 2;
    const below = mids.filter((x) => x < mid).length;
    rank += mids.length > 1 ? (below / (mids.length - 1)) * 10 : 5;
  } else rank += 3;
  const days = (now - Date.parse(job.postedAt || job.foundAt || 0)) / 864e5;
  rank += Number.isFinite(days) ? Math.max(0, 5 - days / 3) : 0;
  if (kind === 'agency') rank -= 5;
  return Math.max(0, Math.min(100, Math.round(rank)));
}

// The day's best picks: at or above the apply score, ranked, as many as the daily goal allows
export function bestPicks(list, { minScore = 70, limit = 10, ...opts } = {}) {
  return list.filter((j) => (j.score || 0) >= minScore)
    .map((j) => ({ job: j, rank: bestRank(j, opts) }))
    .sort((a, b) => b.rank - a.rank || (b.job.score || 0) - (a.job.score || 0))
    .slice(0, limit);
}

// One short paragraph about the company from its public profile (Wikipedia/Wikidata via /api/company)
export function companyParagraph(p, kindLabel = '') {
  if (!p) return '';
  const facts = [
    p.hq && `Headquarters: ${p.hq}`,
    p.founded && `founded ${p.founded}`,
    p.employees && `about ${Number(p.employees).toLocaleString('en-IN')} employees${p.employeesYear ? ` (${p.employeesYear})` : ''}`,
    p.industry?.length && `industry: ${p.industry.slice(0, 3).join(', ')}`,
    kindLabel && kindLabel !== COMPANY_KINDS.unknown && `type: ${kindLabel}`,
  ].filter(Boolean);
  return [p.summary, facts.length ? `${facts.join('; ')}.` : ''].filter(Boolean).join(' ');
}
