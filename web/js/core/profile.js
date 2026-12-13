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
    if (l.length > 90 || !TITLE_RE.test(l)) continue;
    const t = cleanTitle(l);
    if (t.length < 4 || t.split(' ').length > 6 || !TITLE_RE.test(t)) continue;
    if (!titles.some((x) => x.toLowerCase() === t.toLowerCase())) titles.push(t);
    if (titles.length >= 5) break;
  }

  const skills = findSkills(text);
  const keywords = [...new Set(titles.slice(0, 3).map((t) => t.replace(/\b(senior|sr\.?|junior|jr\.?|trainee)\b/gi, '').trim()))].filter((t) => t.length > 3);
  if (!keywords.length && skills.length) keywords.push(...skills.slice(0, 2));
  return { name, email, phone, totalYears, titles, skills, suggestedKeywords: keywords.slice(0, 3) };
}

// Identify a file by its first bytes, never by its extension
export function sniffType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'pdf';
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return 'docx';
  if (!b.subarray(0, 4096).includes(0)) return 'txt';
  return null;
}
