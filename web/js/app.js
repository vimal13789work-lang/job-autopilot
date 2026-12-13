// Job Autopilot web app: a static, installable PWA. All data stays on the user's device.
// Security: data is only inserted with textContent (never innerHTML); links are restricted to http(s).
import { LocalDB, makeBackup, readBackup } from './db.js';
import { parseCv } from './core/profile.js';
import { scoreJob } from './core/match.js';
import { tailorSuggestions, coverLetter } from './core/tailor.js';
import { skillGap, weeklyStats, dueReminders, appliedOn } from './core/insights.js';
import { PROVIDERS, jobKey, safeUrl } from './search.js';
import { extractText, MAX_CV_BYTES } from './cv-reader.js';
import { SKILLS } from './core/skills.js';
import { CONFIG, lookupLicense, submitPaymentRequest, submitCouponRequest, fetchAnnouncement } from './licensing.js';
import { licenseStatus, upiLink, isEmail } from './core/license.js';
import { COURSES, REVIEWED } from './data/courses.js';
import { rankCourses, filterCourses, CREDENTIAL_LABEL } from './core/courses.js';
import { PATHS } from './data/paths.js';
import { INTERVIEW, GENERAL } from './data/interview.js';
import { emptyLearning, dayKey, streak, lastDays, addMinutes, rankPaths, pathProgress, skillDemand, certsForCv, reminderDue } from './core/learning.js';

// ---------- tiny DOM helper ----------
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const link = (href, text, cls) => { const u = safeUrl(href); return u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', class: cls }, text) : null; };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3800); }
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '-');
const DAY = 86400000;

// ---------- state ----------
const POPULAR_CITIES = ['Delhi', 'Noida', 'Greater Noida', 'Gurugram', 'Ghaziabad', 'Faridabad', 'Dehradun', 'Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Chennai', 'Kolkata', 'Jaipur', 'Chandigarh', 'Ahmedabad', 'Lucknow', 'Indore', 'Remote'];
const DEFAULT_STATE = () => ({
  version: 1,
  profile: null, cvText: '', cvName: '', cvUploadedAt: null,
  settings: {
    locations: ['Delhi', 'Noida', 'Greater Noida', 'Gurugram', 'Dehradun'], keywords: [], datePosted: 'week', minScore: 50,
    approveMode: 'manual', autoApproveDelaySec: 600, dailyGoal: 10, followUpDays: 7,
    sources: { jsearch: true, adzuna: false }, notifications: false, autoCheckMin: 0,
  },
  keys: { rapidApiKey: '', adzunaId: '', adzunaKey: '' },
  answers: { phone: '', totalYears: null, noticePeriodDays: null },
  jobs: {}, notified: [], lastSearchAt: null,
  trialStartedAt: null, license: null, licenseEmail: '',
  learning: emptyLearning(),
  announcement: null, announcementCheckedAt: null, dismissedAnnouncement: '',
});
const STATUS = {
  new: 'Awaiting approval', shortlisted: 'Ready to apply', applied: 'Applied', interview: 'Interview', offer: 'Offer',
  rejected: 'Not selected', dismissed: 'Dismissed', low_match: 'Low match',
};

const db = new LocalDB();
let state = DEFAULT_STATE();
let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => db.saveState(state).catch((e) => toast(`Could not save: ${e.message}`)), 150); }
async function saveNow() { clearTimeout(saveTimer); await db.saveState(state); }
const jobs = () => Object.values(state.jobs);
const keywords = () => (state.settings.keywords.length ? state.settings.keywords : state.profile?.suggestedKeywords || []);

function mergeState(loaded) {
  const d = DEFAULT_STATE();
  return { ...d, ...loaded, settings: { ...d.settings, ...loaded?.settings, sources: { ...d.settings.sources, ...loaded?.settings?.sources } }, keys: { ...d.keys, ...loaded?.keys }, answers: { ...d.answers, ...loaded?.answers }, learning: { ...d.learning, ...loaded?.learning } };
}

// ---------- boot ----------
async function boot() {
  await db.open();
  if (db.locked) return showLock();
  state = mergeState(await db.loadState());
  start();
}

function showLock() {
  const pwd = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Password', 'aria-label': 'Password' });
  const err = h('div', { class: 'note' });
  const go = async () => {
    try { await db.unlock(pwd.value); state = mergeState(await db.loadState()); start(); } catch (e) { err.textContent = e.message; pwd.select(); }
  };
  pwd.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $('#app').hidden = true;
  $('#lock').hidden = false;
  $('#lock').replaceChildren(h('div', { class: 'card lockcard' }, h('h1', {}, 'Job Autopilot'), h('p', { class: 'muted' }, 'Your data is locked on this device.'), pwd, h('button', { onclick: go }, 'Unlock'), err));
  pwd.focus();
}

let ticker = null;
let started = false;
const plan = () => licenseStatus(state, CONFIG);
function start() {
  if (CONFIG.licensingEnabled && !state.trialStartedAt) { state.trialStartedAt = new Date().toISOString(); save(); }
  refreshLicense(false);
  refreshAnnouncement();
  $('#lock').hidden = true;
  $('#app').hidden = false;
  if (!started) { window.addEventListener('hashchange', render); started = true; }
  render();
  clearInterval(ticker);
  ticker = setInterval(tick, 30000);
  tick();
}

function tick() {
  autoApprove();
  notifyDue();
  notifyStudy();
  autoCheck();
}

function autoApprove() {
  const s = state.settings;
  if (s.approveMode !== 'auto') return;
  let n = 0;
  for (const j of jobs()) {
    if (j.status === 'new' && Date.now() - Date.parse(j.foundAt) >= s.autoApproveDelaySec * 1000) {
      j.status = 'shortlisted'; j.shortlistedAt = new Date().toISOString(); j.approvedBy = 'auto'; n++;
    }
  }
  if (n) { save(); if (['jobs', 'home'].includes(route().name)) render(); }
}

// Tell the user about new matching jobs right away: applying early gets more attention.
async function alertNewJobs(fresh) {
  const best = [...fresh].sort((a, b) => b.score - a.score)[0];
  const text = `${fresh.length} new job${fresh.length === 1 ? '' : 's'} match your CV. Best: ${best.title} at ${best.company || 'a company'} (${best.score}%).`;
  toast(text);
  if (!state.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) await reg.showNotification('New jobs for you', { body: text, tag: 'new-jobs', icon: 'icons/icon-192.png', data: { url: './#jobs/new' } });
    else new Notification('New jobs for you', { body: text });
  } catch { /* best effort */ }
}

// Automatic checks while the app is open (Settings > Alerts). Each check uses API calls from the user's own quota.
function autoCheck() {
  const m = state.settings.autoCheckMin;
  if (!m || searching) return;
  if (state.lastSearchAt && Date.now() - Date.parse(state.lastSearchAt) < m * 60000) return;
  runSearch({ auto: true });
}

async function notifyStudy() {
  const L = state.learning;
  if (!reminderDue(L)) return;
  L.remindedOn = dayKey(); save();
  const text = `Study time: ${L.log[dayKey()] || 0} of ${L.goalMinutes} minutes done today. Keep your streak going!`;
  toast(text);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try { const reg = await navigator.serviceWorker?.getRegistration?.(); reg ? await reg.showNotification('Job Autopilot', { body: text, tag: 'study', icon: 'icons/icon-192.png' }) : new Notification('Job Autopilot', { body: text }); } catch { /* best effort */ }
}

