// Skill detection shared with the desktop version (taxonomy generated from src/skills.js).
import { SKILLS } from './skills-data.js';

export { SKILLS };

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const compiled = Object.entries(SKILLS).map(([name, aliases]) => ({
  name,
  // Word-boundary match so "java" does not match "javascript", while "c#" and ".net" still work
  res: aliases.map((a) => new RegExp(`(^|[^a-z0-9+#.])${escapeRe(a)}(?=$|[^a-z0-9+#])`, 'i')),
}));

export function findSkills(text) {
  const t = String(text || '').toLowerCase();
  return compiled.filter((s) => s.res.some((re) => re.test(t))).map((s) => s.name);
}

// Which aliases of a skill actually appear in a text (used for tailoring suggestions)
export function aliasesIn(skill, text) {
  const t = String(text || '').toLowerCase();
  return (SKILLS[skill] || []).filter((a) => new RegExp(`(^|[^a-z0-9+#.])${escapeRe(a)}(?=$|[^a-z0-9+#])`, 'i').test(t));
}
