// Job tracker helpers: search, sorting, CSV export, company history and the getting-started checklist.
// Pure functions (no DOM), tested in Node.

export const JOB_SORTS = { score: 'Best match', newest: 'Newest first', oldest: 'Oldest first', company: 'Company A to Z', salary: 'Highest salary' };

export function searchJobs(list, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;
  const words = q.split(/\s+/);
  return list.filter((j) => {
    const text = [j.title, j.company, j.location, j.salary, ...(j.matched || []), ...(j.missing || []), j.notes].filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export function sortJobs(list, sort = 'score', filter = '') {
  const t = (j) => Date.parse(filter === 'applied' ? j.appliedAt || j.foundAt : j.foundAt) || 0;
  const by = {
    score: (a, b) => (filter === 'applied' ? t(b) - t(a) : (b.score || 0) - (a.score || 0)),
    newest: (a, b) => t(b) - t(a),
    oldest: (a, b) => t(a) - t(b),
    company: (a, b) => String(a.company || '').localeCompare(String(b.company || '')) || (b.score || 0) - (a.score || 0),
  }[sort] || ((a, b) => (b.score || 0) - (a.score || 0));
  return [...list].sort(by);
}

// Spreadsheet-safe CSV cell: quotes when needed, and a leading ' stops formula injection
export function csvCell(v) {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function jobsCsv(list, statusLabels = {}) {
  const head = ['Title', 'Company', 'Location', 'Status', 'Match %', 'Found', 'Applied', 'Interview', 'Followed up', 'Salary', 'Link', 'Notes'];
  const d = (iso) => (iso ? String(iso).slice(0, 10) : '');
  const rows = list.map((j) => [j.title, j.company, j.location, statusLabels[j.status] || j.status, j.score ?? '', d(j.foundAt), d(j.appliedAt), d(j.interviewAt), d(j.followedUpAt), j.salary, j.url, j.notes]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

// Other applications to the same company (case and spacing ignored)
export function companyHistory(list, job) {
  const norm = (c) => String(c || '').toLowerCase().replace(/\b(pvt|private|ltd|limited|inc|llp|technologies|solutions)\b|[^a-z0-9]/g, '');
  const key = norm(job.company);
  if (!key) return [];
  return list.filter((j) => j.id !== job.id && norm(j.company) === key && ['applied', 'interview', 'offer', 'rejected'].includes(j.status));
}

export function jobSummary(j) {
  return [`${j.title} — ${j.company}`, [j.location, j.salary].filter(Boolean).join(' · '), j.score != null ? `Match with my CV: ${j.score}%` : '', j.url || ''].filter(Boolean).join('\n');
}

// Best course (free first, then shortest) for each skill a job asks for and the CV lacks
export function coursesForSkills(skills, courses, ranked = courses) {
  const order = new Map(ranked.map((c, i) => [c.id, i]));
  return skills.slice(0, 6).map((skill) => {
    const options = courses.filter((c) => c.skills.includes(skill) && c.format !== 'exam')
      .sort((a, b) => (a.cost === 'free' ? 0 : 1) - (b.cost === 'free' ? 0 : 1) || (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999) || (a.hours || 99) - (b.hours || 99));
    return { skill, course: options[0] || null };
  });
}

// Getting-started checklist for the home page
export function setupSteps(state, { providersReady = false } = {}) {
  const jobs = Object.values(state.jobs || {});
  return [
    { id: 'cv', text: 'Upload your CV', done: Boolean(state.profile), href: '#cv' },
    { id: 'keywords', text: 'Check job titles and cities', done: Boolean(state.settings?.keywords?.length && state.settings?.locations?.length), href: '#settings' },
    { id: 'key', text: 'Turn on a job source (LinkedIn and Naukri need no key)', done: providersReady, href: '#settings' },
    { id: 'search', text: 'Run your first search', done: Boolean(state.lastSearchAt) || jobs.length > 0, href: '#jobs' },
    { id: 'apply', text: 'Apply to your first job', done: jobs.some((j) => j.appliedAt), href: '#jobs/shortlisted' },
    { id: 'learn', text: 'Start a course in the Skill Hub', done: Object.keys(state.learning?.courses || {}).length > 0, href: '#hub' },
  ];
}

export function upcomingWeek(items, now = Date.now()) {
  return items.filter((x) => { const t = Date.parse(x.at); return t >= now - 3600e3 && t <= now + 7 * 86400e3; });
}