async function notifyDue() {
  if (!state.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  const due = dueReminders(jobs(), { followUpDays: state.settings.followUpDays }).filter((r) => !state.notified.includes(r.id));
  if (!due.length) return;
  const reg = await navigator.serviceWorker?.getRegistration?.();
  for (const r of due) {
    try { reg ? await reg.showNotification('Job Autopilot', { body: r.text, tag: r.id, icon: 'icons/icon-192.png' }) : new Notification('Job Autopilot', { body: r.text }); } catch { /* best effort */ }
    state.notified.push(r.id);
  }
  state.notified = state.notified.slice(-500);
  save();
}

// ---------- routing ----------
function route() {
  const [name, ...rest] = (location.hash.replace(/^#\/?/, '') || 'home').split('/');
  return { name, arg: decodeURIComponent(rest.join('/')) };
}
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

function render() {
  const r = route();
  for (const a of document.querySelectorAll('nav [data-route]')) a.classList.toggle('active', a.dataset.route === r.name || (r.name === 'job' && a.dataset.route === 'jobs') || (r.name === 'skills' && a.dataset.route === 'hub'));
  const due = dueReminders(jobs(), { followUpDays: state.settings.followUpDays }).length;
  $('#nav-badge').textContent = due || '';
  const planLink = $('#plan-link');
  if (planLink) { planLink.hidden = !CONFIG.licensingEnabled; planLink.textContent = planLabel(); }
  const view = { home: viewHome, jobs: viewJobs, job: viewJob, skills: viewSkillHub, hub: viewSkillHub, cv: viewCv, settings: viewSettings, data: viewData, plan: viewPlan, admin: viewAdmin }[r.name] || viewHome;
  $('#view').replaceChildren(...[view(r.arg)].flat(Infinity).filter(Boolean));
  window.scrollTo(0, 0);
}

// ---------- Home / dashboard ----------
function announcementBanner() {
  const a = state.announcement;
  if (!a?.text || state.dismissedAnnouncement === a.updatedAt) return null;
  return h('div', { class: `card banner ${a.level === 'warning' ? 'bad' : ''} announce`, role: 'status' },
    h('span', {}, a.text),
    h('button', { class: 'ghost sm', 'aria-label': 'Close announcement', onclick: () => { state.dismissedAnnouncement = a.updatedAt; save(); render(); } }, '×'));
}

// Owner's announcement (admin page), checked at most every hour
async function refreshAnnouncement() {
  if (state.announcementCheckedAt && Date.now() - Date.parse(state.announcementCheckedAt) < 3600e3) return;
  try {
    state.announcement = await fetchAnnouncement();
    state.announcementCheckedAt = new Date().toISOString();
    save();
    if (route().name === 'home') render();
  } catch { /* offline: keep the last one */ }
}

function viewHome() {
  if (!state.profile) {
    return [announcementBanner(), h('div', { class: 'card hero' }, h('h2', {}, 'Welcome to Job Autopilot'),
      h('p', {}, 'Upload your CV to get started. It is read on this device and never uploaded anywhere.'),
      h('button', { onclick: () => go('#cv') }, 'Upload CV'))];
  }
  const { rows, totals } = weeklyStats(jobs());
  const today = appliedOn(jobs());
  const due = dueReminders(jobs(), { followUpDays: state.settings.followUpDays });
  const goal = state.settings.dailyGoal;
  const stat = (label, value, sub) => h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(value)), h('div', { class: 'stat-l' }, label), sub && h('div', { class: 'stat-s' }, sub));
  return [
    announcementBanner(),
    planBanner(),
    h('div', { class: 'bar' }, h('h2', {}, `Hello${state.profile.name ? `, ${state.profile.name.split(' ')[0]}` : ''}`),
      h('button', { onclick: runSearch, id: 'btn-search' }, 'Search jobs')),
    h('div', { class: 'stats' },
      stat('Applied today', `${today}/${goal}`, today >= goal ? 'Daily goal reached' : `${goal - today} to go`),
      stat('Awaiting approval', jobs().filter((j) => j.status === 'new').length),
      stat('Ready to apply', totals.shortlisted),
      stat('Applied', totals.applied),
      stat('Interviews', totals.interviews),
      stat('Response rate', `${totals.responseRate}%`)),
    h('div', { class: 'card' }, h('h3', {}, 'Reminders'),
      due.length ? h('ul', { class: 'list' }, due.map((r) => h('li', {},
        h('span', { class: `tag ${r.kind}` }, r.kind === 'follow_up' ? 'Follow up' : r.kind === 'interview' ? 'Interview' : 'Reminder'),
        h('a', { href: `#job/${encodeURIComponent(r.jobId)}` }, r.text),
        r.kind === 'follow_up' && h('button', { class: 'ghost sm', onclick: () => { state.jobs[r.jobId].followedUpAt = new Date().toISOString(); save(); render(); } }, 'Done'),
        r.kind === 'custom' && h('button', { class: 'ghost sm', onclick: () => { state.jobs[r.jobId].reminderDone = true; save(); render(); } }, 'Done'))))
        : h('div', { class: 'muted' }, 'Nothing due. Follow-up reminders appear automatically after an application gets no reply.')),
    h('div', { class: 'card' }, h('h3', {}, 'Last 8 weeks'), weeklyChart(rows),
      h('div', { class: 'legend' }, h('span', { class: 'sw found' }), 'Found', h('span', { class: 'sw applied' }), 'Applied', h('span', { class: 'sw interviews' }), 'Interviews')),
    state.lastSearchAt && h('div', { class: 'muted small' }, `Last search: ${fmtDate(state.lastSearchAt)}`),
  ];
}

function weeklyChart(rows) {
  const W = 640, H = 180, pad = 24, bw = (W - pad * 2) / rows.length;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.found, r.applied, r.interviews)));
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H + 22}`);
  svg.setAttribute('class', 'chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Jobs found, applied and interviews per week');
  const el = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text) e.textContent = text; svg.append(e); return e; };
  el('line', { x1: pad, x2: W - pad, y1: H, y2: H, class: 'axis' });
  rows.forEach((r, i) => {
    const x0 = pad + i * bw + bw * 0.12, w = (bw * 0.76) / 3;
    [['found', r.found], ['applied', r.applied], ['interviews', r.interviews]].forEach(([k, v], j) => {
      const hgt = (v / max) * (H - 16);
      const rect = el('rect', { x: x0 + j * w, y: H - hgt, width: Math.max(1, w - 2), height: hgt, rx: 2, class: `bar-${k}` });
      const t = document.createElementNS(NS, 'title'); t.textContent = `${k}: ${v}`; rect.append(t);
    });
    el('text', { x: pad + i * bw + bw / 2, y: H + 16, 'text-anchor': 'middle', class: 'tick' }, r.week.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }));
  });
  return svg;
}

// ---------- Search ----------
let searching = false;
async function runSearch({ auto = false } = {}) {
  if (searching) return;
  if (auto && (!state.profile || !plan().canSearch)) return;
  if (!state.profile) return toast('Upload your CV first');
  if (!plan().canSearch) { toast('Your free trial has ended. Subscribe to keep searching.'); return go('#plan'); }
  const s = state.settings;
  const providers = Object.entries(PROVIDERS).filter(([id, p]) => s.sources[id] && p.ready(state.keys));
  if (!providers.length) { if (auto) return; toast('Add a free API key under Settings → Job sources first'); return go('#settings'); }
  const kws = keywords();
  if (!kws.length) return toast('Add at least one job title under Settings');
  const calls = providers.length * kws.length * s.locations.length;
  searching = true;
  const btn = $('#btn-search'); if (btn) { btn.disabled = true; btn.textContent = 'Searching…'; }
  let added = 0, found = 0, done = 0;
  const fresh = [];
  const errors = new Set();
  const known = new Map(jobs().map((j) => [j.key, j]));
  try {
    outer: for (const [, p] of providers) {
      for (const keyword of kws) {
        for (const location of s.locations) {
          try {
            const list = await p.search({ keyword, location, datePosted: s.datePosted }, state.keys);
            found += list.length;
            for (const r of list) {
              const key = jobKey(r);
              if (known.has(key)) continue;
              const id = `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
              const job = { id, key, ...r, foundAt: new Date().toISOString(), searchKeyword: keyword };
              Object.assign(job, scoreJob(job, state.profile, kws));
              job.status = job.score >= s.minScore ? 'new' : 'low_match';
              state.jobs[id] = job; known.set(key, job); added++;
              if (job.status === 'new') fresh.push(job);
            }
          } catch (e) {
            errors.add(e.message);
            if (/limit|rejected/i.test(e.message)) break outer;
          }
          done++;
          if (btn) btn.textContent = `Searching… ${done}/${calls}`;
        }
      }
    }
  } finally {
    searching = false;
    state.lastSearchAt = new Date().toISOString();
    await saveNow();
    if (!auto) toast(errors.size && !found ? [...errors][0] : `Found ${found} jobs, ${added} new.${errors.size ? ` Some searches failed: ${[...errors][0]}` : ''}`);
    if (auto && fresh.length) alertNewJobs(fresh);
    render();
  }
}

// ---------- Jobs ----------
const FILTERS = [['new', 'Awaiting approval'], ['shortlisted', 'Ready to apply'], ['applied', 'Applied'], ['interview', 'Interviews'], ['offer', 'Offers'], ['low_match', 'Low match'], ['closed', 'Closed'], ['all', 'All']];

function viewJobs(filter) {
  filter = FILTERS.some(([f]) => f === filter) ? filter : 'new';
  const all = jobs();
  const match = (j) => filter === 'all' || (filter === 'closed' ? ['rejected', 'dismissed'].includes(j.status) : j.status === filter);
  const list = all.filter(match).sort((a, b) => (filter === 'applied' ? (b.appliedAt || '').localeCompare(a.appliedAt || '') : b.score - a.score));
  const count = (f) => all.filter((j) => (f === 'all' ? true : f === 'closed' ? ['rejected', 'dismissed'].includes(j.status) : j.status === f)).length;
  const s = state.settings;
  return [
    h('div', { class: 'bar' }, h('h2', {}, 'Jobs'), h('button', { onclick: runSearch, id: 'btn-search' }, 'Search jobs')),
    h('div', { class: 'chips scroll' }, FILTERS.map(([f, t]) => h('a', { href: `#jobs/${f}`, class: `pill ${f === filter ? 'on' : ''}` }, `${t} `, h('span', { class: 'count' }, String(count(f)))))),
    filter === 'new' && h('div', { class: 'muted small' }, s.approveMode === 'auto'
      ? `Auto-approve is on: jobs move to "Ready to apply" after ${delayText(s.autoApproveDelaySec)} unless you dismiss them.`
      : 'Approve the jobs you want; they move to "Ready to apply".'),
    filter === 'new' && list.length > 1 && h('button', { class: 'ghost', onclick: () => { for (const j of list) { j.status = 'shortlisted'; j.shortlistedAt = new Date().toISOString(); j.approvedBy = 'user'; } save(); render(); } }, 'Approve all'),
    filter === 'shortlisted' && h('div', { class: 'muted small' }, `Applied today: ${appliedOn(all)}/${s.dailyGoal}. Open each listing, apply on the site, then press "Mark applied".`),
    list.length ? list.map(jobCard) : h('div', { class: 'empty' }, all.length ? 'Nothing here.' : 'No jobs yet. Press "Search jobs" or add one manually below.'),
    manualAddCard(),
  ];
}

