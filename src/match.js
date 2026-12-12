'use strict';
// Job ko CV se milakar 0-100 score.
const { findSkills } = require('./skills');

const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9#+. ]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
const STOP = new Set(['senior', 'sr', 'junior', 'jr', 'lead', 'the', 'and', 'of', 'for', 'with', 'in', 'ii', 'iii']);

function scoreJob(job, profile, keywords = []) {
  const mine = new Set(profile?.skills || []);
  const jobSkills = findSkills(`${job.title} ${job.description || ''}`);
  const matched = jobSkills.filter((s) => mine.has(s));
  const missing = jobSkills.filter((s) => !mine.has(s));

  // 70 points: skill overlap. 30 points: how closely the title matches the user's keywords/titles
  const skillPart = jobSkills.length ? (matched.length / jobSkills.length) * 70 : 0;
  const titleWords = new Set(words(job.title).filter((w) => !STOP.has(w)));
  const targets = [...keywords, ...(profile?.titles || [])].map((k) => words(k).filter((w) => !STOP.has(w)));
  let titlePart = 0;
  for (const t of targets) {
    if (!t.length) continue;
    const hit = t.filter((w) => titleWords.has(w)).length / t.length;
    titlePart = Math.max(titlePart, hit * 30);
  }
  return { score: Math.round(Math.min(100, skillPart + titlePart)), matched, missing };
}

module.exports = { scoreJob };
