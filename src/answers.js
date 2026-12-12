'use strict';
// Maps an application-form question to an answer, using only what the user provided or what the CV states plainly.
// It never guesses: with no answer it returns null and the job moves to "needs_attention".
const { findSkills } = require('./skills');

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').replace(/[*?:]/g, '').trim();

// Never auto-answered: personal/sensitive questions (only an explicit user answer is used)
const NEVER_AUTO = /gender|race|ethnic|religion|caste|disab|veteran|date of birth|\bdob\b|marital|aadhaar|aadhar|\bpan\b|passport/i;

function yesNo(v) { return v === 'Yes' || v === 'No' ? v : null; }

function resolve(question, { answers, profile }, { numeric = false } = {}) {
  const q = norm(question);
  if (!q) return null;

  // 1) The user's own saved answers take priority
  for (const c of answers.custom || []) {
    const cq = norm(c.question);
    if (cq && (q === cq || q.includes(cq) || cq.includes(q))) return c.answer;
  }
  if (NEVER_AUTO.test(q)) return null;

  const years = answers.totalYears ?? profile?.totalYears ?? null;
  const fmtNum = (n) => (n === null || n === undefined ? null : String(Math.round(n * 10) / 10));

  if (/mobile|phone|contact number/.test(q)) return answers.phone || profile?.phone || null;
  if (/how many years|years of (work )?experience|experience do you (currently )?have|total experience/.test(q)) {
    const skills = findSkills(q);
    if (skills.length) {
      const s = skills[0];
      if (answers.skillYears && answers.skillYears[s] !== undefined) return fmtNum(answers.skillYears[s]);
      // Skill in the CV: total experience; otherwise answer honestly with 0
      return (profile?.skills || []).includes(s) ? fmtNum(years) : '0';
    }
    return fmtNum(years);
  }
  if (/notice period/.test(q)) return answers.noticePeriodDays === null ? null : String(numeric ? answers.noticePeriodDays : `${answers.noticePeriodDays}`);
  if (/expected (ctc|salary|compensation)|salary expectation/.test(q)) return answers.expectedCtcLakh === null ? null : fmtLakh(answers.expectedCtcLakh, q, numeric);
  if (/current (ctc|salary|compensation)/.test(q)) return answers.currentCtcLakh === null ? null : fmtLakh(answers.currentCtcLakh, q, numeric);
  if (/(current|your) (city|location)|where are you (located|based)|^city$|^location( \(city\))?$/.test(q)) return answers.city || null;
  if (/legally authori[sz]ed|authori[sz]ed to work|eligible to work/.test(q)) return yesNo(answers.authorizedToWork);
  if (/sponsorship|visa/.test(q)) return yesNo(answers.needSponsorship);
  if (/relocat/.test(q)) return yesNo(answers.willingToRelocate);
  if (/on-?site|onsite|commut|work from (the )?office|hybrid/.test(q)) return yesNo(answers.comfortableOnsite);
  if (/bachelor|graduat|degree/.test(q)) return yesNo(answers.hasBachelors);
  return null;
}

// Answer in lakh if the question asks for lakh, otherwise in rupees
function fmtLakh(lakh, q, numeric) {
  if (/lakh|lpa|lac/.test(q)) return String(lakh);
  if (numeric || /inr|rupee|₹|annual|per annum/.test(q)) return String(Math.round(lakh * 100000));
  return String(lakh);
}

module.exports = { resolve, norm, NEVER_AUTO };
