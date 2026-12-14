// One search box for everything (like the top search on LinkedIn or Naukri): jobs, courses,
// interview questions and app pages, grouped and ranked. Pure functions, tested in Node.

export const PAGES = [
  { title: 'Home', href: '#home', words: 'dashboard overview weekly chart summary' },
  { title: 'Jobs: new matches', href: '#jobs/new', words: 'jobs new matches approve dismiss' },
  { title: 'Jobs: approved', href: '#jobs/shortlisted', words: 'shortlisted approved apply' },
  { title: 'Jobs: applied', href: '#jobs/applied', words: 'applied applications follow up no reply' },
  { title: 'Jobs: interviews', href: '#jobs/interview', words: 'interview' },
  { title: 'Jobs: offers', href: '#jobs/offer', words: 'offer compare salary ctc hike' },
  { title: 'Skill Hub: courses', href: '#hub', tab: 'courses', words: 'courses learn certification certificate free paid' },
  { title: 'Skill Hub: learning paths', href: '#hub', tab: 'paths', words: 'paths roadmap role career' },
  { title: 'Skill Hub: my progress', href: '#hub', tab: 'progress', words: 'progress study timer streak goal journal achievements certificates' },
  { title: 'Skill Hub: interview prep', href: '#hub', tab: 'interview', words: 'interview questions mock star hr practise practice' },
  { title: 'CV and skills', href: '#cv', words: 'cv resume upload skills profile answers form ctc' },
  { title: 'Settings', href: '#settings', words: 'settings keywords cities locations api key theme dark notifications daily limit' },
  { title: 'Data and privacy', href: '#data', words: 'backup restore export delete privacy data' },
  { title: 'Plan and payment', href: '#plan', words: 'plan subscription payment upi coupon price trial' },
];

const norm = (s) => String(s || '').toLowerCase();

// Score: every word must appear; a match in the title counts more, a title that starts with the query most
function score(query, title, extra = '') {
  const q = norm(query).trim();
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const t = norm(title); const all = `${t} ${norm(extra)}`;
  if (!words.every((w) => all.includes(w))) return 0;
  return 1 + words.filter((w) => t.includes(w)).length * 2 + (t.startsWith(q) ? 3 : 0) + (t.includes(q) ? 2 : 0);
}

const top = (items, n) => items.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, n);

export function globalSearch(query, { jobs = [], courses = [], questions = {}, pages = PAGES } = {}, n = 5) {
  if (norm(query).trim().length < 2) return [];
  const groups = [
    ['Jobs', top(jobs.map((j) => ({ kind: 'job', id: j.id, title: j.title, sub: [j.company, j.location].filter(Boolean).join(' · '), score: score(query, `${j.title} ${j.company}`, [j.location, ...(j.matched || []), ...(j.missing || [])].join(' ')) })), n)],
    ['Courses', top(courses.map((c) => ({ kind: 'course', id: c.id, title: c.title, sub: `${c.provider} · ${c.cost === 'free' ? 'Free' : 'Paid'}`, score: score(query, c.title, `${c.provider} ${c.skills.join(' ')}`) })), n)],
    ['Interview questions', top(Object.entries(questions).flatMap(([skill, qs]) => qs.map(([q]) => ({ kind: 'question', skill, title: q, sub: skill, score: score(query, q, skill) }))), n)],
    ['Pages', top(pages.map((p) => ({ kind: 'page', href: p.href, tab: p.tab, title: p.title, sub: '', score: score(query, p.title, p.words) })), n)],
  ];
  return groups.filter(([, items]) => items.length).map(([label, items]) => ({ label, items }));
}

// How complete the user's setup is, with the next things to add (like a profile-strength meter)
export function profileStrength(state) {
  const p = state.profile; const a = state.answers || {}; const s = state.settings || {};
  const checks = [
    [Boolean(p), 'Upload your CV', '#cv', 25],
    [(p?.skills || []).length >= 8, 'List at least 8 skills on the CV page', '#cv', 15],
    [(s.keywords || []).length > 0 && (s.locations || []).length > 0, 'Add job titles and cities', '#settings', 15],
    [Boolean(a.phone) && a.totalYears != null && a.totalYears !== '', 'Add phone and years of experience', '#settings', 10],
    [Boolean(a.expectedCtc) && Boolean(a.earliestJoin), 'Fill expected CTC and joining time in the answer bank', '#cv', 10],
    [Boolean(a.linkedin), 'Add your LinkedIn link in the answer bank', '#cv', 10],
    [(state.learning?.certs || []).length > 0, 'Add a certificate in the Skill Hub', '#hub', 15],
  ];
  const percent = checks.reduce((sum, [ok, , , w]) => sum + (ok ? w : 0), 0);
  return { percent, next: checks.filter(([ok]) => !ok).map(([, text, href]) => ({ text, href })) };
}
