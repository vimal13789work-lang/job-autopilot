// ATS check: how well a CV fits one job, the way applicant tracking systems (ATS) screen it.
// Score out of 100 from: skills the job asks for that the CV has (55), the job's repeated
// keywords found in the CV (20), the job title in the CV (10) and format problems ATS
// software trips on (15). Runs entirely on the device.
import { findSkills } from './skills.js';
import { atsKeywords } from './extras.js';

const norm = (s) => String(s || '').toLowerCase();

export function formatIssues(cvText = '', profile = {}) {
  const text = String(cvText || '');
  const issues = [];
  const words = text.split(/\s+/).filter(Boolean).length;
  const years = profile.totalYears || 0;
  if (words && words < 250) issues.push('The CV is very short. Add what you did in each job, with results.');
  if (words > (years >= 10 ? 1800 : 1300)) issues.push('The CV is long. Keep it to 1–2 pages; recruiters skim for seconds.');
  if (!/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) issues.push('No email address found.');
  if (!/(\+?\d[\d\s-]{9,}\d)/.test(text)) issues.push('No phone number found.');
  const has = (re) => re.test(text);
  if (!has(/^\s*(work\s+|professional\s+)?(experience|employment|work history)\b/im)) issues.push('No "Experience" heading. Use standard headings so ATS finds each section.');
  if (!has(/^\s*(education|academic|qualifications?)\b/im)) issues.push('No "Education" heading.');
  if (!has(/^\s*(technical\s+|key\s+|core\s+)?(skills|competencies|technologies|tech stack)\b/im)) issues.push('No "Skills" heading.');
  if (!(text.match(/\b\d+(\.\d+)?\s*(%|percent|x\b|crore|lakh|k\b|users|customers|clients|hours|days|ms\b|seconds|services|members|people)/gi) || []).length) issues.push('No numbers in your results (e.g. "cut cost by 30%", "team of 5"). Numbers get more attention.');
  // Two columns or tables usually come through as lines with wide gaps between pieces of text
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 10);
  const gappy = lines.filter((l) => /\S {4,}\S/.test(l.trim()) || (l.match(/\|/g) || []).length >= 3).length;
  if (lines.length >= 10 && gappy / lines.length > 0.25) issues.push('The CV looks like it has two columns or tables. ATS can read these in the wrong order; a one-column template is safer.');
  return issues;
}

export function atsCheck(job, profile = {}, cvText = '') {
  const jd = `${job.title || ''}\n${job.description || ''}`;
  const jobSkills = findSkills(jd);
  const mine = new Set(profile.skills || []);
  const cvLow = norm(cvText);
  const matched = jobSkills.filter((s) => mine.has(s) || cvLow.includes(norm(s)));
  const missingSkills = jobSkills.filter((s) => !matched.includes(s));
  const keywords = job.description ? atsKeywords(job.description, cvText, { max: 12 }) : [];
  // Keywords that are skills are already counted above
  const missingKeywords = keywords.filter((k) => !jobSkills.some((s) => norm(s) === k.word));
  const titleWords = norm(job.title).replace(/\b(senior|sr|junior|jr|lead|ii|iii|i)\b/g, ' ').split(/[^a-z0-9#.+]+/).filter((w) => w.length > 1);
  const titleHit = titleWords.length > 0 && titleWords.every((w) => cvLow.includes(w));
  const issues = formatIssues(cvText, profile);

  const skillPart = jobSkills.length ? (matched.length / jobSkills.length) * 55 : 40;
  const kwPart = 20 * Math.max(0, 1 - missingKeywords.length / 10);
  const titlePart = titleHit ? 10 : titleWords.some((w) => cvLow.includes(w)) ? 5 : 0;
  const formatPart = 15 * Math.max(0, 1 - issues.length / 5);
  const score = Math.max(0, Math.min(100, Math.round(skillPart + kwPart + titlePart + formatPart)));
  const verdict = score >= 75 ? 'Strong match: likely to pass ATS screening' : score >= 55 ? 'Fair: add the missing keywords that are true for you' : 'Weak: many keywords are missing; tailor your CV before applying';
  return { score, verdict, matched, missingSkills, missingKeywords, titleHit, issues, parts: { skills: Math.round(skillPart), keywords: Math.round(kwPart), title: titlePart, format: Math.round(formatPart) } };
}
