// Turns an uploaded CV (plain text) plus the extracted profile into a structured document that any
// CV template can render: header, summary, skills, experience entries (latest first, as written),
// projects, education, certifications, languages and anything else the CV had. Runs on the device.

const HEADINGS = [
  ['summary', /^(professional\s+|career\s+|executive\s+)?(summary|profile|objective|about\s*me|overview)\b/i],
  ['skills', /^(technical\s+|key\s+|core\s+|it\s+)?(skills|competencies|technologies|tech(nical)?\s*stack|expertise|skill\s*set|tools)\b/i],
  ['experience', /^(work\s+|professional\s+|relevant\s+)?(experience|employment(\s+history)?|work\s+history|career\s+history)\b/i],
  ['projects', /^(key\s+|major\s+|academic\s+|personal\s+)?projects?\b/i],
  ['education', /^(education(al)?(\s+qualifications?)?|academic(s|\s+qualifications?)?|qualifications?)\b/i],
  ['certifications', /^(certifications?|certificates?|licen[sc]es?|trainings?|courses)\b/i],
  ['achievements', /^(achievements?|awards?|accomplishments?|honou?rs?)\b/i],
  ['languages', /^languages?(\s+known)?\b/i],
  ['personal', /^(personal\s+(details|information|profile)|declaration|hobbies|interests)\b/i],
];
const PERIOD = /((?:[A-Za-z]{3,9}\.?\s*['’]?|\d{1,2}[/.-])?(?:19|20)\d{2})\s*(?:-|–|—|to|till|until)\s*(present|current|now|till date|today|ongoing|(?:[A-Za-z]{3,9}\.?\s*['’]?|\d{1,2}[/.-])?(?:19|20)\d{2})/i;
const BULLET = /^[\s•·▪●◦○■□➢➤►*–—-]+\s*/;

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// A line is a heading when it is short and matches a known section name (optionally ending with ":")
export function headingOf(line) {
  const l = clean(line).replace(/[:：]\s*$/, '');
  if (!l || l.length > 40 || /[.,;]\s*\w/.test(l)) return null;
  for (const [key, re] of HEADINGS) if (re.test(l) && l.split(' ').length <= 5) return key;
  return null;
}

export function cvSections(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\t/g, ' ').trimEnd());
  const out = { _top: [] };
  let cur = '_top';
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    const h = headingOf(l);
    // "Skills: C#, .NET" on one line: heading plus content
    const inline = l.match(/^([A-Za-z ]{3,30})[:：]\s*(.{3,})$/);
    if (h && !inline) { cur = h; out[cur] ||= []; continue; }
    // Inside Skills, "Languages: C#, Java" is a skill group, not the spoken-languages section
    if (inline && headingOf(inline[1]) && !(cur === 'skills' && ['languages', 'skills'].includes(headingOf(inline[1])))) { cur = headingOf(inline[1]); (out[cur] ||= []).push(inline[2]); continue; }
    (out[cur] ||= []).push(l);
  }
  return out;
}

// Experience lines into entries: a line with a date range starts (or completes) an entry
export function experienceEntries(lines = []) {
  const entries = [];
  let cur = null;
  const start = (heading, period) => { cur = { heading: clean(heading), period: clean(period), lines: [] }; entries.push(cur); };
  for (let i = 0; i < lines.length; i++) {
    const l = clean(lines[i]);
    const m = l.match(PERIOD);
    const isBullet = BULLET.test(lines[i]) && !m;
    if (m && !isBullet) {
      const rest = clean(l.replace(m[0], '').replace(/[|,–—(-]\s*$/, '').replace(/^\s*[|,–—)-]\s*/, '').replace(/\(\s*\)/, ''));
      // Heading on the previous line (title / company) with only dates on this one
      if (!rest && cur && !cur.period && cur.lines.length === 0) { cur.period = clean(m[0]); continue; }
      if (!rest && cur && cur.lines.length && !BULLET.test(lines[i - 1] || '')) {
        const prev = cur.lines.pop();
        start(prev, m[0]);
        continue;
      }
      start(rest || 'Role', m[0]);
      continue;
    }
    if (!cur) { start(l, ''); continue; }
    const text = l.replace(BULLET, '');
    // A short non-bullet line right after the heading is the company or title line
    if (!isBullet && cur.lines.length === 0 && text.length <= 80 && !/[.;]$/.test(text) && !cur.sub) { cur.sub = text; continue; }
    if (text) cur.lines.push(text);
  }
  return entries.filter((e) => e.heading || e.lines.length).slice(0, 12);
}

