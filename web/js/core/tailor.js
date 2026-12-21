// CV tailoring suggestions and cover-letter drafts for a specific job.
// Honest by design: it only highlights skills the CV already contains, and lists the rest as gaps.
import { findSkills, aliasesIn } from './skills.js';

export function tailorSuggestions(job, profile, cvText) {
  const jd = `${job.title} ${job.description || ''}`;
  const jobSkills = findSkills(jd);
  const mine = new Set(profile?.skills || []);
  const suggestions = [];

  // 1. Same skill, different wording: use the employer's exact term (ATS keyword match)
  for (const s of jobSkills.filter((x) => mine.has(x))) {
    const jobTerms = aliasesIn(s, jd);
    const cvTerms = aliasesIn(s, cvText);
    const missingTerms = jobTerms.filter((t) => !cvTerms.includes(t));
    if (missingTerms.length && cvTerms.length) {
      suggestions.push({ type: 'wording', skill: s, text: `Use the job's wording "${missingTerms[0]}" alongside "${cvTerms[0]}" in your CV.` });
    }
  }

  // 2. Title alignment
  const titleInCv = (profile?.titles || []).some((t) => t.toLowerCase() === String(job.title).toLowerCase());
  if (!titleInCv) suggestions.push({ type: 'title', text: `Mention the target role "${job.title}" in your CV summary, if it reflects your experience.` });

  // 3. Lead with the most relevant skills
  const matched = jobSkills.filter((x) => mine.has(x));
  if (matched.length) suggestions.push({ type: 'order', text: `Put ${listText(matched.slice(0, 4))} near the top of your skills section.` });

  // 4. Gaps: only add these if they are genuinely true for you
  const gaps = jobSkills.filter((x) => !mine.has(x));
  for (const g of gaps) suggestions.push({ type: 'gap', skill: g, text: `The job asks for ${g}. Add it only if you have real experience with it; otherwise consider learning it.` });

  const coverage = jobSkills.length ? Math.round((matched.length / jobSkills.length) * 100) : 0;
  return { coverage, matched, gaps, suggestions };
}

export function listText(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function coverLetter(job, profile, answers = {}, { tone = 'formal' } = {}) {
  const name = profile?.name || 'Your Name';
  const years = answers.totalYears ?? profile?.totalYears;
  const matched = findSkills(`${job.title} ${job.description || ''}`).filter((s) => (profile?.skills || []).includes(s)).slice(0, 4);
  const role = job.title || 'the role';
  const company = job.company || 'your company';
  const exp = years ? `${years} years of experience` : 'hands-on experience';
  const skills = matched.length ? ` working with ${listText(matched)}` : '';
  const recent = profile?.titles?.[0] ? ` as a ${profile.titles[0]}` : '';
  const notice = answers.noticePeriodDays !== null && answers.noticePeriodDays !== undefined
    ? ` My notice period is ${answers.noticePeriodDays} days.` : '';

  if (tone === 'short') {
    return `Hi,\n\nI'm interested in the ${role} position at ${company}. I bring ${exp}${skills}${recent}, which lines up well with what you're looking for.${notice} I'd welcome the chance to discuss how I can help your team.\n\nThanks,\n${name}${answers.phone ? `\n${answers.phone}` : ''}`;
  }
  return `Dear Hiring Manager,\n\nI am writing to apply for the ${role} position at ${company}. I bring ${exp}${skills}${recent}, and the requirements in your posting closely match the work I do every day.\n\n`
    + `In my recent work I have focused on delivering reliable, maintainable solutions, collaborating closely with stakeholders, and taking ownership from design to production. I would bring the same approach to ${company}.\n\n`
    + `I would welcome the opportunity to discuss how my experience can contribute to your team.${notice}\n\nKind regards,\n${name}${answers.phone ? `\n${answers.phone}` : ''}${profile?.email ? `\n${profile.email}` : ''}`;
}

// A CV tailored for one job, built only from what the CV already says: the target role in the headline,
// a summary that leads with the skills this job asks for, and the skills list reordered so those come
// first (using the job's own wording for the same skill). Nothing the CV does not contain is added.
export function tailoredCv(job, profile = {}, cvText = '') {
  const jd = `${job.title} ${job.description || ''}`;
  const jobSkills = findSkills(jd);
  const mine = profile.skills || [];
  const matched = jobSkills.filter((s) => mine.includes(s));
  const wording = (s) => aliasesIn(s, jd).find((t) => t.toLowerCase() !== s.toLowerCase() && !aliasesIn(s, cvText).includes(t));
  const skills = [...matched, ...mine.filter((s) => !matched.includes(s))].map((s) => { const w = matched.includes(s) && wording(s); return w ? `${s} (${w})` : s; });
  const years = Number.isFinite(profile.totalYears) && profile.totalYears > 0 ? profile.totalYears : null;
  const role = profile.titles?.[0] || 'Professional';
  const lead = matched.slice(0, 5);
  const summary = `${role}${years ? ` with ${years} years of experience` : ''}${lead.length ? `, with hands-on work in ${listText(lead)}` : ''}. Applying for the ${job.title} role${job.company ? ` at ${job.company}` : ''}.`;
  return { headline: [role, job.title && job.title.toLowerCase() !== role.toLowerCase() ? `Target role: ${job.title}` : null, years ? `${years} years of experience` : null].filter(Boolean).join(' · '),
    summary, skills, matched, gaps: jobSkills.filter((s) => !mine.includes(s)) };
}
