// Skill Hub extras: pure functions (no DOM), shared by the web app and tested in Node.
import { dayKey, streak } from './learning.js';
import { SKILLS } from './skills.js';

const DAY = 86400000;
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DURATIONS = { all: [0, Infinity], short: [0, 5], medium: [5, 20], long: [20, Infinity] };
export const FORMATS = { course: 'Self-paced', docs: 'Docs', video: 'Videos', exam: 'Exam prep' };

// Default per-user Skill Hub data, merged into state.learning (older saves gain these keys)
export const hubDefaults = () => ({
  saved: {}, hidden: {}, ratings: {}, notes: {}, progress: {}, targets: {}, courseMinutes: {},
  custom: [], prefs: {}, pinnedPath: '', known: {}, studyDays: [0, 1, 2, 3, 4, 5, 6],
  timerStartedAt: null, timerGoal: 0, timerCourse: '', ivChecks: {}, journal: {}, skillRatings: {}, learnedLog: [],
  practised: {}, answers: {}, myQuestions: [], interviews: [], star: { s: '', t: '', a: '', r: '' },
});

// ---------- Courses ----------
export function courseFilter(list, f = {}, L = {}) {
  const [minH, maxH] = DURATIONS[f.duration] || DURATIONS.all;
  return list.filter((c) => (!f.skill || f.skill === 'all' || c.skills.includes(f.skill))
    && (!f.provider || f.provider === 'all' || c.provider === f.provider)
    && (!f.format || f.format === 'all' || (c.format || 'course') === f.format)
    && (!f.duration || f.duration === 'all' || ((c.hours || 0) > 0 && c.hours > minH && c.hours <= maxH))
    && (!f.savedOnly || L.saved?.[c.id])
    && (!f.hideDone || L.courses?.[c.id]?.status !== 'done')
    && (f.showHidden ? true : !L.hidden?.[c.id]));
}

export function sortCourses(list, sort = 'match', L = {}) {
  const by = {
    match: null,
    short: (a, b) => (a.hours || 999) - (b.hours || 999),
    free: (a, b) => (a.cost === 'free' ? 0 : 1) - (b.cost === 'free' ? 0 : 1) || (b.score || 0) - (a.score || 0),
    popular: (a, b) => (b.popular ? 1 : 0) - (a.popular ? 1 : 0) || (b.score || 0) - (a.score || 0),
    rating: (a, b) => (L.ratings?.[b.id] || 0) - (L.ratings?.[a.id] || 0),
    az: (a, b) => a.title.localeCompare(b.title),
  }[sort];
  return by ? [...list].sort(by) : list;
}

export const providers = (courses) => [...new Set(courses.map((c) => c.provider))].sort((a, b) => a.localeCompare(b));
export const courseSkills = (courses) => [...new Set(courses.flatMap((c) => c.skills))].sort((a, b) => a.localeCompare(b));

// A course the user adds: https link only, known skills only, sensible limits
export function makeCustomCourse({ title, url, skills = [], hours, level = 'beginner', cost = 'free' }, now = Date.now()) {
  const t = String(title || '').trim().slice(0, 120);
  if (!t) throw new Error('Enter the course name');
  let u;
  try { u = new URL(String(url || '').trim()); } catch { throw new Error('Enter the course link (https://...)'); }
  if (u.protocol !== 'https:') throw new Error('The link must start with https://');
  const sk = [...new Set(skills)].filter((s) => SKILLS[s]);
  if (!sk.length) throw new Error('Choose at least one skill');
  const hrs = Math.max(0, Math.min(1000, Math.round(Number(hours) || 0)));
  return {
    id: `my-${now.toString(36)}`, title: t, provider: 'Added by you', url: u.href, level: ['beginner', 'intermediate', 'advanced'].includes(level) ? level : 'beginner',
    cost: cost === 'paid' ? 'paid' : 'free', price: cost === 'paid' ? 'Paid' : 'Free', credential: 'none', credentialNote: 'Your own course.',
    skills: sk, hours: hrs, format: 'course', lang: ['en'], popular: false, custom: true,
  };
}

// Days needed to finish the rest of a course at the daily goal (study days only)
export function finishEstimate(course, { percent = 0, goalMinutes = 30, studyDays = 7 } = {}, now = Date.now()) {
  if (!course?.hours) return null;
  const minutesLeft = Math.max(0, course.hours * 60 * (1 - Math.min(100, Math.max(0, percent)) / 100));
  const perWeek = Math.max(1, goalMinutes) * Math.max(1, studyDays);
  const days = Math.ceil((minutesLeft / perWeek) * 7);
  return { days, date: dayKey(now + days * DAY), minutesLeft: Math.round(minutesLeft) };
}