const delayText = (sec) => (sec % 3600 === 0 ? `${sec / 3600} h` : sec % 60 === 0 ? `${sec / 60} min` : `${sec} sec`);

function setStatus(j, status, extra = {}) {
  j.status = status;
  const now = new Date().toISOString();
  if (status === 'shortlisted') { j.shortlistedAt = now; j.approvedBy = 'user'; }
  if (status === 'applied' && !j.appliedAt) j.appliedAt = now;
  if (status === 'interview' && !j.interviewAt) j.interviewAt = now;
  Object.assign(j, extra);
  save();
}

function jobCard(j) {
  const cls = j.score >= 70 ? 'hi' : j.score >= 45 ? 'mid' : 'lo';
  const act = (label, fn, c = '') => h('button', { class: c, onclick: (e) => { e.stopPropagation(); fn(); render(); } }, label);
  const actions = {
    new: [act('Approve', () => setStatus(j, 'shortlisted')), act('Dismiss', () => setStatus(j, 'dismissed'), 'danger')],
    low_match: [act('Approve anyway', () => setStatus(j, 'shortlisted'), 'ghost')],
    shortlisted: [link(j.url, 'Open listing', 'btn ghost'), act('Mark applied', () => setStatus(j, 'applied'))],
    applied: [act('Got interview', () => go(`#job/${encodeURIComponent(j.id)}`), 'ghost')],
  }[j.status] || [];
  return h('div', { class: 'card job' },
    h('div', { class: `score ${cls}`, title: 'Match with your CV' }, String(j.score)),
    h('div', { class: 'job-main' },
      h('h3', {}, h('a', { href: `#job/${encodeURIComponent(j.id)}` }, j.title)),
      h('div', { class: 'meta' }, [j.company, j.location, j.salary, j.postedAt && `Posted ${j.postedAt}`].filter(Boolean).join(' · ')),
      h('div', { class: 'chips' }, (j.matched || []).map((m) => h('span', { class: 'chip' }, m)), (j.missing || []).map((m) => h('span', { class: 'chip miss', title: 'Not in your CV' }, m))),
      j.appliedAt && h('div', { class: 'meta' }, `Applied ${fmtDate(j.appliedAt)}${j.approvedBy === 'auto' ? ' · auto-approved' : ''}`),
      !['new', 'shortlisted'].includes(j.status) && h('div', { class: 'meta' }, STATUS[j.status] || j.status)),
    h('div', { class: 'btns' }, actions));
}

function manualAddCard() {
  const f = { title: h('input', { placeholder: 'Job title', 'aria-label': 'Job title' }), company: h('input', { placeholder: 'Company', 'aria-label': 'Company' }),
    location: h('input', { placeholder: 'Location', 'aria-label': 'Location' }), url: h('input', { placeholder: 'Link (https://…)', type: 'url', 'aria-label': 'Link' }),
    description: h('textarea', { placeholder: 'Paste the job description (used for matching and tailoring)', rows: 4, 'aria-label': 'Job description' }) };
  return h('details', { class: 'card' }, h('summary', {}, 'Add a job manually (from LinkedIn, Naukri or any site)'),
    h('div', { class: 'grid2' }, f.title, f.company, f.location, f.url), f.description,
    h('button', { onclick: () => {
      const r = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()]));
      if (!r.title || !r.company) return toast('Title and company are required');
      if (r.url && !safeUrl(r.url)) return toast('The link must start with https://');
      const id = `m${Date.now().toString(36)}`;
      const job = { id, key: jobKey(r), ...r, url: safeUrl(r.url), publisher: 'Manual', foundAt: new Date().toISOString() };
      Object.assign(job, scoreJob(job, state.profile, keywords()));
      job.status = 'shortlisted'; job.shortlistedAt = job.foundAt; job.approvedBy = 'user';
      state.jobs[id] = job; save(); go(`#job/${encodeURIComponent(id)}`);
    } }, 'Add job'));
}

// ---------- Job detail ----------
function viewJob(id) {
  const j = state.jobs[id];
  if (!j) return h('div', { class: 'empty' }, 'Job not found.', h('p', {}, h('a', { href: '#jobs' }, 'Back to jobs')));
  const t = tailorSuggestions(j, state.profile, state.cvText);
  const tone = h('select', { 'aria-label': 'Tone' }, h('option', { value: 'formal' }, 'Formal'), h('option', { value: 'short' }, 'Short'));
  const letter = h('textarea', { rows: 12, class: 'letter', 'aria-label': 'Cover letter' });
  letter.value = j.coverLetter || coverLetter(j, state.profile, state.answers, { tone: 'formal' });
  tone.addEventListener('change', () => { letter.value = coverLetter(j, state.profile, state.answers, { tone: tone.value }); j.coverLetter = letter.value; save(); });
  letter.addEventListener('input', () => { j.coverLetter = letter.value; save(); });
  const statusSel = h('select', { 'aria-label': 'Status', onchange: (e) => { setStatus(j, e.target.value); render(); } },
    Object.entries(STATUS).map(([k, v]) => h('option', { value: k, selected: j.status === k }, v)));
  const dt = (iso) => (iso ? new Date(Date.parse(iso) - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
  const interview = h('input', { type: 'datetime-local', value: dt(j.interviewAt), 'aria-label': 'Interview date and time', onchange: (e) => { j.interviewAt = e.target.value ? new Date(e.target.value).toISOString() : null; if (j.interviewAt && ['applied', 'shortlisted'].includes(j.status)) j.status = 'interview'; save(); render(); } });
  const remind = h('input', { type: 'datetime-local', value: dt(j.remindAt), 'aria-label': 'Reminder date and time', onchange: (e) => { j.remindAt = e.target.value ? new Date(e.target.value).toISOString() : null; j.reminderDone = false; save(); } });
  const remindNote = h('input', { placeholder: 'Reminder note (optional)', value: j.reminderNote || '', 'aria-label': 'Reminder note', oninput: (e) => { j.reminderNote = e.target.value.slice(0, 200); save(); } });
  const notes = h('textarea', { rows: 3, placeholder: 'Notes (recruiter name, salary discussed, next steps…)', 'aria-label': 'Notes', oninput: (e) => { j.notes = e.target.value.slice(0, 4000); save(); } });
  notes.value = j.notes || '';
  const desc = h('div', { class: 'desc' }); desc.textContent = j.description || 'No description available.';
  return [
    h('a', { href: '#jobs', class: 'back' }, '← Jobs'),
    h('div', { class: 'card' },
      h('div', { class: 'job-head' }, h('div', { class: `score ${j.score >= 70 ? 'hi' : j.score >= 45 ? 'mid' : 'lo'}` }, String(j.score)),
        h('div', {}, h('h2', {}, j.title), h('div', { class: 'meta' }, [j.company, j.location, j.salary, j.publisher && `via ${j.publisher}`].filter(Boolean).join(' · ')))),
      h('div', { class: 'row wrap' }, statusSel, link(j.url, 'Open listing', 'btn ghost'),
        j.status === 'new' && h('button', { onclick: () => { setStatus(j, 'shortlisted'); render(); } }, 'Approve'),
        ['shortlisted', 'new'].includes(j.status) && h('button', { onclick: () => { setStatus(j, 'applied'); render(); } }, 'Mark applied'),
        j.status === 'applied' && !j.followedUpAt && h('button', { class: 'ghost', onclick: () => { j.followedUpAt = new Date().toISOString(); save(); render(); } }, 'Followed up')),
      j.appliedAt && h('div', { class: 'meta' }, `Applied ${fmtDate(j.appliedAt)}${j.followedUpAt ? ` · followed up ${fmtDay(j.followedUpAt)}` : ''}`)),
    h('div', { class: 'card' }, h('h3', {}, 'Tailor your CV for this job'),
      h('div', { class: 'meter' }, h('div', { class: 'meter-fill', style: null, 'data-pct': t.coverage }), h('span', {}, `${t.coverage}% of the skills this job asks for are in your CV`)),
      h('ul', { class: 'list tips' }, t.suggestions.map((sg) => h('li', { class: `tip ${sg.type}` }, sg.text)))),
    h('div', { class: 'card' }, h('div', { class: 'bar' }, h('h3', {}, 'Cover letter'), tone),
      letter, h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: async () => { try { await navigator.clipboard.writeText(letter.value); toast('Copied'); } catch { letter.select(); toast('Press Ctrl+C to copy'); } } }, 'Copy'),
        h('button', { class: 'ghost', onclick: () => { letter.value = coverLetter(j, state.profile, state.answers, { tone: tone.value }); j.coverLetter = letter.value; save(); } }, 'Regenerate'))),
    h('div', { class: 'card' }, h('h3', {}, 'Interview & reminders'),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', {}, 'Interview'), interview), h('label', { class: 'f' }, h('span', {}, 'Remind me on'), remind)),
      remindNote, h('label', { class: 'f' }, h('span', {}, 'Notes'), notes)),
    h('details', { class: 'card' }, h('summary', {}, 'Job description'), desc),
    h('button', { class: 'danger', onclick: () => { if (confirmAction('Delete this job from your tracker?')) { delete state.jobs[id]; save(); go('#jobs'); } } }, 'Delete job'),
  ];
}