const list = (lines = []) => lines.map((l) => clean(l.replace(BULLET, ''))).filter(Boolean);

// Everything a template needs. Profile values fill what the text does not say clearly.
export function cvDocument(profile = {}, cvText = '', answers = {}) {
  const sec = cvSections(cvText);
  const p = profile || {};
  const years = Number.isFinite(p.totalYears) && p.totalYears > 0 ? p.totalYears : null;
  const headline = [p.titles?.[0], years ? `${years} years of experience` : null].filter(Boolean).join(' · ');
  const contact = [p.email, p.phone || answers.phone, p.city, p.linkedin || answers.linkedin, p.github || answers.portfolio].filter(Boolean).map(clean);
  const summaryText = list(sec.summary).join(' ');
  const summary = summaryText || clean(answers.strengths) || (p.skills?.length ? `${p.titles?.[0] || 'Professional'}${years ? ` with ${years} years of experience` : ''}, skilled in ${p.skills.slice(0, 6).join(', ')}.` : '');
  // Skills: grouped lines from the CV when it has "Languages: C#, Java" style groups; otherwise the profile list
  const groups = list(sec.skills).map((l) => { const m = l.match(/^([A-Za-z /&+.-]{2,30})\s*[:–-]\s*(.+)$/); return m ? { label: clean(m[1]), items: clean(m[2]) } : null; }).filter(Boolean);
  const skills = p.skills?.length ? p.skills : list(sec.skills).flatMap((l) => l.split(/[,|•·]/)).map(clean).filter((s) => s && s.length <= 40).slice(0, 40);
  return {
    name: clean(p.name) || 'Your name',
    headline,
    contact,
    summary,
    skills,
    skillGroups: groups.length >= 2 ? groups : [],
    experience: experienceEntries(sec.experience || []),
    projects: list(sec.projects),
    education: list(sec.education).length ? list(sec.education) : (p.education || []),
    certifications: list(sec.certifications).length ? list(sec.certifications) : (p.certifications || []),
    achievements: list(sec.achievements),
    languages: p.languages?.length ? p.languages : list(sec.languages),
    notice: Number.isInteger(p.noticePeriodDays) ? (p.noticePeriodDays === 0 ? 'Available to join immediately' : `Notice period: ${p.noticePeriodDays} days`) : '',
  };
}

// Templates, all built on research into what recruiters and applicant tracking systems (ATS) read best:
// reverse-chronological, one column, standard headings, real text (no images), 10-12 pt body.
// "ats: false" marks a two-column design, which looks good to people but ATS software may misread.
// Section orders used by the templates
const O = {
  standard: ['summary', 'experience', 'skills', 'projects', 'education', 'certifications', 'achievements', 'languages'],
  stack: ['summary', 'skills', 'experience', 'projects', 'certifications', 'education', 'achievements', 'languages'],
  projects: ['summary', 'skills', 'projects', 'experience', 'certifications', 'education', 'achievements', 'languages'],
  results: ['summary', 'achievements', 'experience', 'skills', 'certifications', 'education', 'languages'],
  certsFirst: ['summary', 'certifications', 'skills', 'experience', 'projects', 'education', 'achievements', 'languages'],
  hybrid: ['summary', 'skills', 'achievements', 'experience', 'projects', 'education', 'certifications', 'languages'],
  fresher: ['summary', 'education', 'projects', 'skills', 'experience', 'certifications', 'achievements', 'languages'],
  sidebar: ['summary', 'experience', 'projects', 'achievements', 'education'],
};
const ONE_PAGE = new Set(['it-fullstack', 'it-backend', 'it-frontend', 'it-qa', 'it-mobile', 'it-crm', 'it-embedded', 'it-support', 'it-fresher', 'it-onepage', 'compact']);
const T = (id, field, name, style, order, about, titles = {}, extra = {}) => ({ id, field, name, style, order: O[order], titles, about, ats: style !== 'sidebar', pages: ONE_PAGE.has(id) ? 1 : 2, ...extra });