export function targetStatus(target, now = Date.now()) {
  if (!target) return null;
  const left = Math.round((Date.parse(`${target}T23:59:59`) - now) / DAY);
  return { left, overdue: left < 0, soon: left >= 0 && left <= 3 };
}

export function compareRows(courses, L = {}) {
  const rows = [
    ['Provider', (c) => c.provider], ['Level', (c) => c.level], ['Hours', (c) => (c.hours ? `~${c.hours}` : '-')],
    ['Cost', (c) => c.price], ['Certificate', (c) => c.credential], ['Skills', (c) => c.skills.join(', ')],
    ['Language', (c) => (c.lang || ['en']).map((l) => (l === 'hi' ? 'Hindi' : 'English')).join(', ')],
    ['Your rating', (c) => (L.ratings?.[c.id] ? '★'.repeat(L.ratings[c.id]) : '-')],
  ];
  return rows.map(([label, f]) => [label, ...courses.map(f)]);
}

export function shareText(c) {
  return `${c.title} (${c.provider}) — ${c.cost === 'free' ? 'free' : c.price}. ${c.url}`;
}

// ---------- Paths ----------
export function pathEta(hoursLeft, { goalMinutes = 30, studyDays = 7 } = {}) {
  if (!hoursLeft) return 0;
  return Math.ceil((hoursLeft * 60) / (Math.max(1, goalMinutes) * Math.max(1, studyDays)));
}

// Pinned path first, then skill-gap score; among equal scores, paths leading to the CV's job titles first
export function arrangePaths(ranked, { titles = [], pinned = '' } = {}) {
  const t = titles.map((x) => x.toLowerCase()).filter(Boolean);
  const roleHit = (p) => (p.roles || []).some((r) => t.some((x) => x.includes(r.toLowerCase()) || r.toLowerCase().includes(x)));
  return ranked.map((p) => ({ ...p, roleMatch: roleHit(p) }))
    .sort((a, b) => (b.id === pinned) - (a.id === pinned) || b.score - a.score || b.roleMatch - a.roleMatch);
}

// ---------- Study tracking ----------
export const totalMinutes = (log) => Object.values(log || {}).reduce((a, b) => a + b, 0);
export const daysStudied = (log) => Object.values(log || {}).filter((m) => m > 0).length;

export function longestStreak(log, goal) {
  const days = Object.keys(log || {}).filter((k) => log[k] >= goal).sort();
  let best = 0; let run = 0; let prev = null;
  for (const k of days) {
    const t = Date.parse(`${k}T12:00:00`);
    run = prev !== null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = t;
  }
  return best;
}

export function weekSummary(log, { goalMinutes = 30, studyDays = [0, 1, 2, 3, 4, 5, 6] } = {}, now = Date.now()) {
  const d = new Date(now);
  const monday = now - ((d.getDay() + 6) % 7) * DAY;
  let minutes = 0;
  for (let i = 0; i < 7; i++) minutes += log?.[dayKey(monday + i * DAY)] || 0;
  const goal = goalMinutes * studyDays.length;
  return { minutes, goal, percent: goal ? Math.min(100, Math.round((minutes / goal) * 100)) : 0 };
}

// Last n days as cells with an intensity level 0–4 relative to the goal
export function heatmap(log, goalMinutes = 30, days = 30, now = Date.now()) {
  return Array.from({ length: days }, (_, i) => {
    const t = now - (days - 1 - i) * DAY;
    const m = log?.[dayKey(t)] || 0;
    const level = m <= 0 ? 0 : m < goalMinutes / 2 ? 1 : m < goalMinutes ? 2 : m < goalMinutes * 2 ? 3 : 4;
    return { day: dayKey(t), minutes: m, level };
  });
}

export function addCourseMinutes(map, id, minutes) {
  if (!id) return map;
  return { ...map, [id]: Math.max(0, (map?.[id] || 0) + minutes) };
}

export const studyDayToday = (studyDays, now = Date.now()) => !studyDays || studyDays.includes(new Date(now).getDay());

