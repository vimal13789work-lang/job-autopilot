'use strict';
// Extract a profile from any CV (PDF/DOCX/TXT, any field).
const fs = require('node:fs');
const path = require('node:path');
// CV parsing and file-type detection are shared with the web app: web/js/core/profile.js
const { parseCv, sniffType } = require('../web/js/core/profile.js');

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

async function readCv(file) {
  const { type, text } = await extractText(file);
  if (text.replace(/\s/g, '').length < 200) {
    throw new Error('Could not read text from this CV. It may be a scanned PDF. Please upload a Word (DOCX) file or a text-based PDF.');
  }
  return { type, ...parseCv(text), textLength: text.length, ext: path.extname(file) };
}

module.exports = { readCv, parseCv, sniffType, extractText };