// Templates. All follow what recruiters and applicant tracking systems (ATS) read best: latest job first,
// one column, standard headings, real text (no images), 10-12 pt body. Only the two-column sidebar
// designs are marked "not ATS-safe". "style" is the look; "order" and "titles" fit the field or role.
export const CV_TEMPLATES = [
  // Any field
  T('classic', 'any', 'Classic', 'classic', 'standard', 'Reverse-chronological, one column, serif. The format most recruiters and ATS prefer.', {}, { best: true }),
  T('modern', 'any', 'Modern', 'modern', 'standard', 'One column with a coloured name and headings. Clean and current.'),
  T('executive', 'any', 'Executive', 'executive', 'results', 'Large name and a strong profile block. For senior, lead and manager roles.', { summary: 'Profile', achievements: 'Key achievements' }),
  T('minimal', 'any', 'Minimal', 'minimal', 'standard', 'Black and white, lots of white space, no colour.'),
  T('banded', 'any', 'Header band', 'banded', 'standard', 'A coloured band behind the name; the content stays one column.'),
  T('hybrid', 'any', 'Skills first (hybrid)', 'hybrid', 'hybrid', 'Leads with skills and achievements, then experience. Good for career changers.'),
  // IT / Software (20)
  T('it-fullstack', 'it', 'Full-stack developer', 'modern', 'stack', 'Tech stack grouped at the top (front end, back end, database, cloud), then experience.', { skills: 'Tech stack' }, { best: true }),
  T('it-backend', 'it', 'Back-end developer', 'developer', 'stack', 'Code-style headings; languages, frameworks and APIs up front.', { skills: 'Tech stack' }),
  T('it-frontend', 'it', 'Front-end developer', 'splithead', 'projects', 'Name left, contact right; projects early so reviewers can open your work.', { skills: 'Front-end skills', projects: 'Projects and live links' }),
  T('it-cloud', 'it', 'Cloud and DevOps engineer', 'boxed', 'certsFirst', 'Cloud certifications and the DevOps toolchain first: CI/CD, containers, IaC, monitoring.', { skills: 'Cloud and DevOps toolkit' }),
  T('it-architect', 'it', 'Software architect', 'executive', 'results', 'Architecture highlights (scale, cost, uptime) before the job history.', { summary: 'Profile', achievements: 'Architecture highlights', skills: 'Architecture and technology' }),
  T('it-lead', 'it', 'Tech lead / Engineering manager', 'banded', 'results', 'Leadership highlights (team size, delivery, hiring) up front, then experience.', { achievements: 'Leadership highlights' }),
  T('it-data-eng', 'it', 'Data engineer', 'timeline', 'stack', 'A timeline of roles with pipelines, data volumes and tools.', { skills: 'Data stack' }),
  T('it-data-sci', 'it', 'Data scientist / AI-ML', 'serifmodern', 'projects', 'Models and projects with results first, then experience and publications.', { skills: 'ML and data skills', projects: 'Models and projects' }),
  T('it-qa', 'it', 'QA / Test automation', 'capsbold', 'stack', 'Test tools and frameworks up front, then defects caught, coverage and automation results.', { skills: 'Testing tools and frameworks' }),
  T('it-mobile', 'it', 'Mobile developer (Android / iOS)', 'modern', 'projects', 'Apps you built (with store links) before the job history.', { projects: 'Apps and projects' }),
  T('it-security', 'it', 'Cybersecurity', 'boxed', 'certsFirst', 'Security certifications and tools first (SIEM, VAPT, cloud security), then incidents handled.', { skills: 'Security tools and skills' }),
  T('it-sap', 'it', 'SAP / ERP consultant', 'finance', 'stack', 'Modules, implementations and go-lives up front; conservative serif look.', { skills: 'Modules and tools', projects: 'Implementations' }),
  T('it-crm', 'it', 'Salesforce / CRM developer', 'compact', 'certsFirst', 'Platform certifications and clouds first, tight one-page layout.', { skills: 'Platform skills' }),
  T('it-embedded', 'it', 'Embedded / IoT engineer', 'minimal', 'stack', 'Hardware, protocols and languages (C, C++, RTOS) up front, clean black and white.', { skills: 'Hardware and software skills' }),
  T('it-support', 'it', 'IT support / Production support', 'classic', 'standard', 'Ticketing, monitoring and uptime results; classic layout recruiters know.', { skills: 'Tools and platforms' }),
  T('it-dba', 'it', 'Database administrator', 'splithead', 'certsFirst', 'Databases, tuning and backup and recovery up front.', { skills: 'Databases and tools' }),
  T('it-integration', 'it', 'Integration engineer (BizTalk / MuleSoft / APIs)', 'timeline', 'stack', 'Integration platforms, APIs and message flows up front, then a timeline of projects.', { skills: 'Integration stack' }),
  T('it-fresher', 'it', 'IT fresher (B.Tech / MCA)', 'modern', 'fresher', 'Education, projects and internships first; skills before experience.', { summary: 'Career objective', experience: 'Internships and experience' }),
  T('it-onepage', 'it', 'Senior IT, one page', 'compact', 'stack', 'Everything on one page for experienced engineers; stack first.', { skills: 'Tech stack' }),
  T('it-sidebar', 'it', 'IT two-column', 'sidebar', 'sidebar', 'Stack and contact in a side column. Looks good to people; ATS may misread columns, so use it for emailing directly.'),
  // Supply chain / Operations
  T('ops-results', 'ops', 'Supply chain: results first', 'modern', 'results', 'Key results (cost saved, inventory turns, on-time delivery) before the job history.', { skills: 'Core competencies', achievements: 'Key results' }),
  T('ops-classic', 'ops', 'Operations: classic', 'classic', 'hybrid', 'Core competencies (procurement, logistics, ERP) then experience; classic layout.', { skills: 'Core competencies' }),
  // Sales / Marketing
  T('sales-numbers', 'sales', 'Sales: targets and numbers', 'banded', 'results', 'Targets met, revenue and growth up front, then experience.', { achievements: 'Sales achievements' }),
  T('mkt-modern', 'sales', 'Marketing: campaigns', 'modern', 'hybrid', 'Skills and campaign results (leads, ROI, reach) first.', { achievements: 'Campaign results' }),
  // Finance
  T('fin-qualified', 'finance', 'Finance: qualifications first', 'finance', 'certsFirst', 'CA, CFA or CMA and certifications at the top; conservative serif.', { certifications: 'Qualifications and certifications' }),
  T('fin-analyst', 'finance', 'Finance: analyst', 'minimal', 'standard', 'Clean layout with tools (Excel, SAP, Power BI) and results in numbers.'),
  // HR / Admin
  T('hr-core', 'hr', 'HR: core skills first', 'modern', 'hybrid', 'Hiring, payroll and compliance skills first, then experience.', { skills: 'Core HR skills' }),
  T('hr-classic', 'hr', 'HR / Admin: classic', 'classic', 'standard', 'Classic one-column layout for HR and admin roles.'),
  // Freshers (non-IT)
  T('fresher', 'fresher', 'Fresher: education first', 'modern', 'fresher', 'Education, projects and internships first, because there is little job history yet.', { summary: 'Career objective', experience: 'Internships and experience' }),
  T('fresher-minimal', 'fresher', 'Fresher: minimal', 'minimal', 'fresher', 'Simple black and white, education and projects first.', { summary: 'Career objective', experience: 'Internships and experience' }),
  T('sidebar', 'any', 'Two-column sidebar', 'sidebar', 'sidebar', 'Contact and skills in a side column. Looks good to people; ATS may misread columns, so use it for emailing directly.'),
];
export const CV_FIELDS = { all: 'All fields', it: 'IT / Software', any: 'Any field', ops: 'Supply chain / Operations', sales: 'Sales / Marketing', finance: 'Finance', hr: 'HR / Admin', fresher: 'Freshers' };

