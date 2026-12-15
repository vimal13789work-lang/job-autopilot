// CV health check: a quick, honest review of how well a CV reads for recruiters and ATS filters.
// Pure function over the CV text and the parsed profile. Nothing leaves the device.

const WEAK = [
  [/\bresponsible for\b/gi, 'Responsible for', 'Start with what you did: "Built", "Led", "Reduced"…'],
  [/\bworked on\b/gi, 'Worked on', 'Say what you built or changed, e.g. "Built…", "Migrated…"'],
  [/\bhelped (with|in)?\b/gi, 'Helped', 'Name your part: "Designed…", "Wrote…", "Tested…"'],
  [/\bvarious\b/gi, 'Various', 'Name the actual tools or projects'],
  [/\betc\.?/gi, 'etc.', 'List the important items instead of "etc."'],
  [/\bhard[- ]?working\b|\bteam player\b|\bgo[- ]getter\b|\bself[- ]motivated\b/gi, 'Cliché', 'Show it with an example instead of the label'],
  [/\bduties included\b/gi, 'Duties included', 'Write results, not duties'],
];

export function weakPhrases(text) {
  const out = [];
  for (const [re, label, tip] of WEAK) {
    const n = (String(text).match(re) || []).length;
    if (n) out.push({ label, count: n, tip });
  }
  return out;
}

export function cvHealth(text, p) {
  text = String(text || '');
  const words = text.split(/\s+/).filter(Boolean).length;
  const numbers = (text.match(/\b\d+(\.\d+)?\s*(%|percent|x\b|crore|lakh|k\b|users|customers|clients|hours|days|ms\b|seconds)/gi) || []).length;
  const bullets = (text.match(/^\s*[•\-*▪●◦]\s+/gm) || []).length;
  const sec = p?.sections || {};
  const checks = [
    { id: 'contact', ok: !!(p?.email && p?.phone), weight: 10, good: 'Email and phone found', fix: 'Add your email and phone number at the top' },
    { id: 'linkedin', ok: !!p?.linkedin, weight: 6, good: 'LinkedIn link found', fix: 'Add your LinkedIn profile link (recruiters check it)' },
    { id: 'summary', ok: !!sec.summary, weight: 8, good: 'Has a summary', fix: 'Add a 2–3 line summary at the top: role, years, top skills' },
    { id: 'skills', ok: !!sec.skills || (p?.skills || []).length >= 8, weight: 12, good: 'Skills section found', fix: 'Add a "Skills" section listing your tools and technologies' },
    { id: 'experience', ok: !!sec.experience, weight: 12, good: 'Experience section found', fix: 'Add an "Experience" section with company, title and dates' },
    { id: 'education', ok: !!sec.education || (p?.education || []).length > 0, weight: 8, good: 'Education found', fix: 'Add your highest degree with the year' },
    { id: 'dates', ok: p?.yearsFromDates !== null && p?.yearsFromDates !== undefined, weight: 8, good: 'Job dates readable', fix: 'Write job dates like "Jan 2020 – Present" so ATS can count your experience' },
    { id: 'numbers', ok: numbers >= 3, weight: 12, good: `${numbers} measurable results`, fix: 'Add numbers to your results: "cut load time by 40%", "served 2 lakh users"' },
    { id: 'length', ok: words >= 250 && words <= 1100, weight: 8, good: `Good length (${words} words)`, fix: words < 250 ? `Too short (${words} words): add projects and results` : `Long (${words} words): keep it to 1–2 pages` },
    { id: 'skillsCount', ok: (p?.skills || []).length >= 6, weight: 8, good: `${(p?.skills || []).length} skills recognised`, fix: 'Few skills recognised: name the exact tools (e.g. "ASP.NET Core", "SQL Server")' },
    { id: 'weak', ok: weakPhrases(text).length <= 1, weight: 8, good: 'Strong wording', fix: 'Replace weak phrases like "responsible for" with action verbs' },
  ];
  const total = checks.reduce((n, c) => n + c.weight, 0);
  const score = Math.round(checks.filter((c) => c.ok).reduce((n, c) => n + c.weight, 0) / total * 100);
  return { score, checks, words, numbers, bullets, weak: weakPhrases(text) };
}

// Ready-to-edit LinkedIn headline and About text built only from facts in the CV
export function linkedinHeadline(p) {
  const title = (p?.titles || [])[0] || (p?.suggestedKeywords || [])[0] || '';
  const skills = (p?.skills || []).slice(0, 4).join(' | ');
  const yrs = p?.totalYears ? `${Math.floor(p.totalYears)}+ yrs` : '';
  return [title, yrs, skills].filter(Boolean).join(' · ').slice(0, 220);
}

export function linkedinAbout(p) {
  const title = (p?.titles || [])[0] || 'professional';
  const yrs = p?.totalYears ? `${Math.floor(p.totalYears)}+ years of experience` : 'hands-on experience';
  const sk = (p?.skills || []).slice(0, 8);
  const lines = [
    `${title} with ${yrs}${p?.companies?.length ? `, most recently at ${p.companies[0]}` : ''}.`,
    sk.length ? `I work with ${sk.slice(0, -1).join(', ')}${sk.length > 1 ? ` and ${sk[sk.length - 1]}` : sk[0]}.` : '',
    p?.certifications?.length ? `Certifications: ${p.certifications.slice(0, 4).join(', ')}.` : '',
    'Open to new opportunities. Feel free to connect.',
  ];
  return lines.filter(Boolean).join('\n\n');
}