function confirmAction(text) { return window.confirm(text); }

// ---------- Skill Hub: skill gaps + matching free and paid courses ----------
const hub = { tab: 'courses', cost: 'all', level: 'all', credentialOnly: false, query: '', lang: 'all' };
const courseById = Object.fromEntries(COURSES.map((c) => [c.id, c]));

function viewSkillHub() {
  const gap = skillGap(jobs(), { minScore: 0 });
  const skills = state.profile?.skills || [];
  const tabs = [['courses', 'Courses'], ['paths', 'Paths'], ['progress', 'My progress'], ['interview', 'Interview prep']];
  const body = { courses: hubCourses, paths: hubPaths, progress: hubProgress, interview: hubInterview }[hub.tab] || hubCourses;
  return [
    h('h2', {}, 'Skill Hub'),
    h('p', { class: 'muted' }, state.profile ? 'Courses, learning paths and interview prep picked for your CV and the jobs you are finding.' : 'Upload your CV to get courses picked for you. Meanwhile, here are popular free and paid courses.'),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, label]) => h('button', { role: 'tab', 'aria-selected': String(hub.tab === k), class: hub.tab === k ? 'on' : '', onclick: () => { hub.tab = k; render(); } }, label))),
    body(gap, skills),
  ];
}

// Course status: none -> started -> done. Finishing a course offers to add its skills to the profile.
function setCourseStatus(c, status) {
  const L = state.learning;
  if (!status) delete L.courses[c.id];
  else L.courses[c.id] = { status, at: new Date().toISOString() };
  if (status === 'done' && state.profile) {
    const add = c.skills.filter((s) => !state.profile.skills.includes(s));
    if (add.length && confirmAction(`Well done! Add ${add.join(', ')} to your skills? Job matches will count them.`)) {
      state.profile.skills.push(...add);
      state.profile.learned = [...new Set([...(state.profile.learned || []), ...add])];
      rescore();
    }
  }
  save(); render();
}

