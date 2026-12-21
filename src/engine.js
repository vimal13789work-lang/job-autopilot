'use strict';
// Core workflow: search -> score -> approval (manual/auto) -> apply within the daily limit.
//
// Job states:
//   pending_approval -> approved -> applying -> applied
//                    -> rejected            -> needs_attention (answer, then approved)
//   low_match (score too low)                 -> external / already_applied / failed
const { scoreJob } = require('./match');
const { norm } = require('./answers');
const { TIMEZONE } = require('./config');

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const dayKey = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(d);

class Engine {
  constructor(store, { portals, withBrowser, cvPath = () => null, now = () => Date.now() }) {
    this.store = store;
    this.portals = portals;
    this.withBrowser = withBrowser;
    this.cvPath = cvPath;
    this.now = now;
    this.busy = null; // 'search' | 'apply' | null
    this.timer = null;
    // After a crash, return jobs stuck in 'applying' to the queue
    for (const j of Object.values(store.jobs)) if (j.status === 'applying') this.setStatus(j, 'approved', 'restart');
    store.save();
  }

  setStatus(job, status, by = 'system', extra = {}) {
    job.status = status;
    job.updatedAt = new Date(this.now()).toISOString();
    Object.assign(job, extra);
    (job.history ||= []).push({ at: job.updatedAt, status, by });
    if (job.history.length > 20) job.history.shift();
  }

  appliedToday() {
    const today = dayKey(new Date(this.now()));
    return Object.values(this.store.jobs).filter((j) => j.appliedAt && dayKey(new Date(j.appliedAt)) === today).length;
  }

  quotaLeft() { return Math.max(0, this.store.settings.dailyLimit - this.appliedToday()); }

  keywords() {
    const s = this.store.settings;
    return s.keywords.length ? s.keywords : (this.store.profile?.suggestedKeywords || []);
  }

  // ---------- Search ----------
  async runSearch() {
    if (this.busy) return { skipped: this.busy };
    const { settings, profile } = this.store;
    if (!profile) return { error: 'Upload a CV first' };
    const keywords = this.keywords();
    if (!keywords.length) return { error: 'No search keywords set' };
    this.busy = 'search';
    let found = 0, added = 0;
    const notes = [];
    try {
      for (const [pid, portal] of Object.entries(this.portals)) {
        if (!settings.portals[pid]?.enabled) continue;
        outer: for (const keyword of keywords) {
          for (const location of settings.locations) {
            let list;
            try {
              list = await portal.search({ keyword, location, settings, withBrowser: (fn) => this.withBrowser(fn, { headless: settings.headless }) });
            }
            catch (e) { notes.push(`${portal.name}: ${e.message}`); if (e.name === 'RateLimited') break outer; continue; }
            found += list.length;
            for (const r of list) {
              const id = `${pid}:${r.portalJobId}`;
              if (this.store.jobs[id]) continue;
              let details = {};
              try { details = await portal.fetchDetails(r); } catch (e) { details = { description: '' }; }
              const job = { id, portal: pid, ...r, ...details, foundAt: new Date(this.now()).toISOString(), searchKeyword: keyword };
              Object.assign(job, scoreJob(job, profile, keywords));
              this.setStatus(job, 'pending_approval', 'search', // every match is shown; auto-approve alone uses autoApplyMinScore
                { pendingSince: new Date(this.now()).toISOString() });
              this.store.jobs[id] = job;
              added++;
            }
            this.store.save();
          }
        }
      }
    } finally {
      this.busy = null;
      this.store.runtime.lastSearchAt = new Date(this.now()).toISOString();
      this.store.runtime.nextSearchAt = new Date(this.now() + settings.searchIntervalMin * 60000).toISOString();
      this.store.log('search', { found, added, notes: notes.slice(0, 5) });
      this.store.save();
    }
    return { found, added, notes };
  }

  // ---------- Approval ----------
  approve(id, by = 'user') {
    const j = this.store.jobs[id];
    if (!j || !['pending_approval', 'low_match', 'rejected', 'failed', 'needs_attention'].includes(j.status)) return null;
    this.setStatus(j, 'approved', by, { approvedAt: new Date(this.now()).toISOString() });
    this.store.save();
    return j;
  }

  reject(id) {
    const j = this.store.jobs[id];
    if (!j || ['applied', 'applying'].includes(j.status)) return null;
    this.setStatus(j, 'rejected', 'user');
    this.store.save();
    return j;
  }

  autoApprove() {
    const s = this.store.settings;
    if (s.approveMode !== 'auto') return 0;
    let n = 0;
    for (const j of Object.values(this.store.jobs)) {
      if (j.status !== 'pending_approval' || (j.score || 0) < (s.autoApplyMinScore ?? 70)) continue;
      if (this.now() - Date.parse(j.pendingSince || j.foundAt) >= s.autoApproveDelaySec * 1000) {
        this.setStatus(j, 'approved', 'auto', { approvedAt: new Date(this.now()).toISOString() });
        n++;
      }
    }
    if (n) { this.store.log('auto_approve', { count: n }); this.store.save(); }
    return n;
  }