export function timerMinutes(startedAt, now = Date.now()) {
  if (!startedAt) return 0;
  return Math.max(0, Math.min(12 * 60, Math.floor((now - Date.parse(startedAt)) / 60000)));
}

// ---------- Achievements ----------
export function achievements(L, now = Date.now()) {
  const done = Object.values(L.courses || {}).filter((c) => c.status === 'done').length;
  const total = totalMinutes(L.log);
  const best = Math.max(longestStreak(L.log, L.goalMinutes || 30), streak(L.log || {}, L.goalMinutes || 30, now));
  const practised = Object.keys(L.practised || {}).length;
  const list = [
    ['first-step', 'First step', 'Start your first course', Object.keys(L.courses || {}).length >= 1],
    ['finisher', 'Finisher', 'Complete a course', done >= 1],
    ['five-courses', 'Course collector', 'Complete 5 courses', done >= 5],
    ['streak-3', 'On a roll', 'Reach your daily goal 3 days in a row', best >= 3],
    ['streak-7', 'Week warrior', 'Reach your daily goal 7 days in a row', best >= 7],
    ['streak-30', 'Unstoppable', 'Reach your daily goal 30 days in a row', best >= 30],
    ['hours-10', '10 hours', 'Study for 10 hours in total', total >= 600],
    ['hours-50', '50 hours', 'Study for 50 hours in total', total >= 3000],
    ['certified', 'Certified', 'Add your first certificate', (L.certs || []).length >= 1],
    ['practice-20', 'Interview ready', 'Practise 20 interview questions', practised >= 20],
    ['new-skill', 'New skill', 'Add a skill from a finished course', (L.learnedLog || []).length >= 1],
    ['journal-5', 'Reflective', 'Write 5 study journal entries', Object.keys(L.journal || {}).length >= 5],
  ];
  return list.map(([id, title, how, got]) => ({ id, title, how, got: Boolean(got) }));
}

// ---------- Certificates ----------
export function certStatus(cert, now = Date.now()) {
  if (!cert?.expires) return null;
  const end = Date.parse(`${cert.expires}-28T23:59:59`);
  const left = Math.round((end - now) / DAY);
  return left < 0 ? 'expired' : left <= 60 ? 'soon' : 'valid';
}

export function certsForLinkedIn(certs) {
  return [...certs].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).map((c) => [
    `Name: ${c.title}`, c.issuer && `Issuing organization: ${c.issuer}`, c.date && `Issue date: ${c.date}`,
    c.expires && `Expiration date: ${c.expires}`, c.credentialId && `Credential ID: ${c.credentialId}`, c.url && `Credential URL: ${c.url}`,
  ].filter(Boolean).join('\n')).join('\n\n');
}