function hubCourses(gap, skills) {
  const ranked = rankCourses(COURSES, { profileSkills: skills, gaps: gap });
  const max = Math.max(1, ...gap.map((g) => g.count));
  const listBox = h('div', {});
  const drawList = () => {
    const list = filterCourses(ranked, hub);
    const section = (title, help, items) => items.length ? [h('h3', { class: 'hub-h' }, title), help && h('p', { class: 'muted small' }, help), items.map(courseCard)] : null;
    listBox.replaceChildren(...[
      section('Close your skill gaps', 'Skills your matching jobs ask for that your CV does not show.', list.filter((c) => c.group === 'gap')),
      section('Level up your strengths', 'Deepen and certify skills you already have.', list.filter((c) => c.group === 'levelup')),
      section('Explore more', null, list.filter((c) => c.group === 'explore')),
      !list.length && h('div', { class: 'empty' }, 'No courses match these filters.'),
    ].flat(Infinity).filter(Boolean));
  };
  const seg = (key, opts) => {
    const w = h('div', { class: 'seg' });
    const draw = () => w.replaceChildren(...opts.map(([v, label]) => h('button', { class: hub[key] === v ? 'on' : '', onclick: () => { hub[key] = v; draw(); drawList(); } }, label)));
    draw();
    return w;
  };
  const search = h('input', { type: 'search', placeholder: 'Search courses, skills or providers', value: hub.query, 'aria-label': 'Search courses' });
  search.addEventListener('input', () => { hub.query = search.value.slice(0, 80); drawList(); });
  const credOnly = h('label', { class: 'f check' }, h('input', { type: 'checkbox', checked: hub.credentialOnly, onchange: (e) => { hub.credentialOnly = e.target.checked; drawList(); } }), ' Only with a certificate or badge');
  drawList();
  return [
    gap.length > 0 && h('details', { class: 'card', open: true }, h('summary', {}, `Your skill gaps (from ${jobs().length} job${jobs().length === 1 ? '' : 's'})`),
      gap.slice(0, 5).map((g) => h('div', { class: 'gap-row' },
        h('div', { class: 'gap-name' }, g.skill),
        h('div', { class: 'gap-bar' }, h('div', { class: 'gap-fill', 'data-w': Math.round((g.count / max) * 100) })),
        h('div', { class: 'gap-n' }, `${g.count} job${g.count === 1 ? '' : 's'} · ${g.share}%`))),
      h('p', { class: 'muted small' }, 'If you already have one of these skills, add it to your CV and to the Skills list on the CV tab; scores update instantly.')),
    h('div', { class: 'card hub-filters' },
      search,
      h('div', { class: 'row wrap' }, seg('cost', [['all', 'All'], ['free', 'Free'], ['paid', 'Paid']]),
        h('select', { 'aria-label': 'Level', class: 'level-select', onchange: (e) => { hub.level = e.target.value; drawList(); } },
          [['all', 'Any level'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']].map(([v, label]) => h('option', { value: v, selected: hub.level === v }, label))),
        h('select', { 'aria-label': 'Language', class: 'level-select', onchange: (e) => { hub.lang = e.target.value; drawList(); } },
          [['all', 'Any language'], ['hi', 'Hindi'], ['en', 'English']].map(([v, label]) => h('option', { value: v, selected: hub.lang === v }, label)))),
      credOnly),
    listBox,
    h('p', { class: 'muted small' }, `Course details were checked on ${fmtDay(REVIEWED)}. Prices and certificate rules can change, so confirm on the provider's site before paying.`),
  ];
}

function courseCard(c) {
  const why = c.gapSkills?.length ? `Fills your gap: ${c.gapSkills.join(', ')}` : c.haveSkills?.length ? `Builds on: ${c.haveSkills.join(', ')}` : null;
  const st = state.learning.courses[c.id]?.status;
  return h('div', { class: 'card course' },
    h('div', { class: 'course-head' },
      h('h3', {}, link(c.url, c.title)),
      h('span', { class: `tag ${c.cost === 'free' ? 'free' : 'paid'}` }, c.cost === 'free' ? 'Free' : 'Paid')),
    h('div', { class: 'meta' }, [c.provider, cap(c.level), c.hours ? `~${c.hours} h` : null, { docs: 'Docs', exam: 'Exam prep', video: 'Videos' }[c.format] || 'Self-paced', (c.lang || []).includes('hi') ? 'Hindi' : null].filter(Boolean).join(' · ')),
    h('div', { class: 'chips' },
      h('span', { class: `chip cred ${c.credential}` }, CREDENTIAL_LABEL[c.credential]),
      c.popular && h('span', { class: 'chip' }, 'Popular'),
      c.skills.map((s) => h('span', { class: 'chip' }, s))),
    h('div', { class: 'small' }, c.credentialNote),
    h('div', { class: 'small muted' }, c.price),
    why && h('div', { class: 'small why' }, why),
    h('div', { class: 'row wrap course-actions' },
      st === 'done' ? [h('span', { class: 'chip ok' }, '✓ Completed'), h('button', { class: 'ghost sm', onclick: () => setCourseStatus(c, 'started') }, 'Undo')]
        : st === 'started' ? [h('span', { class: 'chip' }, 'In progress'), h('button', { class: 'sm', onclick: () => setCourseStatus(c, 'done') }, 'Mark completed'), h('button', { class: 'ghost sm', onclick: () => setCourseStatus(c, null) }, 'Stop')]
          : h('button', { class: 'ghost sm', onclick: () => setCourseStatus(c, 'started') }, 'Start learning')));
}

function hubPaths(gap, skills) {
  const ranked = rankPaths(PATHS, { profileSkills: skills, gaps: gap });
  return [
    h('p', { class: 'muted small' }, 'Step-by-step routes to a role. Paths that fill your skill gaps come first. Steps for skills already on your CV are marked, so you can skip them.'),
    ranked.map((p) => {
      const pr = pathProgress(p, { courseStatus: state.learning.courses, profileSkills: skills, courseById });
      return h('details', { class: 'card path', open: p === ranked[0] },
        h('summary', {}, h('b', {}, p.title), h('span', { class: 'muted small' }, ` · ${pr.finished}/${pr.total} steps · ${pr.percent}%`)),
        h('div', { class: 'progress' }, h('div', { class: 'gap-fill', 'data-w': pr.percent })),
        p.gapSkills.length > 0 && h('p', { class: 'small why' }, `Fills your gaps: ${p.gapSkills.join(', ')}`),
        h('ol', { class: 'steps' }, pr.steps.map((s) => h('li', { class: `step ${s.state}` },
          h('div', {}, h('b', {}, s.title), h('span', { class: 'muted small' }, ` · ${s.skill}${s.hours ? ` · ~${s.hours} h` : ''}`),
            s.state !== 'todo' && h('span', { class: `chip ${s.state === 'started' ? '' : 'ok'}` }, { done: '✓ Done', have: 'On your CV', started: 'In progress' }[s.state])),
          h('div', { class: 'small' }, s.courses.map((c, i) => [i ? ' or ' : '', link(c.url, c.title)])),
          s.state === 'todo' && s.courses[0] && h('button', { class: 'ghost sm', onclick: () => setCourseStatus(s.courses[0], 'started') }, 'Start this step')))),
        h('p', { class: 'muted small' }, pr.next ? `Next: ${pr.next.title}. About ${pr.hoursLeft} hours of study left.` : 'Path complete. Add the new skills and certificates to your CV.'));
    }),
  ];
}

function hubProgress(gap, skills) {
  const L = state.learning;
  const today = L.log[dayKey()] || 0;
  const days = lastDays(L.log, 7);
  const maxMin = Math.max(L.goalMinutes, ...days.map((d) => d.minutes));
  const add = (m) => { L.log = addMinutes(L.log, m); save(); render(); if ((L.log[dayKey()] || 0) >= L.goalMinutes && today < L.goalMinutes) toast('Daily goal reached. Great work!'); };
  const demand = skillDemand(jobs(), { profileSkills: skills });
  const started = COURSES.filter((c) => L.courses[c.id]?.status === 'started');
  const done = COURSES.filter((c) => L.courses[c.id]?.status === 'done');

  const title = h('input', { type: 'text', maxlength: '120', placeholder: 'Certificate or badge name', 'aria-label': 'Certificate name' });
  const issuer = h('input', { type: 'text', maxlength: '80', placeholder: 'Issued by (e.g. Microsoft)', 'aria-label': 'Issuer' });
  const url = h('input', { type: 'url', maxlength: '300', placeholder: 'Link to verify (Credly etc.), optional', 'aria-label': 'Certificate link' });
  const date = h('input', { type: 'month', 'aria-label': 'Month earned', value: new Date().toISOString().slice(0, 7) });

  return [
    h('div', { class: 'card' }, h('h3', {}, 'Daily study goal'),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, `${today}/${L.goalMinutes}`), h('div', { class: 'stat-l' }, 'Minutes today')),
        h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, `${streak(L.log, L.goalMinutes)} 🔥`), h('div', { class: 'stat-l' }, 'Day streak'))),
      h('div', { class: 'week' }, days.map((d) => h('div', { class: 'week-day' },
        h('div', { class: 'week-bar' }, h('div', { class: `week-fill ${d.minutes >= L.goalMinutes ? 'met' : ''}`, 'data-h': Math.round((d.minutes / maxMin) * 100) })),
        h('div', { class: 'small muted' }, d.label)))),
      h('div', { class: 'row wrap' }, h('span', { class: 'small' }, 'I studied:'), [15, 30, 60].map((m) => h('button', { class: 'ghost sm', onclick: () => add(m) }, `+${m} min`)),
        today > 0 && h('button', { class: 'ghost sm', onclick: () => add(-15) }, '−15')),
      h('div', { class: 'row wrap' },
        h('label', { class: 'small' }, 'Goal ', h('select', { 'aria-label': 'Daily goal', onchange: (e) => { L.goalMinutes = Number(e.target.value); save(); render(); } },
          [15, 30, 45, 60, 90, 120].map((m) => h('option', { value: m, selected: L.goalMinutes === m }, `${m} min a day`)))),
        h('label', { class: 'small' }, 'Remind me at ', h('input', { type: 'time', value: L.reminderAt, 'aria-label': 'Reminder time', onchange: async (e) => {
          L.reminderAt = e.target.value; L.remindedOn = ''; save();
          if (L.reminderAt && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
          toast(L.reminderAt ? `Daily reminder at ${L.reminderAt} while the app is open or installed.` : 'Reminder off');
        } }))),
      h('p', { class: 'muted small' }, 'Reminders appear when the app is open (installed apps on Android can show them as notifications).')),

    h('div', { class: 'card' }, h('h3', {}, 'Skills in demand'),
      demand.jobs ? [
        h('p', { class: 'muted small' }, `How many of your ${demand.jobs} jobs from the last 30 days ask for each skill.`),
        demand.skills.slice(0, 10).map((d) => h('div', { class: 'gap-row' },
          h('div', { class: 'gap-name' }, d.skill),
          h('div', { class: 'gap-bar' }, h('div', { class: 'gap-fill', 'data-w': d.share })),
          h('div', { class: 'gap-n' }, `${d.share}% `, h('span', { class: `chip ${d.have ? 'ok' : 'bad'}` }, d.have ? 'You have it' : 'Learn')))),
      ] : h('p', { class: 'muted' }, 'Search for jobs first; demand is counted from the jobs you find.')),

    h('div', { class: 'card' }, h('h3', {}, `Courses (${started.length} in progress, ${done.length} completed)`),
      started.length || done.length ? [...started, ...done].map((c) => h('div', { class: 'admin-row' },
        h('div', { class: 'bar' }, link(c.url, c.title), h('span', { class: `chip ${L.courses[c.id].status === 'done' ? 'ok' : ''}` }, L.courses[c.id].status === 'done' ? `✓ ${fmtDay(L.courses[c.id].at)}` : 'In progress')),
        L.courses[c.id].status === 'started' && h('button', { class: 'sm', onclick: () => setCourseStatus(c, 'done') }, 'Mark completed')))
        : h('p', { class: 'muted' }, 'Press "Start learning" on any course or path step to track it here.'),
      state.profile?.learned?.length > 0 && h('p', { class: 'small' }, `Skills added from courses: ${state.profile.learned.join(', ')}`)),

    h('div', { class: 'card' }, h('h3', {}, 'My certificates and badges'),
      L.certs.length ? L.certs.map((c) => h('div', { class: 'admin-row bar' },
        h('div', {}, c.url ? link(c.url, c.title) : h('b', {}, c.title), h('div', { class: 'muted small' }, [c.issuer, c.date].filter(Boolean).join(' · '))),
        h('button', { class: 'ghost sm', 'aria-label': `Remove ${c.title}`, onclick: () => { if (!confirmAction(`Remove ${c.title}?`)) return; L.certs = L.certs.filter((x) => x.id !== c.id); save(); render(); } }, 'Remove')))
        : h('p', { class: 'muted' }, 'Keep every certificate and badge link here, ready for your CV and LinkedIn.'),
      title, h('div', { class: 'grid2' }, issuer, date), url,
      h('div', { class: 'row wrap' },
        h('button', { onclick: () => {
          if (!title.value.trim()) return toast('Enter the certificate name');
          if (url.value && !safeUrl(url.value)) return toast('The link must start with https://');
          L.certs.push({ id: crypto.randomUUID(), title: title.value.trim(), issuer: issuer.value.trim(), url: url.value ? safeUrl(url.value) : '', date: date.value });
          save(); render(); toast('Certificate saved');
        } }, 'Add certificate'),
        L.certs.length > 0 && h('button', { class: 'ghost', onclick: async () => {
          try { await navigator.clipboard.writeText(certsForCv(L.certs)); toast('Copied. Paste it into the Certifications section of your CV.'); } catch { toast('Could not copy'); }
        } }, 'Copy for CV'))),
  ];
}