const tpl = (id) => CV_TEMPLATES.find((t) => t.id === id) || CV_TEMPLATES[0];
export function sectionOrder(id) { return tpl(id).order; }
export function sectionTitle(id, key) {
  return tpl(id).titles[key] || { summary: 'Summary', skills: 'Skills', experience: 'Experience', projects: 'Projects', education: 'Education', certifications: 'Certifications', achievements: 'Achievements', languages: 'Languages' }[key];
}
export const templateStyle = (id) => tpl(id).style;

// What a strong CV needs and what is still missing or weak, so the app can ask only for that
export function cvGaps(doc) {
  const gaps = [];
  const add = (field, text) => gaps.push({ field, text });
  if (!doc.name || doc.name === 'Your name') add('name', 'Your full name');
  if (!doc.contact.some((c) => /@/.test(c))) add('email', 'Email address');
  if (!doc.contact.some((c) => /\d{10}|\+\d/.test(c.replace(/[\s-]/g, '')))) add('phone', 'Mobile number');
  if (!doc.contact.some((c) => /linkedin\.com/i.test(c))) add('linkedin', 'LinkedIn profile link (recruiters check it)');
  if (!doc.headline) add('headline', 'Current title, e.g. "Senior .NET Developer · 9 years"');
  if (String(doc.summary || '').split(/[.!?]/).filter((x) => x.trim().length > 10).length < 2) add('summary', 'A 2–3 line summary at the top (recruiters read this first)');
  if ((doc.skills || []).length < 6) add('skills', 'At least 6 key skills');
  if (!doc.experience.length) add('experience', 'Work experience: title, company, dates and what you did');
  for (const [i, e] of doc.experience.entries()) {
    if (!e.period) add(`experience.${i}`, `Dates for "${e.heading}"`);
    if (e.lines.length < 2) add(`experience.${i}`, `2–5 bullet points for "${e.heading}"`);
  }
  if (doc.experience.length && !doc.experience.some((e) => e.lines.some((l) => /\d/.test(l)))) add('numbers', 'Numbers in your achievements, e.g. "cut cost by 30%", "team of 5"');
  if (!(doc.education || []).length) add('education', 'Education (degree, college, year)');
  return gaps;
}

// One-page version: the 4 latest jobs with up to 4 points each; older jobs in one line each.
// Multi-page templates keep everything.
export function fitOnePage(doc) {
  const d = { ...doc, experience: doc.experience.slice(0, 4).map((e) => ({ ...e, lines: e.lines.slice(0, 4) })) };
  const older = doc.experience.slice(4);
  if (older.length) d.earlier = older.map((e) => [e.heading, e.period && `(${e.period})`].filter(Boolean).join(' '));
  d.projects = (doc.projects || []).slice(0, 3);
  d.certifications = (doc.certifications || []).slice(0, 5);
  d.achievements = (doc.achievements || []).slice(0, 3);
  return d;
}
