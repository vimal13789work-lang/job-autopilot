// Course feed: extra Skill Hub courses published as a JSON file next to the app (courses-feed.json).
// The file can be updated on the server at any time, so new courses appear without an app update.
// Everything from the feed is validated here; anything unexpected is dropped, never shown.
import { SKILLS } from './skills-data.js';

const LEVELS = ['beginner', 'intermediate', 'advanced'];
const CREDENTIALS = ['certificate', 'credly', 'badge', 'exam', 'none'];
const FORMATS = ['course', 'docs', 'video', 'exam'];
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const NEW_DAYS = 60;

export function parseFeed(data, { knownIds = [] } = {}) {
  const known = new Set(knownIds);
  const seen = new Set();
  const list = Array.isArray(data?.courses) ? data.courses.slice(0, 500) : [];
  const courses = [];
  for (const raw of list) {
    const id = str(raw?.id, 80);
    const title = str(raw?.title, 160);
    const provider = str(raw?.provider, 80);
    let url = null;
    try { const u = new URL(str(raw?.url, 500)); if (u.protocol === 'https:') url = u.href; } catch { /* dropped below */ }
    const skills = (Array.isArray(raw?.skills) ? raw.skills : []).filter((s) => typeof s === 'string' && Object.hasOwn(SKILLS, s));
    if (!/^[a-z0-9-]+$/.test(id) || !title || !provider || !url || !skills.length || known.has(id) || seen.has(id)) continue;
    seen.add(id);
    const addedAt = /^\d{4}-\d{2}-\d{2}$/.test(raw?.addedAt) ? raw.addedAt : null;
    const hours = Number(raw?.hours);
    courses.push({
      id, title, provider, url, skills,
      level: LEVELS.includes(raw?.level) ? raw.level : 'beginner',
      cost: raw?.cost === 'paid' ? 'paid' : 'free',
      price: str(raw?.price, 200) || (raw?.cost === 'paid' ? 'Paid' : 'Free'),
      credential: CREDENTIALS.includes(raw?.credential) ? raw.credential : 'none',
      credentialNote: str(raw?.credentialNote, 300),
      format: FORMATS.includes(raw?.format) ? raw.format : 'course',
      lang: (Array.isArray(raw?.lang) ? raw.lang : ['en']).filter((l) => typeof l === 'string' && /^[a-z]{2}$/.test(l)).slice(0, 5),
      hours: Number.isFinite(hours) && hours > 0 && hours < 1000 ? hours : undefined,
      popular: raw?.popular === true,
      addedAt, fromFeed: true,
    });
  }
  return { updated: /^\d{4}-\d{2}-\d{2}$/.test(data?.updated) ? data.updated : null, courses };
}

// "New" badge for courses added to the feed in the last 60 days
export function isNewCourse(c, now = Date.now()) {
  if (!c?.addedAt) return false;
  const t = Date.parse(`${c.addedAt}T00:00:00Z`);
  return Number.isFinite(t) && now - t >= 0 && now - t <= NEW_DAYS * 864e5;
}