function hubInterview(gap, skills) {
  const mine = skills.filter((s) => INTERVIEW[s]);
  const gaps = gap.map((g) => g.skill).filter((s) => INTERVIEW[s] && !mine.includes(s)).slice(0, 5);
  const others = Object.keys(INTERVIEW).filter((s) => !mine.includes(s) && !gaps.includes(s));
  const block = (title, qs, open) => h('details', { class: 'card', open },
    h('summary', {}, h('b', {}, title), h('span', { class: 'muted small' }, ` · ${qs.length} questions`)),
    h('ol', { class: 'qa' }, qs.map(([q, hint]) => h('li', {}, h('div', {}, q), h('div', { class: 'muted small' }, `Cover: ${hint}`)))));
  return [
    h('p', { class: 'muted small' }, 'Common questions with what a good answer should cover. Practise saying your answers out loud, with an example from your own work.'),
    block('Asked in every interview', GENERAL, true),
    mine.length > 0 && h('h3', { class: 'hub-h' }, 'Your skills'),
    mine.map((s, i) => block(s, INTERVIEW[s], i === 0)),
    gaps.length > 0 && h('h3', { class: 'hub-h' }, 'Skills your jobs ask for'),
    gaps.map((s) => block(s, INTERVIEW[s], false)),
    h('h3', { class: 'hub-h' }, 'More skills'),
    others.map((s) => block(s, INTERVIEW[s], false)),
  ];
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- CV ----------
function viewCv() {
  const p = state.profile;
  const input = h('input', { type: 'file', accept: '.pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain', 'aria-label': 'CV file' });
  const btn = h('button', { onclick: async () => {
    const f = input.files[0];
    if (!f) return toast('Choose a file first');
    if (f.size > MAX_CV_BYTES) return toast('The file is larger than 5 MB');
    btn.disabled = true; btn.textContent = 'Reading…';
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { text } = await extractText(bytes);
      if (text.replace(/\s/g, '').length < 200) throw new Error('Could not read text from this CV. It may be a scanned image; please upload a Word file or a text-based PDF.');
      state.profile = parseCv(text);
      state.cvText = text.slice(0, 60000);
      state.cvName = f.name.slice(0, 120);
      state.cvUploadedAt = new Date().toISOString();
      if (!state.answers.phone && state.profile.phone) state.answers.phone = state.profile.phone;
      if (state.answers.totalYears === null && state.profile.totalYears !== null) state.answers.totalYears = state.profile.totalYears;
      if (!state.settings.keywords.length) state.settings.keywords = [...state.profile.suggestedKeywords];
      rescore();
      await db.saveCv({ name: state.cvName, type: f.type, bytes });
      await saveNow();
      toast('CV read successfully');
      render();
    } catch (e) { toast(e.message); } finally { btn.disabled = false; btn.textContent = 'Upload'; }
  } }, 'Upload');
  return [
    h('h2', {}, 'Your CV'),
    h('div', { class: 'card' }, h('p', { class: 'muted' }, 'PDF, Word (DOCX) or plain text, any field. It is read on this device and stored only here.'), h('div', { class: 'row' }, input, btn)),
    p && h('div', { class: 'card' }, h('h3', {}, 'Extracted profile'),
      h('table', {}, h('tbody', {},
        h('tr', {}, h('th', {}, 'File'), h('td', {}, `${state.cvName} · ${fmtDay(state.cvUploadedAt)}`)),
        h('tr', {}, h('th', {}, 'Name'), h('td', {}, p.name || '-')),
        h('tr', {}, h('th', {}, 'Email / Phone'), h('td', {}, `${p.email || '-'} / ${p.phone || '-'}`)),
        h('tr', {}, h('th', {}, 'Experience'), h('td', {}, p.totalYears !== null ? `${p.totalYears} years` : 'Not found (add it in Settings)')),
        h('tr', {}, h('th', {}, 'Job titles'), h('td', {}, p.titles.join(', ') || '-')))),
      h('h3', {}, 'Skills'), skillEditor(),
      h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: async () => {
        const cv = await db.loadCv(); if (!cv) return toast('No CV file stored');
        const url = URL.createObjectURL(new Blob([cv.bytes], { type: cv.type || 'application/octet-stream' }));
        const a = h('a', { href: url, download: cv.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      } }, 'Download stored CV'))),
  ];
}

function skillEditor() {
  const wrap = h('div', { class: 'list-edit' });
  const draw = () => wrap.replaceChildren(...state.profile.skills.map((s, i) => h('span', { class: 'chip' }, s,
    h('button', { title: `Remove ${s}`, 'aria-label': `Remove ${s}`, onclick: () => { state.profile.skills.splice(i, 1); rescore(); save(); draw(); } }, '×'))));
  draw();
  const sel = h('select', { 'aria-label': 'Add a skill' }, h('option', { value: '' }, 'Add a skill…'),
    Object.keys(SKILLS).filter((s) => !state.profile.skills.includes(s)).map((s) => h('option', { value: s }, s)));
  sel.addEventListener('change', () => { if (sel.value) { state.profile.skills.push(sel.value); rescore(); save(); render(); } });
  return [wrap, sel, h('div', { class: 'help' }, 'Add skills you genuinely have but your CV does not mention clearly. Scores update instantly.')];
}

function rescore() {
  for (const j of jobs()) {
    Object.assign(j, scoreJob(j, state.profile, keywords()));
    if (j.status === 'low_match' && j.score >= state.settings.minScore) j.status = 'new';
  }
}

// ---------- Settings ----------
function viewSettings() {
  const s = structuredClone(state.settings);
  const k = { ...state.keys };
  const a = { ...state.answers };
  const listEditor = (key, placeholder, popular) => {
    const wrap = h('div', { class: 'list-edit' });
    const sug = h('div', { class: 'list-edit' });
    const draw = () => {
      wrap.replaceChildren(...s[key].map((v, i) => h('span', { class: 'chip' }, v, h('button', { 'aria-label': `Remove ${v}`, onclick: () => { s[key].splice(i, 1); draw(); } }, '×'))));
      if (popular) sug.replaceChildren(...popular.map((c) => { const on = s[key].some((x) => x.toLowerCase() === c.toLowerCase());
        return h('button', { class: on ? 'pick on' : 'pick', onclick: () => { s[key] = on ? s[key].filter((x) => x.toLowerCase() !== c.toLowerCase()) : [...s[key], c]; draw(); } }, on ? `✓ ${c}` : `+ ${c}`); }));
    };
    draw();
    const inp = h('input', { placeholder, 'aria-label': placeholder });
    const add = () => { const v = inp.value.trim().slice(0, 80); if (v.length > 1 && !s[key].some((x) => x.toLowerCase() === v.toLowerCase())) { s[key].push(v); draw(); } inp.value = ''; };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    return [wrap, h('div', { class: 'row' }, inp, h('button', { class: 'ghost', onclick: add }, 'Add')), popular && h('div', { class: 'help' }, 'Quick select (choose as many as you like):'), popular && sug];
  };
  const num = (obj, key, label, help, attrs = {}) => h('label', { class: 'f' }, h('span', {}, label),
    h('input', { type: 'number', value: obj[key] ?? '', ...attrs, oninput: (e) => { obj[key] = e.target.value === '' ? null : Number(e.target.value); } }), help && h('div', { class: 'help' }, help));
  const txt = (obj, key, label, attrs = {}) => h('label', { class: 'f' }, h('span', {}, label), h('input', { value: obj[key] || '', ...attrs, oninput: (e) => { obj[key] = e.target.value.trim(); } }));
  const unit = s.autoApproveDelaySec % 3600 === 0 ? 3600 : s.autoApproveDelaySec % 60 === 0 ? 60 : 1;
  let dVal = s.autoApproveDelaySec / unit, dUnit = unit;
  const delay = h('div', { class: 'row' }, h('input', { type: 'number', min: 1, value: dVal, 'aria-label': 'Delay', oninput: (e) => { dVal = Number(e.target.value); } }),
    h('select', { 'aria-label': 'Delay unit', onchange: (e) => { dUnit = Number(e.target.value); } }, [[1, 'seconds'], [60, 'minutes'], [3600, 'hours']].map(([v, t]) => h('option', { value: v, selected: v === unit }, t))));
  delay.hidden = s.approveMode !== 'auto';
  const seg = h('div', { class: 'seg' });
  const drawSeg = () => seg.replaceChildren(...[['manual', 'Manual'], ['auto', 'Auto-approve']].map(([v, t]) => h('button', { class: s.approveMode === v ? 'on' : '', onclick: () => { s.approveMode = v; delay.hidden = v !== 'auto'; drawSeg(); } }, t)));
  drawSeg();
  const srcBox = (id) => { const p = PROVIDERS[id];
    return h('div', { class: 'src' }, h('label', { class: 'f check' }, h('input', { type: 'checkbox', checked: s.sources[id], onchange: (e) => { s.sources[id] = e.target.checked; } }), ` ${p.name}`), h('div', { class: 'help' }, p.keyHelp)); };
  const notifyBox = h('label', { class: 'f check' }, h('input', { type: 'checkbox', checked: s.notifications, onchange: async (e) => {
    if (e.target.checked && 'Notification' in window && Notification.permission !== 'granted') {
      const r = await Notification.requestPermission(); if (r !== 'granted') { e.target.checked = false; toast('Notifications were not allowed'); return; }
    }
    s.notifications = e.target.checked;
  } }), ' Show reminders as notifications while the app is open');

  const cost = h('div', { class: 'help' });
  const drawCost = () => {
    const per = Math.max(1, (s.keywords.length || keywords().length || 1) * s.locations.length);
    cost.textContent = s.autoCheckMin ? `About ${per} API calls per check, up to ${Math.round(per * (24 * 60 / s.autoCheckMin))} a day. Free API plans have monthly limits; choose a longer interval or fewer cities if you hit them.` : '';
  };
  drawCost();

  return [
    h('h2', {}, 'Settings'),
    h('div', { class: 'card' }, h('h3', {}, 'Search'),
      h('label', { class: 'f' }, h('span', {}, 'Locations')), listEditor('locations', 'Add a city', POPULAR_CITIES),
      h('label', { class: 'f' }, h('span', {}, 'Job titles / keywords')), listEditor('keywords', 'e.g. .NET Developer'),
      h('div', { class: 'grid2' },
        h('label', { class: 'f' }, h('span', {}, 'Posted within'), h('select', { onchange: (e) => { s.datePosted = e.target.value; } },
          [['day', 'Past 24 hours'], ['week', 'Past week'], ['month', 'Past month']].map(([v, t]) => h('option', { value: v, selected: s.datePosted === v }, t)))),
        num(s, 'minScore', 'Minimum match score (%)', 'Below this, jobs go to "Low match".', { min: 0, max: 100 }))),
    h('div', { class: 'card' }, h('h3', {}, 'Approval and goals'),
      h('label', { class: 'f' }, h('span', {}, 'Approval mode')), seg,
      h('div', { class: 'help' }, 'Auto-approve moves new matching jobs to "Ready to apply" after this delay unless you dismiss them:'), delay,
      h('div', { class: 'grid2' },
        num(s, 'dailyGoal', 'Daily application goal', '1 to 50', { min: 1, max: 50 }),
        num(s, 'followUpDays', 'Follow-up reminder after (days)', null, { min: 1, max: 60 })),
      notifyBox),
    h('div', { class: 'card' }, h('h3', {}, 'New job alerts'),
      h('p', { class: 'muted small' }, 'Recruiters often look at the first applicants. With alerts on, the app checks for new jobs by itself and tells you as soon as a good match appears.'),
      h('label', { class: 'f' }, h('span', {}, 'Check for new jobs'), h('select', { 'aria-label': 'Check for new jobs', onchange: (e) => { s.autoCheckMin = Number(e.target.value); drawCost(); } },
        [[0, 'Off (only when I press Search)'], [30, 'Every 30 minutes'], [60, 'Every hour'], [180, 'Every 3 hours'], [360, 'Every 6 hours']].map(([v, label]) => h('option', { value: v, selected: s.autoCheckMin === v }, label)))),
      cost,
      h('p', { class: 'muted small' }, 'Checks run while the app is open or installed and running in the background (phones may pause it). Turn on notifications above to get an alert. For fully automatic applying, use the desktop tool.')),
    h('div', { class: 'card' }, h('h3', {}, 'Job sources'),
      h('p', { class: 'muted small' }, 'Each source needs your own free API key. Keys are stored only on this device (encrypted if you set a password).'),
      srcBox('jsearch'), txt(k, 'rapidApiKey', 'RapidAPI key (JSearch)', { type: 'password', autocomplete: 'off' }),
      srcBox('adzuna'), h('div', { class: 'grid2' }, txt(k, 'adzunaId', 'Adzuna App ID', { autocomplete: 'off' }), txt(k, 'adzunaKey', 'Adzuna App Key', { type: 'password', autocomplete: 'off' }))),
    h('div', { class: 'card' }, h('h3', {}, 'Details for cover letters'),
      h('div', { class: 'grid2' }, txt(a, 'phone', 'Mobile number', { type: 'tel' }), num(a, 'totalYears', 'Total experience (years)', null, { min: 0, max: 60, step: 'any' }),
        num(a, 'noticePeriodDays', 'Notice period (days)', null, { min: 0, max: 365 }))),
    h('div', { class: 'sticky-save' }, h('button', { onclick: () => {
      const err = validateSettings(s, k, a); if (err) return toast(err);
      s.autoApproveDelaySec = Math.round(dVal * dUnit);
      if (s.autoApproveDelaySec < 10 || s.autoApproveDelaySec > 7 * 86400) return toast('Auto-approve delay must be between 10 seconds and 7 days');
      const kwChanged = JSON.stringify(s.keywords) !== JSON.stringify(state.settings.keywords) || s.minScore !== state.settings.minScore;
      state.settings = s; state.keys = k; state.answers = a;
      if (kwChanged) rescore();
      save(); toast('Settings saved'); tick();
    } }, 'Save settings')),
  ];
}

