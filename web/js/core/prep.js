import { findSkills } from './skills.js';

// Interview prep built from the user's own CV and the chosen job: questions, offline answer
// scoring and session summaries. Works without any AI key. Pure functions, tested in Node.

const STOP = new Set(('a an the and or of to in on for with by from at as is are be was were it its this that these those your you how what why when which who ' +
  'use used using can will would should could do does did have has had about into than then them they their there here also e.g eg etc like such ' +
  'example examples real one two three some any all each more most very just only not no over under between keep give name').split(' '));
const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9#+.\s/-]/g, ' ').split(/[\s/-]+/).map((w) => w.replace(/^\.+|\.+$/g, '')).filter((w) => w.length > 2 && !STOP.has(w));
// Light stemming so "deployed", "deploying" and "deployment" match "deploy"
const stem = (w) => w.replace(/(ations?|ments?|ings?|ies|ed|es|s|ly)$/, '').slice(0, 7);

// ---------- Remove personal details before any text goes to an AI service ----------
export function redact(text, names = []) {
  let out = String(text || '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[phone]')
    .replace(/\+\d{1,3}[\s-]?\d{6,12}\b/g, '[phone]')
    .replace(/https?:\/\/\S+|(?:www\.)?(?:linkedin|github)\.com\/\S+/gi, '[link]')
    .replace(/\b\d{6}\b/g, '[pin]');
  // The person's name (full and each part of 3+ letters) is removed too
  for (const n of names.filter(Boolean)) {
    for (const part of [n, ...String(n).split(/\s+/)].filter((p) => p.length >= 3)) {
      out = out.replace(new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), '[name]');
    }
  }
  return out;
}