  // The user answered new questions: re-queue jobs that were paused only on those questions
  requeueAnswered() {
    let n = 0;
    const known = new Set((this.store.answers.custom || []).map((c) => norm(c.question)));
    for (const [key, q] of Object.entries(this.store.questions)) {
      if (!known.has(key)) continue;
      delete this.store.questions[key];
      for (const id of q.jobs) {
        const j = this.store.jobs[id];
        if (j?.status === 'needs_attention' && (j.questions || []).every((x) => known.has(norm(x)) || !this.store.questions[norm(x)])) {
          this.setStatus(j, 'approved', 'answers'); n++;
        }
      }
    }
    this.store.save();
    return n;
  }

  // ---------- Apply ----------
  nextApproved() {
    return Object.values(this.store.jobs).filter((j) => j.status === 'approved')
      .sort((a, b) => b.score - a.score || String(a.approvedAt).localeCompare(String(b.approvedAt)))[0];
  }

  async applyNext() {
    if (this.busy || this.quotaLeft() <= 0) return null;
    const job = this.nextApproved();
    if (!job) return null;
    const portal = this.portals[job.portal];
    const rt = (this.store.runtime.login ||= {});
    if (rt[job.portal] === false) return { blocked: 'login_required' };

    this.busy = 'apply';
    this.setStatus(job, 'applying');
    this.store.save();
    let res;
    try {
      res = await this.withBrowser((page) => portal.apply(page, job, {
        answers: this.store.answers, profile: this.store.profile, cvPath: this.cvPath(),
      }), { headless: this.store.settings.headless });
    } catch (e) {
      res = { status: 'failed', message: String(e.message || e).slice(0, 200) };
    } finally {
      this.busy = null;
    }

    const at = new Date(this.now()).toISOString();
    switch (res.status) {
      case 'applied':
        this.setStatus(job, 'applied', 'apply', { appliedAt: at, lastError: null }); break;
      case 'login_required':
        rt[job.portal] = false;
        this.setStatus(job, 'approved', 'apply', { lastError: res.message }); break;
      case 'needs_attention':
        this.setStatus(job, 'needs_attention', 'apply', { questions: res.questions, lastError: res.message });
        for (const q of res.questions || []) {
          const k = norm(q);
          const e = (this.store.questions[k] ||= { question: q, jobs: [], firstSeen: at });
          if (!e.jobs.includes(job.id)) e.jobs.push(job.id);
        }
        break;
      case 'external': case 'already_applied':
        this.setStatus(job, res.status, 'apply', { lastError: res.message }); break;
      default:
        job.attempts = (job.attempts || 0) + 1;
        this.setStatus(job, job.attempts < 2 ? 'approved' : 'failed', 'apply', { lastError: res.message });
    }
    const s = this.store.settings;
    this.store.runtime.nextApplyAt = new Date(this.now() + rand(s.applyGapSec.min, s.applyGapSec.max) * 1000).toISOString();
    this.store.log('apply', { job: job.id, title: job.title, company: job.company, result: res.status });
    this.store.save();
    return res;
  }

  async checkLogin(pid) {
    const portal = this.portals[pid];
    const ok = await this.withBrowser((page) => portal.checkLogin(page), { headless: true }).catch(() => false);
    (this.store.runtime.login ||= {})[pid] = ok;
    this.store.save();
    return ok;
  }

  // ---------- Periodic tick ----------
  async tick() {
    const s = this.store.settings;
    if (s.paused || this.busy) return;
    this.autoApprove();
    const rt = this.store.runtime;
    if (!rt.nextSearchAt || this.now() >= Date.parse(rt.nextSearchAt)) { await this.runSearch(); return; }
    if (rt.nextApplyAt && this.now() < Date.parse(rt.nextApplyAt)) return;
    await this.applyNext();
  }

  start(ms) {
    if (this.timer) return;
    const loop = async () => {
      try { await this.tick(); } catch (e) { this.store.log('error', { message: String(e.message).slice(0, 200) }); }
      this.timer = setTimeout(loop, ms);
    };
    this.timer = setTimeout(loop, 1000);
  }

  stop() { clearTimeout(this.timer); this.timer = null; }

  status() {
    const counts = {};
    for (const j of Object.values(this.store.jobs)) counts[j.status] = (counts[j.status] || 0) + 1;
    return {
      paused: this.store.settings.paused, busy: this.busy, counts,
      appliedToday: this.appliedToday(), dailyLimit: this.store.settings.dailyLimit,
      login: this.store.runtime.login || {}, lastSearchAt: this.store.runtime.lastSearchAt || null,
      nextSearchAt: this.store.runtime.nextSearchAt || null, nextApplyAt: this.store.runtime.nextApplyAt || null,
      keywords: this.keywords(), hasProfile: !!this.store.profile,
      openQuestions: Object.keys(this.store.questions).length,
    };
  }
}

module.exports = { Engine, dayKey };