function validateSettings(s, k, a) {
  if (!s.locations.length) return 'Add at least one location';
  if (![0, 30, 60, 180, 360].includes(s.autoCheckMin)) return 'Choose how often to check for new jobs';
  if (s.locations.length > 20 || s.keywords.length > 15) return 'Too many locations or keywords';
  if (!Number.isInteger(s.minScore) || s.minScore < 0 || s.minScore > 100) return 'Minimum match score must be 0–100';
  if (!Number.isInteger(s.dailyGoal) || s.dailyGoal < 1 || s.dailyGoal > 50) return 'Daily goal must be 1–50';
  if (!Number.isInteger(s.followUpDays) || s.followUpDays < 1 || s.followUpDays > 60) return 'Follow-up days must be 1–60';
  if (a.phone && !/^[+\d][\d\s-]{6,19}$/.test(a.phone)) return 'Invalid phone number';
  if (a.totalYears !== null && (a.totalYears < 0 || a.totalYears > 60)) return 'Experience must be 0–60 years';
  for (const v of Object.values(k)) if (v && (v.length > 200 || /\s/.test(v))) return 'API keys must not contain spaces';
  return null;
}

// ---------- Subscription ----------
function planLabel() {
  const p = plan();
  return p.mode === 'active' ? 'Plan: active' : p.mode === 'trial' ? `Trial: ${p.daysLeft}d left` : p.mode === 'expired' ? 'Subscribe' : '';
}

function planBanner() {
  const p = plan();
  if (p.mode === 'expired') return h('div', { class: 'card banner bad' }, h('b', {}, 'Your free trial has ended. '), 'Your saved jobs are still here; subscribe to keep searching. ', h('a', { href: '#plan' }, 'See plan'));
  if (p.mode === 'trial' && p.daysLeft <= 3) return h('div', { class: 'card banner' }, `Free trial: ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'} left. `, h('a', { href: '#plan' }, 'Subscribe'));
  if (p.mode === 'active' && p.daysLeft <= 5) return h('div', { class: 'card banner' }, `Your plan ends in ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'}. `, h('a', { href: '#plan' }, 'Renew'));
  return null;
}

// Re-check the stored licence in the background (at most every 12 hours unless forced)
async function refreshLicense(force) {
  if (!CONFIG.licensingEnabled || !state.licenseEmail) return;
  const last = state.license?.checkedAt ? Date.parse(state.license.checkedAt) : 0;
  if (!force && Date.now() - last < 12 * 3600e3) return;
  try {
    const r = await lookupLicense(state.licenseEmail);
    state.license = r.found ? r.license : null;
    save();
    if (['home', 'plan'].includes(route().name)) render();
  } catch { /* offline: keep the cached licence until it expires */ }
}

// "I have paid" form: sends email + UPI transaction ID so the owner can verify and activate.
function paidCard() {
  const email = h('input', { type: 'email', autocomplete: 'email', placeholder: 'Email for the plan', 'aria-label': 'Plan email', value: state.licenseEmail || '' });
  const utr = h('input', { type: 'text', inputmode: 'numeric', maxlength: '12', autocomplete: 'off', placeholder: 'UPI transaction ID (12 digits)', 'aria-label': 'UPI transaction ID' });
  const upi = h('input', { type: 'text', autocomplete: 'off', placeholder: 'UPI ID you paid from (optional)', 'aria-label': 'Your UPI ID' });
  const msg = h('div', { class: 'note' });
  const send = h('button', { onclick: async () => {
    send.disabled = true; msg.textContent = '';
    try {
      const r = await submitPaymentRequest({ email: email.value, utr: utr.value, payerUpi: upi.value });
      state.licenseEmail = r.email; await saveNow();
      utr.value = ''; msg.textContent = 'Thank you! We will check the payment and activate your plan, usually within a few hours. Then press Activate below.';
    } catch (e) { msg.textContent = e.message; } finally { send.disabled = false; }
  } }, 'Send');
  return h('div', { class: 'card' }, h('h3', {}, 'Already paid?'),
    h('p', { class: 'muted small' }, 'Find the transaction ID (UTR) in your UPI app under this payment.'),
    email, h('div', { class: 'grid2' }, utr, upi), send, msg,
    h('p', { class: 'muted small' }, 'Your email, transaction ID, UPI ID and the amount are stored securely for billing and are visible only to the site owner. Your CV and job data never leave your device.'));
}

function couponCard() {
  const email = h('input', { type: 'email', autocomplete: 'email', placeholder: 'Email for the plan', 'aria-label': 'Coupon email', value: state.licenseEmail || '' });
  const code = h('input', { type: 'text', maxlength: '20', autocomplete: 'off', placeholder: 'Coupon code', 'aria-label': 'Coupon code' });
  const msg = h('div', { class: 'note' });
  const send = h('button', { class: 'ghost', onclick: async () => {
    send.disabled = true; msg.textContent = '';
    try {
      const r = await submitCouponRequest({ email: email.value, coupon: code.value });
      state.licenseEmail = r.email; await saveNow();
      code.value = ''; msg.textContent = 'Coupon accepted. Your plan will be activated shortly; then press Activate below.';
    } catch (e) { msg.textContent = e.message; } finally { send.disabled = false; }
  } }, 'Apply coupon');
  return h('details', { class: 'card' }, h('summary', {}, 'Have a coupon?'), email, code, send, msg);
}