// ---------- Lines from the CV that an interviewer will ask about ----------
const ACTION = /\b(built|developed|designed|implemented|migrated|led|created|automated|optimi[sz]ed|reduced|improved|integrated|deployed|architected|delivered|owned|refactored|scaled|launched|set up|configured|managed)\b/i;
export function cvHighlights(cvText, max = 6) {
  const lines = String(cvText || '').split(/\r?\n/).map((l) => l.replace(/^[\s•▪◦●*\-–—>]+/, '').trim()).filter(Boolean);
  const scored = [];
  for (const l of lines) {
    if (l.length < 35 || l.length > 260 || !ACTION.test(l)) continue;
    let s = 1;
    if (/\d/.test(l)) s += 2; // numbers = measurable result, interviewers dig into those
    if (/%|\bx\b|\bms\b|\bhours?\b|\busers?\b|\bcrore|\blakh/i.test(l)) s += 1;
    if (/\b(led|architected|designed|owned)\b/i.test(l)) s += 1;
    scored.push({ line: l, s });
  }
  const seen = new Set();
  return scored.sort((a, b) => b.s - a.s).map((x) => x.line).filter((l) => { const k = l.slice(0, 40).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, max);
}

const shortLine = (l) => (l.length > 140 ? `${l.slice(0, 137).replace(/\s+\S*$/, '')}…` : l);

// ---------- Questions for this candidate and this job ----------
// rounds: 'technical' | 'hr' | 'mixed'. Returns [{ id, q, skill, why, cover, kind }]
export function cvQuestions(profile = {}, cvText = '', { job = null, interview = {}, general = [], hr = [], round = 'mixed', n = 8, practised = {}, rnd = Math.random } = {}) {
  const mine = profile.skills || [];
  const jobSkills = job ? [...(job.matched || []), ...(job.missing || [])] : [];
  const both = job ? (job.matched || []).filter((s) => mine.includes(s)) : [];
  const out = [];
  const add = (x) => { if (!out.some((o) => o.q === x.q)) out.push({ id: `${x.kind}:${x.skill}:${x.q}`.slice(0, 200), ...x }); };
  const tech = round !== 'hr';
  const soft = round !== 'technical';

  if (tech) {
    // 1. What they claimed on the CV: the most common source of deep questions
    for (const l of cvHighlights(cvText, 3)) {
      add({ kind: 'cv', skill: 'Your CV', q: `Your CV says: "${shortLine(l)}". Walk me through it.`, why: 'Interviewers pick lines from your CV and dig in.', cover: 'the problem, your own part, design choices and trade-offs, tools used, the measurable result, what you would do differently' });
    }
    // 2. Skills on both the CV and the job description first, then other CV skills
    const order = [...new Set([...both, ...(job ? [] : mine), ...mine])].filter((s) => interview[s]);
    const pick = (s) => {
      const list = (interview[s] || []).map(([q, cover]) => ({ q, cover, done: practised[`${s}::${q}`] ? 1 : 0, k: rnd() }));
      return list.sort((a, b) => a.done - b.done || a.k - b.k)[0];
    };
    for (const s of order.slice(0, 4)) {
      const x = pick(s);
      if (x) add({ kind: 'skill', skill: s, q: x.q, cover: x.cover, why: both.includes(s) ? 'On your CV and in this job description.' : 'A skill on your CV.' });
    }
    // 3. A gap the job asks for: how will they handle it?
    const gap = job ? (job.missing || []).find((s) => !mine.includes(s)) : null;
    if (gap) add({ kind: 'gap', skill: gap, q: `This role needs ${gap}, which is not on your CV. How would you get productive with it?`, why: 'The job asks for a skill your CV does not show.', cover: 'related experience you already have, how you learn new tools, a concrete plan for the first weeks, any course or side project already started' });
    // 4. Seniority
    if (profile.totalYears >= 6) add({ kind: 'cv', skill: 'Experience', q: `With ${profile.totalYears} years of experience, how do you guide junior developers and make design decisions?`, why: 'Expected at your level.', cover: 'code reviews, mentoring examples, how you weigh trade-offs, a decision you made and its outcome' });
    if (profile.certifications?.length) add({ kind: 'cv', skill: 'Certification', q: `You hold ${profile.certifications[0]}. Where have you used what it covers in real work?`, why: 'Certifications on a CV get checked.', cover: 'a real project where you used it, a concept from the exam explained simply, what you would do differently now' });
  }

  if (soft) {
    const prev = (profile.companies || [])[0];
    if (prev) add({ kind: 'hr', skill: 'HR', q: `What was your role at ${prev}, and why are you looking for a change?`, why: 'Asked in almost every interview.', cover: 'your main work and impact there, growth you want next, why this role fits; never complain about the employer' });
    if (job?.company) add({ kind: 'hr', skill: 'HR', q: `Why do you want to join ${job.company}?`, why: 'Shows whether you researched the company.', cover: 'what the company does, something specific you like about it, how your skills match this role' });
    for (const [q, cover] of [...general.slice(0, 3), ...hr.slice(0, 2)]) add({ kind: 'hr', skill: 'General', q, cover, why: 'Common in Indian interviews.' });
  }

  // Keep a balance: CV lines first, then the rest in their order, up to n
  return out.slice(0, n);
}

// ---------- Offline answer check ----------
// Splits "what to cover" into points and checks which ones the answer touches.
export function scoreAnswer(answer, cover) {
  const a = String(answer || '').trim();
  const points = String(cover || '').split(/[,;]|\band\b(?=\s+(?:a|the|your|how|what|why)\b)/i).map((p) => p.trim()).filter((p) => p.length > 2);
  const aStems = new Set(words(a).map(stem));
  const covered = []; const missing = [];
  // Ideas an answer can show without using the same words
  const hasNumber = /\d/.test(a);
  const hasTools = findSkills(a).length > 0;
  const firstPerson = /\b(i|my|me)\b/i.test(a);
  const implied = (p) => (/\b(result|measurable|impact|outcome|metric)/i.test(p) && hasNumber)
    || (/\b(tools?|stack|technolog)/i.test(p) && hasTools)
    || (/\b(your own (part|role)|your part|your role)\b/i.test(p) && firstPerson);
  for (const p of points) {
    const ks = [...new Set(words(p).map(stem))];
    const hit = ks.filter((k) => aStems.has(k)).length;
    const ok = implied(p) || (ks.length && hit >= 1 && hit / ks.length >= 0.34);
    (ok ? covered : missing).push(p);
  }
  const wc = a ? a.split(/\s+/).length : 0;
  const tips = [];
  if (wc < 40) tips.push('Too short: a good spoken answer is about 120–250 words (one to two minutes).');
  if (wc > 400) tips.push('Very long: keep it under about two minutes and stop at the result.');
  if (!/\d/.test(a) && wc >= 40) tips.push('Add a number: users, time saved, % improvement, team size.');
  if (wc >= 40 && !/\b(i|my)\b/i.test(a)) tips.push('Say what you did ("I built…", "I decided…"), not only what the team did.');
  if (/\b(we had a|situation|task|result)\b/i.test(a) === false && /tell me about a time|describe a time|walk me through/i.test(cover + a) && wc >= 40) tips.push('Use STAR: Situation, Task, Action, Result.');
  const cov = points.length ? covered.length / points.length : 0;
  const len = wc >= 80 && wc <= 400 ? 1 : wc >= 40 ? 0.6 : wc > 0 ? 0.3 : 0;
  const score = a ? Math.max(1, Math.min(10, Math.round(cov * 7 + len * 2 + (/\d/.test(a) ? 1 : 0)))) : 0;

  // What went well
  const strengths = covered.map((p) => `You covered: ${p}.`);
  if (/\d/.test(a) && wc >= 40) strengths.push('You gave numbers, which makes the answer believable.');
  if (/\b(i|my)\b/i.test(a) && wc >= 40) strengths.push('You spoke about your own part clearly.');
  if (wc >= 80 && wc <= 400) strengths.push('Good length for a spoken answer.');
  if (/\b(for example|e\.g\.|in my last project|in my project|at my)\b/i.test(a)) strengths.push('You used a real example.');
  // What to fix, and how
  const improve = missing.map((p) => ({ issue: `Missed: ${p}`, fix: `Add one or two sentences on ${p}, ideally with an example from your own work.` }));
  for (const t of tips) improve.push({ issue: t.split(':')[0], fix: t.includes(':') ? t.slice(t.indexOf(':') + 1).trim() : t });
  // What a good answer looks like, as an outline built from the points to cover
  const expected = points.map((p, i) => `${i + 1}. ${p.charAt(0).toUpperCase()}${p.slice(1)}`);
  return { score, covered, missing, tips, words: wc, strengths, improve, expected };
}

// ---------- Session summary ----------
export function sessionSummary(results = []) {
  const done = results.filter((r) => Number.isFinite(r.score));
  if (!done.length) return null;
  const avg = Math.round((done.reduce((s, r) => s + r.score, 0) / done.length) * 10) / 10;
  const bySkill = new Map();
  for (const r of done) { const v = bySkill.get(r.skill) || []; v.push(r.score); bySkill.set(r.skill, v); }
  const skills = [...bySkill.entries()].map(([skill, v]) => ({ skill, avg: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 })).sort((a, b) => a.avg - b.avg);
  return {
    avg, answered: done.length,
    level: avg >= 8 ? 'Ready' : avg >= 6 ? 'Almost ready' : avg >= 4 ? 'Needs practice' : 'Start with the basics',
    weakest: skills.filter((s) => s.avg < 6).map((s) => s.skill).slice(0, 3),
    skills,
  };
}

// Progress across sessions, newest last
export function prepTrend(history = [], n = 8) {
  return history.slice(-n).map((s) => ({ at: s.at, avg: s.avg, target: s.target || 'General' }));
}
