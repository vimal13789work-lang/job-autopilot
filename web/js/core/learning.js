// Skill Hub learning features: paths, progress, study streaks and market demand. Pure functions.
const DAY = 86400000;

export const emptyLearning = () => ({ courses: {}, certs: [], goalMinutes: 30, log: {}, reminderAt: '', remindedOn: '' });

// Local calendar day key, e.g. 2026-12-13
export function dayKey(d = Date.now()) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

// Consecutive days (ending today, or yesterday if today's goal is not met yet) on which the goal was met
export function streak(log, goal, now = Date.now()) {
  const met = (t) => (log[dayKey(t)] || 0) >= goal;
  let t = met(now) ? now : now - DAY;
  let n = 0;
  while (met(t) && n < 3660) { n++; t -= DAY; }
  return n;
}

export function lastDays(log, days = 7, now = Date.now()) {
  return Array.from({ length: days }, (_, i) => {
    const t = now - (days - 1 - i) * DAY;
    return { day: dayKey(t), label: new Date(t).toLocaleDateString('en-IN', { weekday: 'short' }), minutes: log[dayKey(t)] || 0 };
  });
}

// Keep the log small: last 400 days
export function addMinutes(log, minutes, now = Date.now()) {
  const k = dayKey(now);
  const next = { ...log, [k]: Math.max(0, Math.min(24 * 60, (log[k] || 0) + minutes)) };
  const cutoff = dayKey(now - 400 * DAY);
  for (const key of Object.keys(next)) if (key < cutoff) delete next[key];
  return next;
}

// How relevant a path is to this user: skills they lack that jobs ask for weigh most
export function rankPaths(paths, { profileSkills = [], gaps = [] } = {}) {
  const have = new Set(profileSkills);
  const gapSet = new Set(gaps.slice(0, 15).map((g) => g.skill));
  return paths.map((p) => {
    const skills = [...new Set(p.steps.map((s) => s.skill))];
    const score = skills.filter((s) => gapSet.has(s)).length * 2 + skills.filter((s) => have.has(s)).length;
    return { ...p, score, gapSkills: skills.filter((s) => gapSet.has(s)) };
  }).sort((a, b) => b.score - a.score);
}

// Step states for a path: done (a course finished), have (skill already on the CV), or todo
// known: indexes of steps the user marked "I already know this"
export function pathProgress(path, { courseStatus = {}, profileSkills = [], courseById = {}, known = [] } = {}) {
  const have = new Set(profileSkills);
  const steps = path.steps.map((s, i) => {
    const courses = s.courses.map((id) => courseById[id]).filter(Boolean);
    const doneCourse = courses.find((c) => courseStatus[c.id]?.status === 'done');
    const started = courses.find((c) => courseStatus[c.id]?.status === 'started');
    // A skill already on the CV covers a learning step, but not a certification step (the exam is still to do)
    const isExam = courses[0] && (courses[0].format === 'exam' || courses[0].credential === 'exam');
    const state = doneCourse ? 'done' : started ? 'started' : known.includes(i) ? 'known' : have.has(s.skill) && !isExam ? 'have' : 'todo';
    return { ...s, index: i, courses, state, hours: courses[0]?.hours || 0 };
  });
  const finished = steps.filter((s) => ['done', 'have', 'known'].includes(s.state)).length;
  return {
    steps,
    finished,
    total: steps.length,
    percent: steps.length ? Math.round((finished / steps.length) * 100) : 0,
    hoursLeft: steps.filter((s) => s.state === 'todo' || s.state === 'started').reduce((n, s) => n + s.hours, 0),
    next: steps.find((s) => s.state === 'started') || steps.find((s) => s.state === 'todo') || null,
  };
}

// Skills that recent jobs ask for, with whether the user has them
export function skillDemand(jobs, { profileSkills = [], days = 30, now = Date.now() } = {}) {
  const have = new Set(profileSkills);
  const recent = jobs.filter((j) => !j.foundAt || now - Date.parse(j.foundAt) <= days * DAY);
  const counts = new Map();
  for (const j of recent) for (const s of new Set([...(j.matched || []), ...(j.missing || [])])) counts.set(s, (counts.get(s) || 0) + 1);
  return {
    jobs: recent.length,
    skills: [...counts.entries()]
      .map(([skill, count]) => ({ skill, count, share: recent.length ? Math.round((count / recent.length) * 100) : 0, have: have.has(skill) }))
      .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill)),
  };
}

// Plain-text list of certificates, ready to paste into a CV
export function certsForCv(certs) {
  return [...certs]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .map((c) => {
      const when = c.date ? new Date(`${c.date}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '';
      return `• ${c.title}${c.issuer ? ` (${c.issuer})` : ''}${when ? ` — ${when}` : ''}${c.url ? ` — ${c.url}` : ''}`;
    })
    .join('\n');
}

// True when a daily study reminder is due now
export function reminderDue(learning, now = Date.now()) {
  if (!learning?.reminderAt || learning.remindedOn === dayKey(now)) return false;
  if (Array.isArray(learning.studyDays) && !learning.studyDays.includes(new Date(now).getDay())) return false;
  const [h, m] = learning.reminderAt.split(':').map(Number);
  const d = new Date(now);
  return d.getHours() * 60 + d.getMinutes() >= h * 60 + m && (learning.log?.[dayKey(now)] || 0) < learning.goalMinutes;
}