function viewPlan() {
  if (!CONFIG.licensingEnabled) return [h('h2', {}, 'Plan'), h('div', { class: 'card' }, 'Job Autopilot is free to use on this site.')];
  const p = plan();
  const email = h('input', { type: 'email', autocomplete: 'email', placeholder: 'Email you used when paying', value: state.licenseEmail || '', 'aria-label': 'Licence email' });
  const msg = h('div', { class: 'note' });
  const activate = h('button', { onclick: async () => {
    activate.disabled = true; msg.textContent = '';
    try {
      const r = await lookupLicense(email.value);
      state.licenseEmail = r.email;
      state.license = r.found ? r.license : null;
      await saveNow();
      if (r.found && Date.parse(r.license.expiresAt) > Date.now()) { toast('Subscription active. Thank you!'); render(); return; }
      msg.textContent = r.found ? `This subscription ended on ${fmtDay(r.license.expiresAt)}. Renew below.` : 'No active subscription found for this email yet. Payments are usually activated within a few hours.';
    } catch (e) { msg.textContent = e.message; } finally { activate.disabled = false; }
  } }, 'Activate');
  const note = `Job Autopilot ${CONFIG.planDays} days - ${state.licenseEmail || 'your email'}`;
  const payReady = !!CONFIG.upiId;
  const statusText = {
    active: state.license?.plan === 'lifetime' ? 'Lifetime access. Thank you!' : `Active until ${fmtDay(p.expiresAt)} (${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'} left).`,
    trial: `Free trial: ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'} left, until ${fmtDay(p.expiresAt)}.`,
    expired: 'Your free trial or plan has ended. Your saved jobs, notes and reminders stay available; searching for new jobs needs a plan.',
  }[p.mode];
  return [
    h('h2', {}, 'Plan'),
    h('div', { class: `card ${p.mode === 'expired' ? 'banner bad' : ''}` }, h('h3', {}, p.mode === 'active' ? 'Subscribed' : p.mode === 'trial' ? 'Free trial' : 'Subscription needed'), h('p', {}, statusText)),
    h('div', { class: 'card' }, h('h3', {}, `₹${CONFIG.priceInr} for ${CONFIG.planDays} days`),
      h('ol', { class: 'steps' },
        h('li', {}, 'Pay with any UPI app. Write your email in the payment note.'),
        h('li', {}, 'Send us the transaction ID below, so we can match your payment.'),
        h('li', {}, 'Your plan is activated for that email, usually within a few hours. Then press Activate.')),
      payReady ? [
        h('a', { class: 'btn', href: upiLink({ upiId: CONFIG.upiId, payeeName: CONFIG.payeeName, amount: CONFIG.priceInr, note }) }, `Pay ₹${CONFIG.priceInr} with UPI`),
        h('div', { class: 'row wrap' }, h('span', { class: 'muted small' }, 'UPI ID:'), h('code', {}, CONFIG.upiId),
          h('button', { class: 'ghost sm', onclick: async () => { try { await navigator.clipboard.writeText(CONFIG.upiId); toast('UPI ID copied'); } catch { toast(CONFIG.upiId); } } }, 'Copy')),
      ] : h('div', { class: 'muted small' }, 'Payment details will appear here soon.'),
      CONFIG.supportContact && h('div', { class: 'muted small' }, `Questions: ${CONFIG.supportContact}`)),
    payReady && paidCard(),
    CONFIG.licensingEnabled && couponCard(),
    h('div', { class: 'card' }, h('h3', {}, 'Activate'), h('p', { class: 'muted small' }, 'Checking your plan sends only a one-way code (hash) of your email.'),
      h('div', { class: 'row' }, email, activate), msg,
      state.licenseEmail && h('button', { class: 'ghost sm', onclick: async () => { await refreshLicense(true); toast('Checked'); render(); } }, 'Check again')),
  ];
}

// ---------- Admin (loaded on demand; access is enforced by the Firestore rules) ----------
function viewAdmin() {
  const root = h('div', {}, h('h2', {}, 'Admin'), h('div', { class: 'card muted' }, 'Loading…'));
  import('./admin.js').then((m) => { if (root.isConnected) m.renderAdmin(root, { h, toast, confirmAction }); })
    .catch(() => root.replaceChildren(h('div', { class: 'card' }, 'Could not load the admin page. Check your connection.')));
  return root;
}

// ---------- Data & privacy ----------
function viewData() {
  const pwd1 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'New password (min 8 characters)', 'aria-label': 'New password' });
  const pwd2 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Repeat password', 'aria-label': 'Repeat password' });
  const bpwd = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Backup password (optional, recommended)', 'aria-label': 'Backup password' });
  const rfile = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Backup file' });
  const rpwd = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Backup password (if it has one)', 'aria-label': 'Restore password' });
  const count = jobs().length;
  return [
    h('h2', {}, 'Data and privacy'),
    h('div', { class: 'card' }, h('h3', {}, 'Where your data lives'),
      h('p', {}, 'Everything (your CV, profile, API keys, jobs and notes) is stored only in this browser on this device. There is no server and no account. Clearing your browser data or uninstalling the app deletes it, so keep a backup.'),
      h('p', { class: 'muted small' }, `${count} jobs tracked · CV: ${state.cvName || 'none'} · Lock: ${db.locked ? 'on' : 'off'}`)),
    h('div', { class: 'card' }, h('h3', {}, 'Password lock'),
      h('p', { class: 'muted small' }, 'Encrypts your data on this device with AES-256. If you forget the password, the data cannot be recovered, so keep a backup.'),
      h('div', { class: 'grid2' }, pwd1, pwd2),
      h('div', { class: 'row wrap' },
        h('button', { onclick: async () => {
          if (pwd1.value.length < 8) return toast('Use at least 8 characters');
          if (pwd1.value !== pwd2.value) return toast('Passwords do not match');
          await db.setPassword(pwd1.value, state, await db.loadCv()); toast(db.locked ? 'Password set. Your data is encrypted.' : 'Done'); render();
        } }, db.locked ? 'Change password' : 'Set password'),
        db.locked && h('button', { class: 'ghost', onclick: async () => { if (!confirmAction('Remove the password and store data unencrypted?')) return; await db.setPassword(null, state, await db.loadCv()); toast('Password removed'); render(); } }, 'Remove password'),
        db.locked && h('button', { class: 'ghost', onclick: async () => { await saveNow(); db.lock(); state = DEFAULT_STATE(); showLock(); } }, 'Lock now'))),
    h('div', { class: 'card' }, h('h3', {}, 'Backup'),
      h('p', { class: 'muted small' }, 'Download everything as one file to move to a new phone or computer. With a password, the file is encrypted.'),
      bpwd, h('button', { onclick: async () => {
        const text = await makeBackup(state, await db.loadCv(), bpwd.value || null);
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const a = h('a', { href: url, download: `job-autopilot-backup-${new Date().toISOString().slice(0, 10)}.json` });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast('Backup downloaded');
      } }, 'Download backup')),
    h('div', { class: 'card' }, h('h3', {}, 'Restore'),
      h('p', { class: 'muted small' }, 'Replaces the data on this device with the backup.'),
      rfile, rpwd, h('button', { class: 'ghost', onclick: async () => {
        const f = rfile.files[0]; if (!f) return toast('Choose a backup file');
        if (f.size > 40 * 1024 * 1024) return toast('This file is too large');
        try {
          const { state: s, cv } = await readBackup(await f.text(), rpwd.value || null);
          if (!confirmAction('Replace all data on this device with this backup?')) return;
          state = mergeState(s); await saveNow(); if (cv) await db.saveCv(cv);
          toast('Backup restored'); go('#home');
        } catch (e) { toast(e.message); }
      } }, 'Restore backup')),
    h('div', { class: 'card danger-zone' }, h('h3', {}, 'Erase all data'),
      h('p', { class: 'muted small' }, 'Permanently deletes your CV, keys, jobs and settings from this device.'),
      h('button', { class: 'danger', onclick: async () => { if (!confirmAction('Erase everything on this device? This cannot be undone.')) return; await db.wipe(); state = DEFAULT_STATE(); await saveNow(); toast('All data erased'); go('#home'); } }, 'Erase everything')),
  ];
}

// Apply widths for bars without inline style attributes (CSP-friendly: CSSOM is allowed)
new MutationObserver(() => {
  for (const el of document.querySelectorAll('[data-w]')) el.style.width = `${el.dataset.w}%`;
  for (const el of document.querySelectorAll('[data-h]')) el.style.height = `${el.dataset.h}%`;
  for (const el of document.querySelectorAll('[data-pct]')) el.style.width = `${el.dataset.pct}%`;
}).observe(document.documentElement, { childList: true, subtree: true });

// ---------- service worker (offline + install) ----------
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // A tapped notification asks the open app to show the right page (only in-app hashes are accepted)
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'open' && /^#[a-z/]+$/.test(e.data.hash)) location.hash = e.data.hash; });
}

boot().catch((e) => { document.body.textContent = `Could not start: ${e.message}`; });

// Test hook, only when served from this machine (never on the public site)
if (['127.0.0.1', 'localhost'].includes(location.hostname)) window.__ja = { get state() { return state; }, runSearch, tick, refreshAnnouncement };