// ---------- Reports ----------
const csvCell = (v) => {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // stop spreadsheet formula injection
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function learningCsv(courses, L) {
  const head = ['Course', 'Provider', 'Status', 'Progress %', 'Minutes logged', 'Your rating', 'Target date', 'Link'];
  const rows = courses.filter((c) => L.courses?.[c.id] || L.courseMinutes?.[c.id] || L.saved?.[c.id]).map((c) => [
    c.title, c.provider, L.courses?.[c.id]?.status || (L.saved?.[c.id] ? 'saved' : ''), L.progress?.[c.id] ?? '',
    L.courseMinutes?.[c.id] || 0, L.ratings?.[c.id] || '', L.targets?.[c.id] || '', c.url,
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

export function monthlyReport(L, courses, now = Date.now()) {
  const d = new Date(now);
  const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const minutes = Object.entries(L.log || {}).filter(([k]) => k.startsWith(prefix)).reduce((a, [, m]) => a + m, 0);
  const days = Object.entries(L.log || {}).filter(([k, m]) => k.startsWith(prefix) && m > 0).length;
  const doneNow = courses.filter((c) => L.courses?.[c.id]?.status === 'done' && String(L.courses[c.id].at || '').startsWith(prefix)).map((c) => c.title);
  const certs = (L.certs || []).filter((c) => c.date === prefix).map((c) => c.title);
  const month = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  return [
    `My learning in ${month}`,
    `• Studied ${Math.floor(minutes / 60)} h ${minutes % 60} min on ${days} day${days === 1 ? '' : 's'}`,
    `• Courses completed: ${doneNow.length ? doneNow.join('; ') : 'none yet'}`,
    `• Certificates earned: ${certs.length ? certs.join('; ') : 'none yet'}`,
    `• Interview questions practised so far: ${Object.keys(L.practised || {}).length}`,
  ].join('\n');
}

// ---------- Interview prep ----------
export const qKey = (skill, q) => `${skill}::${q}`.slice(0, 300);

export function practiceStats(groups, practised = {}) {
  return Object.fromEntries(Object.entries(groups).map(([skill, qs]) => [skill, { done: qs.filter(([q]) => practised[qKey(skill, q)]).length, total: qs.length }]));
}

export function searchQuestions(groups, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return groups;
  const out = {};
  for (const [skill, qs] of Object.entries(groups)) {
    const hit = skill.toLowerCase().includes(q) ? qs : qs.filter(([a, b]) => `${a} ${b}`.toLowerCase().includes(q));
    if (hit.length) out[skill] = hit;
  }
  return out;
}

// Pick n questions for a mock interview, preferring ones not practised yet. rnd is injectable for tests.
export function mockSet(groups, skills, n = 5, practised = {}, rnd = Math.random) {
  const pool = skills.flatMap((s) => (groups[s] || []).map(([q, hint]) => ({ skill: s, q, hint, done: Boolean(practised[qKey(s, q)]) })));
  const shuffled = pool.map((x) => ({ x, k: rnd() + (x.done ? 1 : 0) })).sort((a, b) => a.k - b.k).map((y) => y.x);
  return shuffled.slice(0, n);
}

// Skills with the most unpractised questions, to focus on next
export function weakSkills(stats, skills) {
  return skills.filter((s) => stats[s]).map((s) => ({ skill: s, left: stats[s].total - stats[s].done }))
    .filter((x) => x.left > 0).sort((a, b) => b.left - a.left).slice(0, 3);
}

export const starText = (s) => [['Situation', s.s], ['Task', s.t], ['Action', s.a], ['Result', s.r]]
  .filter(([, v]) => v && v.trim()).map(([k, v]) => `${k}: ${v.trim()}`).join('\n');

export const PREP_CHECKLIST = [
  'Read the job description again and match it to your CV',
  'Research the company: products, news, competitors',
  'Prepare 3 STAR stories from your own work',
  'Revise the main skills the job asks for',
  'Prepare 3 questions to ask the interviewer',
  'Check the time, link or address, and test camera and mic',
  'Keep your CV, ID and documents ready',
];

export function interviewCountdown(iv, now = Date.now()) {
  const t = Date.parse(iv.at);
  if (Number.isNaN(t)) return null;
  const days = Math.ceil((t - now) / DAY);
  const done = PREP_CHECKLIST.filter((_, i) => iv.checks?.[i]).length;
  return { days, past: t < now, done, total: PREP_CHECKLIST.length };
}

// Upcoming interviews from both the prep list and the job tracker, soonest first
export function upcomingInterviews(list, jobs, now = Date.now()) {
  const fromJobs = jobs.filter((j) => j.interviewAt && Date.parse(j.interviewAt) >= now - DAY && j.status === 'interview')
    .map((j) => ({ id: `job-${j.id}`, company: j.company, role: j.title, at: j.interviewAt, fromJob: true, jobId: j.id }));
  return [...list, ...fromJobs].filter((iv) => !Number.isNaN(Date.parse(iv.at))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// ---------- What to do next ----------
export function nextAction(L, { startedCourses = [], gapSkills = [], interviews = [], weak = [] } = {}, now = Date.now()) {
  const soon = interviews.find((iv) => { const c = interviewCountdown(iv, now); return c && !c.past && c.days <= 7; });
  if (soon) return { tab: 'interview', text: `Interview with ${soon.company || 'a company'} soon. Practise ${weak[0]?.skill || 'your questions'} today.` };
  const today = L.log?.[dayKey(now)] || 0;
  if (startedCourses.length && today < (L.goalMinutes || 30)) return { tab: 'progress', text: `Continue "${startedCourses[0].title}". ${Math.max(0, (L.goalMinutes || 30) - today)} minutes left for today's goal.` };
  if (!startedCourses.length && gapSkills.length) return { tab: 'courses', text: `Start a course for ${gapSkills[0]}, the skill your jobs ask for most.` };
  if (weak.length) return { tab: 'interview', text: `Practise ${weak[0].skill} questions: ${weak[0].left} not practised yet.` };
  return { tab: 'progress', text: 'Daily goal done. Write one line in your study journal.' };
}
