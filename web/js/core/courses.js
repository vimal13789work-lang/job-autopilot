// Skill Hub recommendations (pure functions, tested in Node).
export const CREDENTIAL_LABEL = {
  certificate: 'Certificate', credly: 'Credly badge', badge: 'Badge', exam: 'Certification exam', none: 'No certificate',
};
export const LEVELS = ['beginner', 'intermediate', 'advanced'];

// Score each course for this user:
//  +3 per skill it teaches that the user's matching jobs ask for and the CV lacks (gap)
//  +1 per skill the user already has (level up)
//  +1 if widely recognised
export function rankCourses(courses, { profileSkills = [], gaps = [] } = {}) {
  const have = new Set(profileSkills);
  const gapWeight = new Map(gaps.map((g, i) => [g.skill, Math.max(1, 3 - Math.floor(i / 5))])); // top gaps weigh most
  return courses.map((c) => {
    const gapSkills = c.skills.filter((s) => gapWeight.has(s));
    const haveSkills = c.skills.filter((s) => have.has(s));
    const score = gapSkills.reduce((a, s) => a + gapWeight.get(s), 0) * 3 + haveSkills.length + (c.popular ? 1 : 0);
    const group = gapSkills.length ? 'gap' : haveSkills.length ? 'levelup' : 'explore';
    return { ...c, score, group, gapSkills, haveSkills };
  }).sort((a, b) => b.score - a.score || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.title.localeCompare(b.title));
}

export function filterCourses(list, { cost = 'all', level = 'all', credentialOnly = false, query = '', lang = 'all' } = {}) {
  const q = query.trim().toLowerCase();
  return list.filter((c) => (cost === 'all' || c.cost === cost)
    && (level === 'all' || c.level === level)
    && (!credentialOnly || c.credential !== 'none')
    && (lang === 'all' || (c.lang || ['en']).includes(lang))
    && (!q || `${c.title} ${c.provider} ${c.skills.join(' ')}`.toLowerCase().includes(q)));
}
