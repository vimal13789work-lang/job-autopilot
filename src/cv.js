'use strict';
// Extract a profile from any CV (PDF/DOCX/TXT, any field).
const fs = require('node:fs');
const path = require('node:path');
const { findSkills } = require('./skills');

const TITLE_WORDS = [
  'developer', 'engineer', 'architect', 'manager', 'analyst', 'consultant', 'lead', 'executive', 'accountant',
  'designer', 'tester', 'administrator', 'officer', 'specialist', 'associate', 'coordinator', 'teacher', 'nurse',
  'technician', 'scientist', 'intern', 'programmer', 'representative', 'supervisor', 'head', 'director', 'trainer',
];
const TITLE_RE = new RegExp(`\\b(${TITLE_WORDS.join('|')})s?\\b`, 'i');

// Identify the real file type from its first bytes (never trust the extension)
function sniffType(buf) {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return 'docx';
  // Plain text: no NUL bytes
  if (!buf.subarray(0, 4096).includes(0)) return 'txt';
  return null;
}

async function extractText(file) {
  const buf = fs.readFileSync(file);
  const type = sniffType(buf);
  if (type === 'pdf') {
    const pdf = require('pdf-parse/lib/pdf-parse.js');
    const r = await pdf(buf, { max: 15 });
    return { type, text: r.text };
  }
  if (type === 'docx') {
    const mammoth = require('mammoth');
    const r = await mammoth.extractRawText({ buffer: buf });
    return { type, text: r.value };
  }
  if (type === 'txt') return { type, text: buf.toString('utf8') };
  throw new Error('The file must be PDF, DOCX or TXT');
}

function cleanTitle(line) {
  let t = line.split(/\s[|•·–—]\s|\s-\s|\s@\s|\sat\s|,|\(|\t/i)[0];
  t = t.replace(/\b(19|20)\d{2}\b.*$/, '').replace(/[^\p{L}\p{N}#+./& -]/gu, ' ').replace(/\s+/g, ' ').trim();
  return t;
}

function parseCv(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const email = (text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/) || [null])[0];
  const phoneM = text.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/) || text.match(/\+\d{1,3}[\s-]?\d{6,12}/);
  const phone = phoneM ? phoneM[0].replace(/[^\d+]/g, '') : '';

  const name = lines.slice(0, 8).find((l) => /^[\p{L} .'-]{3,40}$/u.test(l) && l.split(/\s+/).length <= 4
    && !TITLE_RE.test(l) && !/resume|curriculum|vitae|profile|summary/i.test(l)) || '';

  // Total experience: "8 years", "8+ yrs", "8.5 years of experience"
  let totalYears = null;
  for (const m of text.matchAll(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years|yrs|year)\b[^.\n]{0,40}/gi)) {
    const v = parseFloat(m[1]);
    if (v > 0 && v <= 45 && /experience|exp\b|industry|professional|career|working/i.test(m[0] + text.slice(m.index - 40, m.index))) {
      totalYears = Math.max(totalYears || 0, v);
    }
  }

  // Job titles: short lines containing a designation word. The first one is usually the most recent
  const titles = [];
  for (const l of lines) {
    if (l.length > 90 || !TITLE_RE.test(l)) continue;
    const t = cleanTitle(l);
    if (t.length < 4 || t.split(' ').length > 6 || !TITLE_RE.test(t)) continue;
    if (!titles.some((x) => x.toLowerCase() === t.toLowerCase())) titles.push(t);
    if (titles.length >= 5) break;
  }

  const skills = findSkills(text);
  const keywords = [...new Set(titles.slice(0, 3).map((t) => t.replace(/\b(senior|sr\.?|junior|jr\.?|trainee)\b/gi, '').trim()))]
    .filter((t) => t.length > 3);
  if (!keywords.length && skills.length) keywords.push(...skills.slice(0, 2));

  return { name, email, phone, totalYears, titles, skills, suggestedKeywords: keywords.slice(0, 3) };
}

async function readCv(file) {
  const { type, text } = await extractText(file);
  if (text.replace(/\s/g, '').length < 200) {
    throw new Error('Could not read text from this CV. It may be a scanned PDF. Please upload a Word (DOCX) file or a text-based PDF.');
  }
  return { type, ...parseCv(text), textLength: text.length, ext: path.extname(file) };
}

module.exports = { readCv, parseCv, sniffType, extractText };
