'use strict';
// Small JSON store. Writes are atomic (temp file + rename) so a crash never corrupts data.
// Files are owner-only (0600), the folder 0700.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PATHS, DATA_DIR } = require('./config');

const DEFAULT_SETTINGS = {
  locations: ['Delhi', 'Noida', 'Greater Noida', 'Gurugram', 'Dehradun'],
  keywords: [],
  datePosted: 'week',
  approveMode: 'manual',
  autoApproveDelaySec: 600,
  dailyLimit: 10,
  minScore: 50,
  autoApplyMinScore: 70, // auto-approve (and so auto-apply) only jobs at or above this match
  searchIntervalMin: 360,
  applyGapSec: { min: 90, max: 240 },
  maxResultsPerSearch: 25,
  headless: false,
  paused: true, // starts paused; the user starts it after reviewing CV and settings
  portals: { linkedin: { enabled: true, easyApplyOnly: true }, naukri: { enabled: true } },
};

const DEFAULT_ANSWERS = {
  phone: '', city: '', totalYears: null, noticePeriodDays: null, currentCtcLakh: null, expectedCtcLakh: null,
  authorizedToWork: '', needSponsorship: '', willingToRelocate: '', comfortableOnsite: '', hasBachelors: '',
  skillYears: {}, custom: [],
};

function emptyStore() {
  return { version: 1, settings: DEFAULT_SETTINGS, answers: DEFAULT_ANSWERS, profile: null, jobs: {}, questions: {}, log: [], runtime: {} };
}

function ensureDirs() {
  for (const d of [DATA_DIR, PATHS.uploads, PATHS.screenshots]) {
    fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(d, 0o700); } catch { /* chmod has no effect on Windows */ }
  }
}

function writeSecure(file, text) {
  const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

class Store {
  constructor(file = PATHS.store) {
    ensureDirs();
    this.file = file;
    let data;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = emptyStore(); }
    const base = emptyStore();
    this.data = {
      ...base, ...data,
      settings: { ...base.settings, ...data.settings, portals: { ...base.settings.portals, ...(data.settings || {}).portals } },
      answers: { ...base.answers, ...data.answers },
    };
    // Every job found is shown for the user to decide; jobs once hidden as "Low match" go back to approval
    for (const j of Object.values(this.data.jobs || {})) if (j.status === 'low_match') j.status = 'pending_approval';
    this.save();
  }
  save() { writeSecure(this.file, JSON.stringify(this.data, null, 2)); }
  get settings() { return this.data.settings; }
  get answers() { return this.data.answers; }
  get profile() { return this.data.profile; }
  get jobs() { return this.data.jobs; }
  get questions() { return this.data.questions; }
  get runtime() { return this.data.runtime; }

  log(event, detail = {}) {
    this.data.log.unshift({ at: new Date().toISOString(), event, ...detail });
    this.data.log.length = Math.min(this.data.log.length, 500);
  }
}

module.exports = { Store, DEFAULT_SETTINGS, DEFAULT_ANSWERS, writeSecure, ensureDirs };
