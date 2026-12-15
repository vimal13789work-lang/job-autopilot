// Parse CV text into a profile. Pure function: runs in the browser and in Node tests.
import { findSkills } from './skills.js';

const TITLE_WORDS = [
  'developer', 'engineer', 'architect', 'manager', 'analyst', 'consultant', 'lead', 'executive', 'accountant',
  'designer', 'tester', 'administrator', 'officer', 'specialist', 'associate', 'coordinator', 'teacher', 'nurse',
  'technician', 'scientist', 'intern', 'programmer', 'representative', 'supervisor', 'head', 'director', 'trainer',
];
const TITLE_RE = new RegExp(`\\b(${TITLE_WORDS.join('|')})s?\\b`, 'i');

function cleanTitle(line) {
  let t = line.split(/\s[|•·–—]\s|\s-\s|\s@\s|\sat\s|,|\(|\t/i)[0];
  t = t.replace(/\b(19|20)\d{2}\b.*$/, '').replace(/[^\p{L}\p{N}#+./& -]/gu, ' ').replace(/\s+/g, ' ').trim();
  return t;
}

export function parseCv(text) {
  text = String(text || '');
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const email = (text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/) || [null])[0];
  const phoneM = text.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/) || text.match(/\+\d{1,3}[\s-]?\d{6,12}/);
  const phone = phoneM ? phoneM[0].replace(/[^\d+]/g, '') : '';
  const name = lines.slice(0, 8).find((l) => /^[\p{L} .'-]{3,40}$/u.test(l) && l.split(/\s+/).length <= 4
    && !TITLE_RE.test(l) && !/resume|curriculum|vitae|profile|summary/i.test(l)) || '';

  let totalYears = null;
  for (const m of text.matchAll(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years|yrs|year)\b[^.\n]{0,40}/gi)) {
    const v = parseFloat(m[1]);
    if (v > 0 && v <= 45 && /experience|exp\b|industry|professional|career|working/i.test(m[0] + text.slice(Math.max(0, m.index - 40), m.index))) {
      totalYears = Math.max(totalYears || 0, v);
    }
  }

  const titles = [];
  for (const l of lines) {
    if (l.length > 90 || !TITLE_RE.test(l) || /\bcertifi(ed|cation)\b/i.test(l) || (/\.$/.test(l) && l.split(/\s+/).length > 4)) continue;
    const t = cleanTitle(l);
    if (t.length < 4 || t.split(' ').length > 6 || !TITLE_RE.test(t)) continue;
    if (!titles.some((x) => x.toLowerCase() === t.toLowerCase())) titles.push(t);
    if (titles.length >= 5) break;
  }

  const skills = findSkills(text);
  const keywords = [...new Set(titles.slice(0, 3).map((t) => t.replace(/\b(senior|sr\.?|junior|jr\.?|trainee)\b/gi, '').trim()))].filter((t) => t.length > 3);
  if (!keywords.length && skills.length) keywords.push(...skills.slice(0, 2));
  const extra = cvDetails(text, lines);
  // No "X years of experience" line: work it out from the job date ranges instead
  if (totalYears === null && extra.yearsFromDates !== null) totalYears = extra.yearsFromDates;
  return { name, email, phone, totalYears, titles, skills, suggestedKeywords: keywords.slice(0, 3), ...extra };
}

// ---------- More details from the CV ----------
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const CITIES = ['Delhi', 'New Delhi', 'Noida', 'Greater Noida', 'Gurugram', 'Gurgaon', 'Faridabad', 'Ghaziabad', 'Dehradun', 'Bengaluru', 'Bangalore',
  'Mumbai', 'Navi Mumbai', 'Pune', 'Hyderabad', 'Chennai', 'Kolkata', 'Ahmedabad', 'Jaipur', 'Chandigarh', 'Mohali', 'Lucknow', 'Indore', 'Bhopal',
  'Kochi', 'Coimbatore', 'Thiruvananthapuram', 'Nagpur', 'Vadodara', 'Surat', 'Bhubaneswar', 'Patna', 'Ranchi', 'Haridwar', 'Rishikesh', 'Mysuru', 'Visakhapatnam'];
const DEGREES = [
  [/\bb\.?\s?tech\b|bachelor of technology/i, 'B.Tech'], [/\bm\.?\s?tech\b|master of technology/i, 'M.Tech'], [/\bb\.?e\.?\b(?=[\s,(]|$)|bachelor of engineering/i, 'B.E.'],
  [/\bm\.?c\.?a\b|master of computer applications/i, 'MCA'], [/\bb\.?c\.?a\b|bachelor of computer applications/i, 'BCA'], [/\bm\.?b\.?a\b|master of business administration/i, 'MBA'],
  [/\bb\.?\s?sc\b|bachelor of science/i, 'B.Sc'], [/\bm\.?\s?sc\b|master of science/i, 'M.Sc'], [/\bb\.?\s?com\b|bachelor of commerce/i, 'B.Com'], [/\bm\.?\s?com\b|master of commerce/i, 'M.Com'],
  [/\bb\.?\s?a\.?\b(?=\s|,|$)(?!\w)|bachelor of arts/i, 'B.A.'], [/\bpgdm\b/i, 'PGDM'], [/\bph\.?d\b/i, 'PhD'], [/\bdiploma\b/i, 'Diploma'], [/\bca\b(?= |,|$)(?=.*(chartered|icai))/i, 'CA'],
];
const CERTS = /\b(AZ|AI|DP|PL|SC|MS|MB|DA|SAA|SAP|CLF|DVA|SOA)-\d{2,3}\b|AWS Certified [A-Z][\w -]{3,40}|Microsoft Certified:? [A-Z][\w :-]{3,60}|Google (?:Cloud )?(?:Certified )?Professional [A-Z][\w -]{3,40}|\b(?:CKA|CKAD|CKS|PMP|CSM|PSM ?I{1,3}|ITIL(?: 4)?(?: Foundation)?|CCNA|CCNP|CISSP|CEH|CompTIA [A-Z][\w+]{1,15}|ISTQB[\w -]{0,30}|OCP|OCA|Six Sigma [A-Z][\w ]{2,15}|SAFe ?\d?[\w ]{0,20})\b/g;
const LANGS = ['English', 'Hindi', 'Punjabi', 'Marathi', 'Gujarati', 'Bengali', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Urdu', 'Odia', 'Garhwali', 'French', 'German', 'Spanish', 'Japanese'];

function monthIndex(m) { return MONTHS[String(m || '').slice(0, 4).toLowerCase().replace(/\.$/, '')] ?? MONTHS[String(m || '').slice(0, 3).toLowerCase()]; }

// Job periods like "Jan 2020 - Present", "2016 – 2020", "03/2018 to 06/2021"
export function workPeriods(text, now = new Date()) {
  const out = [];
  const D = '(?:([A-Za-z]{3,9})\\.?\\s*[\'’]?|(\\d{1,2})[/.-])?((?:19|20)\\d{2})';
  const re = new RegExp(`${D}\\s*(?:-|–|—|to|till|until)\\s*(?:(present|current|now|till date|today|ongoing)|${D})`, 'gi');
  for (const m of text.matchAll(re)) {
    const sm = m[1] ? monthIndex(m[1]) : m[2] ? Number(m[2]) - 1 : 0;
    const start = new Date(Number(m[3]), Number.isInteger(sm) && sm >= 0 && sm < 12 ? sm : 0, 1);
    let end;
    if (m[4]) end = now;
    else { const em = m[5] ? monthIndex(m[5]) : m[6] ? Number(m[6]) - 1 : 11; end = new Date(Number(m[7]), Number.isInteger(em) && em >= 0 && em < 12 ? em : 11, 28); }
    if (end > start && end <= new Date(now.getTime() + 864e5) && start.getFullYear() >= 1970) out.push({ start, end, current: !!m[4] });
  }
  return out;
}

// Total months across periods, counting overlapping jobs once
function mergedMonths(periods) {
  const sorted = [...periods].sort((a, b) => a.start - b.start);
  let total = 0; let cur = null;
  for (const p of sorted) {
    if (!cur || p.start > cur.end) { if (cur) total += (cur.end - cur.start); cur = { ...p }; } else if (p.end > cur.end) cur.end = p.end;
  }
  if (cur) total += cur.end - cur.start;
  return total / (30.44 * 864e5);
}

export function cvDetails(text, lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean), now = new Date()) {
  const linkedin = (text.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_%-]{2,100}\/?/i) || [''])[0];
  const github = (text.match(/(?:https?:\/\/)?github\.com\/[A-Za-z0-9-]{1,39}(?![\w/-]*\.\w{2,4}\b)/i) || [''])[0];
  const site = (text.match(/https?:\/\/(?!(?:www\.)?(?:linkedin|github)\.com)[^\s,;)]+/i) || [''])[0];
  const head = lines.slice(0, 12).join(' ');
  const city = CITIES.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(head)) || '';
  const education = [...new Set(DEGREES.filter(([re]) => re.test(text)).map(([, d]) => d))].slice(0, 4);
  const certifications = [...new Set([...text.matchAll(CERTS)].map((m) => m[0].trim().replace(/\s+/g, ' ')))].slice(0, 12);
  const np = text.match(/notice\s*period[^\n\d]{0,20}(\d{1,3})\s*(day|days|month|months|week|weeks)/i) || text.match(/(\d{1,3})\s*(days?|months?)\s*notice/i);
  const noticePeriodDays = np ? Math.round(Number(np[1]) * (/month/i.test(np[2]) ? 30 : /week/i.test(np[2]) ? 7 : 1)) : (/immediate(ly)?\s*(joiner|available|joining)/i.test(text) ? 0 : null);
  const langLine = lines.find((l) => /^languages?\b/i.test(l)) || '';
  const langScope = langLine ? `${langLine} ${lines[lines.indexOf(langLine) + 1] || ''}` : '';
  const languages = LANGS.filter((x) => new RegExp(`\\b${x}\\b`, 'i').test(langScope));
  const periods = workPeriods(text, now);
  const months = periods.length ? mergedMonths(periods) : 0;
  const yearsFromDates = months >= 3 ? Math.round(months / 12 * 10) / 10 : null;
  const companies = [];
  for (const l of lines) {
    const m = l.match(/^[^|•·–—@]{3,60}\s(?:[|•·–—@]|at)\s([A-Z][\w&.,' -]{1,50}?)(?:\s[|•·–—,(]|\s+(?:19|20)\d{2}|$)/);
    if (m && TITLE_RE.test(l) && !/\b(19|20)\d{2}\b/.test(m[1])) { const c = m[1].trim().replace(/[,.]$/, ''); if (!companies.includes(c)) companies.push(c); }
    if (companies.length >= 5) break;
  }
  const sections = {
    summary: /^(professional\s+)?(summary|profile|objective|about me)\b/im.test(text),
    skills: /^(technical\s+|key\s+|core\s+)?(skills|competencies|technologies|tech stack)\b/im.test(text),
    experience: /^(work\s+|professional\s+)?(experience|employment|work history)\b/im.test(text),
    education: /^(education|academic|qualifications?)\b/im.test(text),
    projects: /^(key\s+)?projects?\b/im.test(text),
    certifications: /^(certifications?|certificates?|licenses?)\b/im.test(text),
  };
  return { linkedin, github, website: site, city, education, certifications, noticePeriodDays, languages, companies, yearsFromDates, currentlyEmployed: periods.some((p) => p.current), sections };
}

// Identify a file by its first bytes, never by its extension
export function sniffType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'pdf';
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return 'docx';
  if (!b.subarray(0, 4096).includes(0)) return 'txt';
  return null;
}
