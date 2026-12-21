// Job Autopilot web app: a static, installable PWA. All data stays on the user's device.
// Security: data is only inserted with textContent (never innerHTML); links are restricted to http(s).
import { LocalDB, makeBackup, readBackup } from './db.js';
import { parseCv } from './core/profile.js';
import { scoreJob } from './core/match.js';
import { tailorSuggestions, coverLetter, tailoredCv } from './core/tailor.js';
import { skillGap, weeklyStats, dueReminders, appliedOn } from './core/insights.js';
import { PROVIDERS, jobKey, safeUrl } from './search.js';
import { extractText, MAX_CV_BYTES } from './cv-reader.js';
import { SKILLS } from './core/skills.js';
import { CONFIG, lookupLicense, submitPaymentRequest, submitCouponRequest, fetchAnnouncement } from './licensing.js';
import { licenseStatus, upiLink, isEmail } from './core/license.js';
import { COURSES, REVIEWED } from './data/courses.js';
import { parseFeed, isNewCourse } from './core/feed.js';
import { cvHealth, linkedinHeadline, linkedinAbout } from './core/cvcheck.js';
import { workMode, experienceAsked, experienceFit, wantsImmediate, salaryRange, postedAgo, duplicateIds, similarJobs, weekReport, highlightParts } from './core/jobplus.js';
import { primaryData, parseAuthFragment } from './core/cloud.js';
import { googleReady, startGoogleSignIn, finishGoogleSignIn, saveSummary, loadSummary, deleteSummary } from './cloud.js';

// Back from Google sign-in: take the token out of the address before the router sees it
const authReturn = parseAuthFragment(location.hash);
if (authReturn) history.replaceState(null, '', `${location.pathname}${location.search}#home`);
import { rankCourses, filterCourses, CREDENTIAL_LABEL } from './core/courses.js';
import { PATHS } from './data/paths.js';
import { INTERVIEW, GENERAL, ASK_THEM, HR_ROUND } from './data/interview.js';
import { cvQuestions } from './core/prep.js';
import {
  hubDefaults, courseFilter, sortCourses, providers, courseSkills, makeCustomCourse, finishEstimate, targetStatus, compareRows, shareText,
  pathEta, arrangePaths, totalMinutes, daysStudied, longestStreak, weekSummary, heatmap, addCourseMinutes, timerMinutes, achievements,
  certStatus, certsForLinkedIn, learningCsv, monthlyReport, qKey, practiceStats, searchQuestions, mockSet, weakSkills, starText,
  PREP_CHECKLIST, interviewCountdown, upcomingInterviews, nextAction, WEEKDAYS, FORMATS,
} from './core/hub.js';
import { MESSAGE_KINDS, draftMessage, mailtoLink, OFFER_FIELDS, compareOffers, sanitizeOffer, offerTotal, firstYear, inr, lakh, noReply, ANSWER_FIELDS, answerBankText } from './core/messages.js';
import { globalSearch, profileStrength } from './core/search.js';
import { hiddenReason, icsEvent, funnel, staleDays, portalSearchLinks, jobSource, JOB_SOURCES, careerSiteLinks, recruiterLinks, digestDue, digestText } from './core/extras.js';
import { JOB_SORTS, searchJobs, sortJobs, jobsCsv, companyHistory, jobSummary, coursesForSkills, setupSteps, upcomingWeek } from './core/tracker.js';
import { inHand, archiveDue, savedSearch, savedHits, dailyQuestions } from './core/autoplus.js';
import { makePrepView, companyMini, prepTimerStart } from './prep-view.js';
import { makeCvTemplatesView } from './cv-templates-view.js';
import { atsCheck } from './core/ats.js';
import { jobSummary as jobAtGlance, noticeFit, autofillValues, autofillBookmarklet, prepPackDue } from './core/jobfacts.js';
import { ghostInfo, applyEarly, salaryAsk, institutions, referralLinks, cvVersionStats, cvForApply, savedJobFromParams, bookmarkletCode } from './core/more.js';
import { COMPANY_KINDS, companyKind, bestRank, bestPicks, typicalPay, companyParagraph, crossKey } from './core/rank.js';
import { companyKey } from './core/company.js';
import { AI_PROVIDERS, aiReady, askAI, coverPrompt, cleanCover } from './core/ai.js';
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
function toast(msg, action) {
  const t = $('#toast');
  t.replaceChildren(msg, ...(action ? [' ', h('button', { class: 'toast-act', onclick: () => { t.hidden = true; action.fn(); } }, action.label)] : []));
  t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, action ? 6000 : 3800);
}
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
    sources: { linkedin: true, naukri: true, bigco: true, remotive: true, greenhouse: true, lever: true, jooble: true, careerjet: true, jsearch: true, adzuna: false }, boards: [], preferKinds: ['product'], applyMinScore: 70, companyKinds: {}, notifications: false, autoCheckMin: 0, theme: 'system', hiddenCompanies: [], excludeWords: [], dreamCompanies: [], autoArchiveDays: 30, dailyDigest: true, aiProvider: 'gemini', aiModel: '', aiUseCv: false,
  },
  keys: { rapidApiKey: '', adzunaId: '', adzunaKey: '', aiKey: '', joobleKey: '', careerjetAffid: '' },
  prep: { history: [] },
  answers: { phone: '', totalYears: null, noticePeriodDays: null },
  jobs: {}, notified: [], lastSearchAt: null,
  trialStartedAt: null, license: null, licenseEmail: '',
  learning: { ...emptyLearning(), ...hubDefaults() },
  announcement: null, announcementCheckedAt: null, dismissedAnnouncement: '', setupHidden: false, lastBackupAt: null, adminDevice: '', courseFeed: null,
  mode: 'offline', cloud: null, cloudSynced: '', cloudRestore: null, loginPromptAt: null, textSize: 'normal', savedSearches: [],
});
const STATUS = {
  new: 'Awaiting approval', shortlisted: 'Ready to apply', applied: 'Applied', interview: 'Interview', offer: 'Offer',
  rejected: 'Not selected', dismissed: 'Dismissed', low_match: 'Low match',
};

const db = new LocalDB();
let state = DEFAULT_STATE();
let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => db.saveState(state).catch((e) => toast(`Could not save: ${e.message}`)), 150); scheduleCloudSync(); }
async function saveNow() { clearTimeout(saveTimer); await db.saveState(state); }
const jobs = () => Object.values(state.jobs);
const keywords = () => (state.settings.keywords.length ? state.settings.keywords : state.profile?.suggestedKeywords || []);

function mergeState(loaded) {
  const d = DEFAULT_STATE();
  // Every job found is shown for the user to decide; jobs once hidden as "Low match" come back to Awaiting approval
  for (const j of Object.values(loaded?.jobs || {})) if (j.status === 'low_match') j.status = 'new';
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
  loadCourseFeed();
  $('#lock').hidden = true;
  $('#app').hidden = false;
  if (!started) { window.addEventListener('hashchange', render); setupGlobalSearch(); setupChrome(); started = true; }
  render();
  if (authReturn) completeSignIn(); else maybeLoginPrompt();
  if (state.mode === 'online') scheduleCloudSync();
  clearInterval(ticker);
  ticker = setInterval(tick, 30000);
  tick();
}

function tick() {
  autoApprove();
  morningDigest();
  autoArchive();
  notifyDue();
  notifyStudy();
  notifyPrepPacks();
  autoCheck();
}

function autoApprove() {
  const s = state.settings;
  if (s.approveMode !== 'auto') return;
  // Auto-approve only jobs at or above the apply score, best first, at most the daily goal per day
  const today = new Date().toDateString();
  const doneToday = jobs().filter((j) => j.approvedBy === 'auto' && j.shortlistedAt && new Date(j.shortlistedAt).toDateString() === today).length;
  let room = Math.max(0, (s.dailyGoal || 10) - doneToday);
  let n = 0;
  const due = jobs().filter((j) => j.status === 'new' && !j.archived && (j.score || 0) >= (s.applyMinScore ?? 70) && Date.now() - Date.parse(j.foundAt) >= s.autoApproveDelaySec * 1000)
    .sort((a, b) => (b.score || 0) - (a.score || 0));
  for (const j of due) {
    if (room-- <= 0) break;
    j.status = 'shortlisted'; j.shortlistedAt = new Date().toISOString(); j.approvedBy = 'auto'; n++;
  }
  if (n) { save(); if (['jobs', 'home'].includes(route().name)) render(); }
}

// ATS check for one job: score out of 100, skills and keywords the CV is missing, and format problems.
// "I have this" adds a skill to the profile (and the CV templates and tailored CV) in one tap.
function atsCard(j) {
  if (!state.cvText || !(j.description || '').trim()) return null;
  const r = atsCheck(j, state.profile || {}, state.cvText);
  const cls = r.score >= 75 ? 'hi' : r.score >= 55 ? 'mid' : 'lo';
  const addSkill = (sk) => {
    if (!state.profile.skills.includes(sk)) state.profile.skills.push(sk);
    if (state.cvEdits && !state.cvEdits.skills.includes(sk)) state.cvEdits.skills.push(sk);
    rescore(); save(); render(); toast(`${sk} added to your skills. It now shows in your tailored CV and CV templates.`);
  };
  return h('div', { class: 'card ats-card' },
    h('div', { class: 'bar' }, h('h3', {}, 'ATS check'), h('span', { class: `score ${cls}`, title: 'How well your CV fits this job for applicant tracking systems' }, `ATS score ${r.score}/100`)),
    h('div', { class: 'meter' }, h('div', { class: 'meter-fill', 'data-pct': r.score }), h('span', {}, r.verdict)),
    h('p', { class: 'muted small' }, `Skills ${r.parts.skills}/55 · keywords ${r.parts.keywords}/20 · job title ${r.parts.title}/10 · format ${r.parts.format}/15`),
    r.matched.length > 0 && h('div', {}, h('div', { class: 'small muted' }, 'In your CV'), h('div', { class: 'chips' }, r.matched.map((m) => h('span', { class: 'chip ok' }, `✓ ${m}`)))),
    r.missingSkills.length > 0 && h('div', {}, h('div', { class: 'small muted' }, 'Skills this job asks for that your CV does not show. Add only the ones you really have:'),
      h('div', { class: 'chips' }, r.missingSkills.map((m) => h('span', { class: 'chip miss' }, m, ' ', h('button', { class: 'ghost sm', onclick: () => addSkill(m), 'aria-label': `I have ${m}: add it to my CV` }, 'I have this'))))),
    r.missingKeywords.length > 0 && h('div', {}, h('div', { class: 'small muted' }, 'Words the job repeats that your CV does not use (add them in your own words where true):'),
      h('div', { class: 'chips' }, r.missingKeywords.map((a) => h('span', { class: 'chip ats', title: `Appears ${a.count} times in the description` }, `${a.word} ×${a.count}`)))),
    !r.titleHit && h('p', { class: 'small why' }, `Your CV does not mention the role "${j.title}". If it fits your experience, use it in your summary or title line.`),
    r.issues.length > 0 && h('div', {}, h('div', { class: 'small muted' }, 'Format problems ATS software trips on:'), h('ul', { class: 'list' }, r.issues.map((x) => h('li', {}, x)))),
    h('div', { class: 'row wrap' }, h('button', { class: 'sm', onclick: () => printCv(state.profile, j) }, 'Download CV tailored for this job (PDF)'), h('a', { class: 'btn ghost sm', href: '#cvt' }, 'Pick a CV template')));
}

// Apply early: a strong match posted in the last 24 hours gets a notification right away
async function notifyApplyEarly(list) {
  const hot = list.filter((j) => applyEarly(j, state.settings.applyMinScore ?? 70)).sort((a, b) => b.score - a.score);
  if (!hot.length || !state.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  const body = hot.slice(0, 3).map((j) => `${j.title} · ${j.company || ''} (${j.score}%)`).join('\n') + (hot.length > 3 ? `\n+${hot.length - 3} more` : '');
  try { const reg = await navigator.serviceWorker?.getRegistration?.(); reg ? await reg.showNotification(`Apply early: ${hot.length} fresh strong match${hot.length > 1 ? 'es' : ''}`, { body, tag: 'apply-early', icon: 'icons/icon-192.png', data: { url: './#jobs' } }) : new Notification('Apply early', { body }); } catch { /* best effort */ }
}

// Which sources returned jobs in the last search, and which failed (and why)
function sourceHealthCard() {
  const ls = state.lastSearch;
  if (!ls?.sources?.length) return null;
  const bad = ls.sources.filter((x) => x.errors.length && !x.found).length;
  return h('details', { class: 'card source-health', open: bad > 0 },
    h('summary', {}, h('b', {}, 'Last search by source'), ` · ${fmtDate(ls.at)} · ${ls.sources.length - bad}/${ls.sources.length} sources answered`),
    h('table', { class: 'health' }, h('thead', {}, h('tr', {}, h('th', {}, 'Source'), h('th', {}, 'Found'), h('th', {}, 'New'), h('th', {}, 'Status'))),
      h('tbody', {}, ls.sources.map((x) => h('tr', {},
        h('td', {}, x.name), h('td', {}, String(x.found)), h('td', {}, String(x.added)),
        h('td', { class: x.errors.length && !x.found ? 'bad' : x.errors.length ? 'warn' : 'ok' }, x.errors.length ? `${x.found ? 'Partly failed' : 'Failed'}: ${x.errors[0]}` : x.found ? 'OK' : 'OK, no matching jobs'))))),
    h('p', { class: 'muted small' }, 'A source that keeps failing may have changed its website or be blocking searches for now; the others keep working.'));
}

// "Save this job": a job page opened through the bookmark button or the phone's Share menu
function viewAddSaved(arg, query) {
  const job = savedJobFromParams(new URLSearchParams(query || ''));
  if (!job) return h('div', { class: 'empty' }, h('h2', {}, 'Nothing to save'), h('p', {}, 'Open a job page and use the "Save to Job Autopilot" bookmark or your phone\'s Share menu.'), h('a', { class: 'btn', href: '#jobs' }, 'Go to jobs'));
  const existing = jobs().find((j) => j.sourceId === job.sourceId || (job.url && j.url === job.url));
  let j = existing;
  if (!j) {
    const id = `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    j = { id, key: jobKey(job), ...job, foundAt: new Date().toISOString(), searchKeyword: 'saved' };
    if (state.profile) Object.assign(j, scoreJob(j, state.profile, keywords()));
    j.status = 'new';
    state.jobs[id] = j;
    save();
  }
  history.replaceState(null, '', `#job/${encodeURIComponent(j.id)}`);
  setTimeout(() => { render(); toast(existing ? 'This job was already in your list' : 'Job saved to your list'); }, 0);
  return h('div', { class: 'empty' }, 'Saving…');
}

// Bookmark button and phone Share, explained where jobs are searched
function saveAnywhereCard() {
  const bm = h('a', { class: 'btn bookmarklet', href: bookmarkletCode(location.origin), title: 'Drag me to your bookmarks bar', onclick: (e) => { e.preventDefault(); toast('Drag this button to your bookmarks bar, then press it on any job page'); } }, '★ Save to Job Autopilot');
  return h('details', { class: 'card' }, h('summary', {}, h('b', {}, 'Save jobs from any website')),
    h('p', { class: 'small' }, 'Found a job on Naukri, LinkedIn or a company site that is not in your list? Save it in one tap; it is scored against your CV and joins the same list.'),
    h('ol', { class: 'list small' },
      h('li', {}, 'On a computer: drag this button to your bookmarks bar: ', bm, '. On a job page, press it. Select the job text first if the page is long.'),
      h('li', {}, 'On an Android phone: install this site (browser menu → Install app or Add to Home screen). Then, on any job page, tap Share → Job Autopilot.')),
    h('h4', {}, 'Fill application forms in one tap'),
    h('p', { class: 'small' }, 'Drag this to your bookmarks bar too: ', h('a', { class: 'btn bookmarklet', href: autofillBookmarklet(autofillValues(state.profile || {}, state.answers)), onclick: (e) => { e.preventDefault(); toast('Drag this button to your bookmarks bar, then press it on an application form'); } }, '✎ Fill application form'),
      '. On a company career site\'s form (Workday, Greenhouse, Lever and others), press it: your name, email, phone, city, LinkedIn, experience, notice period and CTC are filled in. It never submits; check and submit yourself.'),
    h('p', { class: 'small muted' }, 'Your details are saved inside this bookmark in your own browser only. If you change your details, drag the button again.'));
}

// Remember which CV was downloaded last, so the job marked applied next records which CV it got
function noteCv(name, jobId = null) {
  state.lastCvDownload = { name, at: new Date().toISOString(), jobId };
  state.cvNames = [...new Set([...(state.cvNames || []), name])].slice(-40);
  save();
}

// ---------- Interview prep pack ----------
// The day before an interview: a notification, and one page with everything for that interview
async function notifyPrepPacks() {
  const due = jobs().filter((j) => prepPackDue(j));
  if (!due.length) return;
  for (const j of due) j.prepPackSentFor = j.interviewAt;
  save();
  if (!state.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  for (const j of due.slice(0, 3)) {
    const body = `${j.title} at ${j.company}, ${fmtDate(j.interviewAt)}. Your prep pack is ready: company, questions, ATS check and what to say about CTC.`;
    try { const reg = await navigator.serviceWorker?.getRegistration?.(); reg ? await reg.showNotification('Interview tomorrow', { body, tag: `pack-${j.id}`, icon: 'icons/icon-192.png', data: { url: `./#pack/${encodeURIComponent(j.id)}` } }) : new Notification('Interview tomorrow', { body }); } catch { /* best effort */ }
  }
}
function viewPrepPack(id) {
  const j = state.jobs[id];
  if (!j) return h('div', { class: 'empty' }, h('h2', {}, 'Job not found'), h('a', { class: 'btn', href: '#jobs' }, 'Go to jobs'));
  const glance = jobAtGlance(j, { years: myYears(), noticeDays: state.answers.noticePeriodDays, mySkills: state.profile?.skills || [] });
  const qs = state.profile ? cvQuestions(state.profile, state.cvText, { job: j, interview: INTERVIEW, general: GENERAL, hr: HR_ROUND, round: 'mixed', practised: {}, n: 10 }) : [];
  const ai = j.aiCompany;
  return [
    h('a', { href: `#job/${encodeURIComponent(j.id)}`, class: 'back' }, '← Job'),
    h('div', { class: 'card' }, h('h2', {}, `Interview prep: ${j.title}`), h('div', { class: 'company' }, j.company),
      j.interviewAt && h('p', {}, h('b', {}, `Interview: ${fmtDate(j.interviewAt)}`)),
      h('div', { class: 'row wrap' }, h('button', { class: 'ghost sm', onclick: () => window.print() }, 'Print or save as PDF'), h('a', { class: 'btn sm', href: `#prep/${encodeURIComponent(j.id)}` }, 'Practise a mock interview'))),
    h('div', { class: 'card glance' }, h('h3', {}, 'The job at a glance'), h('dl', {}, glance.lines.flatMap((x) => [h('dt', {}, x.k), h('dd', {}, x.v)]))),
    companyAboutCard(j),
    ai?.about && h('div', { class: 'card' }, h('h3', {}, 'Company briefing'), h('p', {}, ai.about), ai.process?.length && h('ul', { class: 'list' }, ai.process.map((x) => h('li', {}, x)))),
    qs.length > 0 && h('div', { class: 'card' }, h('h3', {}, 'Likely questions'), h('ol', { class: 'list' }, qs.map((q) => h('li', {}, q.q, q.cover && h('div', { class: 'small muted' }, `Cover: ${q.cover}`))))),
    h('div', { class: 'card' }, h('h3', {}, 'Questions to ask them'), h('ul', { class: 'list' }, ASK_THEM.slice(0, 5).map((x) => h('li', {}, typeof x === 'string' ? x : x.q)))),
    atsCard(j),
    j.notes && h('div', { class: 'card' }, h('h3', {}, 'Your notes'), h('p', { class: 'pre' }, j.notes)),
  ];
}

// ---------- Layoff news ----------
// Headlines from the last 6 months that mention the company and layoffs (GDELT, via /api/news),
// kept on this device for 7 days. Matched by name only, so it can be wrong.
const newsLoading = new Set();
function layoffNews(company, onDone) {
  const ck = companyKey(company);
  if (!ck) return null;
  const cache = (state.newsCache ||= {});
  const e = cache[ck];
  if ((!e || Date.now() - Date.parse(e.at) > 7 * 864e5) && !newsLoading.has(ck) && navigator.onLine !== false) {
    newsLoading.add(ck);
    fetch(`/api/news?company=${encodeURIComponent(company)}`, { credentials: 'omit', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null)).then((b) => { if (b) { cache[ck] = { at: new Date().toISOString(), articles: b.articles || [] }; save(); onDone?.(); } })
      .catch(() => {}).finally(() => newsLoading.delete(ck));
  }
  return e?.articles || null;
}
function layoffBox(j) {
  const arts = layoffNews(j.company, () => { if (route().name === 'job') render(); });
  if (!arts?.length) return null;
  return h('div', { class: 'banner warn layoffs' }, h('b', {}, `Layoff news about ${j.company} in the last 6 months`),
    h('ul', { class: 'list small' }, arts.slice(0, 3).map((a) => h('li', {}, link(a.url, a.title), a.when ? ` (${a.when}, ${a.source})` : ''))),
    h('p', { class: 'small muted' }, 'Found by matching the company name in news headlines (GDELT), so it can be about another company with a similar name. Read before deciding.'));
}

// ---------- Telegram ----------
function telegramCard() {
  const online = state.mode === 'online' && !!state.cloud;
  const t = state.telegram || {};
  const status = h('p', { class: 'small', role: 'status' });
  const box = h('div', { class: 'card telegram' }, h('h3', {}, 'Daily jobs on Telegram'),
    h('p', { class: 'small muted' }, 'Every morning around 8:45, up to 5 new jobs for your titles and cities arrive on Telegram, even when this app is closed. The server keeps only your Telegram chat, job titles, cities and skills (no CV, name or contact details).'));
  if (!online) { box.append(h('p', { class: 'small' }, 'This needs Online mode (switch at the top right and sign in with Google).')); return box; }
  if (t.token) {
    box.append(h('p', {}, '✓ Telegram is linked. Send /stop in the chat, or press Stop here, to turn it off.'),
      h('button', { class: 'ghost sm', onclick: async () => { await fetch('/api/telegram/stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: t.token }) }).catch(() => {}); state.telegram = {}; save(); render(); toast('Telegram messages stopped'); } }, 'Stop'));
    return box;
  }
  const go = h('button', { onclick: async () => {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    let r;
    try { r = await (await fetch('/api/telegram/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, titles: keywords(), cities: state.settings.locations, skills: state.profile?.skills || [] }) })).json(); } catch { r = null; }
    if (!r?.ok) { status.textContent = r?.message || r?.error || 'Telegram alerts are not available right now.'; return; }
    window.open(r.link, '_blank', 'noopener');
    status.textContent = 'In Telegram, press Start. Waiting for it…';
    for (let i = 0; i < 30; i++) {
      await new Promise((res) => setTimeout(res, 4000));
      let c;
      try { c = await (await fetch(`/api/telegram/claim?code=${code}`)).json(); } catch { c = null; }
      if (c?.linked) { state.telegram = { token: c.token, at: new Date().toISOString() }; save(); toast('Telegram linked'); render(); return; }
    }
    status.textContent = 'Did not see the Start message yet. Press the button again and then Start in Telegram.';
  } }, 'Link Telegram');
  box.append(go, status);
  fetch('/api/telegram/status').then((r) => r.json()).then((x) => { if (!x.ready) { go.disabled = true; status.textContent = 'Telegram alerts are not switched on for this site yet.'; } }).catch(() => {});
  return box;
}

// Morning digest: once a day after 9 AM, the 5 best open jobs (by Expectations match). Shown on Home,
// sent as a notification when alerts are on, and can be emailed to yourself in one tap.
function todaysTop() {
  const open = jobs().filter((j) => ['new', 'shortlisted'].includes(j.status) && !j.archived);
  return bestPicks(open, { minScore: 0, limit: 5, ...rankOpts() });
}
async function morningDigest() {
  if (state.settings.dailyDigest === false || !digestDue(state.digestDay, new Date(), 9)) return;
  const top = todaysTop();
  if (!top.length) return;
  state.digestDay = new Date().toDateString(); save();
  if (!state.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  const body = top.slice(0, 3).map(({ job }) => `${job.title} · ${job.company || ''} (${job.score}%)`).join('\n');
  try { const reg = await navigator.serviceWorker?.getRegistration?.(); reg ? await reg.showNotification('Your top jobs today', { body, tag: 'digest', icon: 'icons/icon-192.png', data: { url: './#jobs' } }) : new Notification('Your top jobs today', { body }); } catch { /* best effort */ }
}
function digestCard() {
  const top = todaysTop();
  if (!top.length) return null;
  const to = state.profile?.email || '';
  const mail = `mailto:${encodeURIComponent(to)}?${new URLSearchParams({ subject: `Top ${top.length} jobs for ${new Date().toDateString()}`, body: digestText(top) }).toString().replace(/\+/g, '%20')}`;
  return h('div', { class: 'card digest' }, h('div', { class: 'bar' }, h('h3', {}, `Today's top ${top.length} jobs`), h('a', { class: 'btn ghost sm', href: mail }, 'Email this list to me')),
    h('ol', { class: 'picks' }, top.map(({ job, rank }) => h('li', {}, h('a', { href: `#job/${encodeURIComponent(job.id)}` }, job.title), ` · ${job.company || 'Company not shown'} · CV match ${job.score}% · Expectations match ${rank}%`))),
    h('p', { class: 'muted small' }, 'Updated every morning from the jobs on this device. With job alerts on, you also get it as a notification at 9 AM.'));
}

// Old closed, dismissed and untouched jobs move to the archive by themselves (Settings > Archive).
function autoArchive() {
  const days = state.settings.autoArchiveDays;
  if (!days) return;
  let n = 0;
  for (const j of jobs()) if (archiveDue(j, days)) { j.archived = true; j.archivedAt = new Date().toISOString(); n++; }
  if (n) { save(); if (['jobs', 'home'].includes(route().name)) render(); }
}

// Tell the user about new matching jobs right away: applying early gets more attention.
async function alertNewJobs(fresh) {
  const best = [...fresh].sort((a, b) => b.score - a.score)[0];
  const text = `${fresh.length} new job${fresh.length === 1 ? '' : 's'} match your CV. Best: ${best.title} at ${best.company || 'a company'} (${best.score}%).`;
  const saved = (state.savedSearches || []).map((x) => [x.q, savedHits(x, fresh, searchJobs)]).filter(([, n]) => n > 0);
  const text2 = saved.length ? `${text} Saved searches: ${saved.map(([q, n]) => `${q} (${n})`).join(', ')}.` : text;
  toast(text2);
  if (!state.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) await reg.showNotification('New jobs for you', { body: text2, tag: 'new-jobs', icon: 'icons/icon-192.png', data: { url: './#jobs/new' } });
    else new Notification('New jobs for you', { body: text2 });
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
  const [path, query = ''] = (location.hash.replace(/^#\/?/, '') || 'home').split('?');
  const [name, ...rest] = (path || 'home').split('/');
  return { name, arg: decodeURIComponent(rest.join('/')), query };
}
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
// Context for views that live in their own files (state is read live, it is replaced on unlock)
const viewCtx = { h, link, toast, save, render: () => render(), go, jobs, noteCv: (...a) => noteCv(...a), cvStats: () => cvVersionStats(jobs()), geminiSetup: (...a) => geminiSetup(...a), signIn: () => { try { startGoogleSignIn(); } catch (e) { toast(e.message); } }, companyLogo: (...a) => companyLogo(...a), lakh, STATUS, copyText: (...a) => copyText(...a), get state() { return state; } };
let viewPrepFn = null;
const viewPrep = (arg) => (viewPrepFn ||= makePrepView(viewCtx))(arg);
let viewCvtFn = null;
const viewCvTemplates = (arg) => (viewCvtFn ||= makeCvTemplatesView(viewCtx))(arg);

let lastHash = null;
function applyTheme() {
  const t = state.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  document.documentElement.dataset.size = state.textSize || 'normal';
  const tb = $('#theme-btn'); if (tb) { const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); tb.textContent = dark ? '☀' : '☾'; tb.title = dark ? 'Switch to light theme' : 'Switch to dark theme'; tb.setAttribute('aria-label', tb.title); }
}
function render() {
  applyTheme();
  const r = route();
  const pageChanged = location.hash !== lastHash;
  lastHash = location.hash;
  // Admin tab: only on a device where the owner or an admin has signed in to the admin page,
  // or whose plan email is the owner's. Showing it is a shortcut, not access: Firestore rules decide.
  $('#nav-admin').hidden = !(state.adminDevice || (state.licenseEmail && state.licenseEmail === CONFIG.ownerEmail));
  for (const a of document.querySelectorAll('nav [data-route]')) a.classList.toggle('active', a.dataset.route === r.name || (r.name === 'job' && a.dataset.route === 'jobs') || (r.name === 'skills' && a.dataset.route === 'hub') || (r.name === 'cvt' && a.dataset.route === 'cv'));
  const due = dueReminders(jobs(), { followUpDays: state.settings.followUpDays }).length;
  $('#nav-badge').textContent = due || '';
  const planLink = $('#plan-link');
  if (planLink) { planLink.hidden = !CONFIG.licensingEnabled; planLink.textContent = planLabel(); }
  renderAccount();
  const view = { home: viewHome, jobs: viewJobs, job: viewJob, skills: viewSkillHub, hub: viewSkillHub, cv: viewCv, cvt: viewCvTemplates, add: viewAddSaved, pack: viewPrepPack, prep: viewPrep, settings: viewSettings, data: viewData, plan: viewPlan, admin: viewAdmin }[r.name] || viewHome;
  $('#view').replaceChildren(...[view(r.arg, r.query)].flat(Infinity).filter(Boolean));
  if (pageChanged) window.scrollTo(0, 0); // in-page updates keep the scroll position
}

// Offline notice (searching and plan checks need the internet; everything else works offline)
const offlineBar = h('div', { class: 'offline', role: 'status', hidden: true }, 'You are offline. Your data is safe on this device; searching needs the internet.');
document.body.append(offlineBar);
const showOnline = () => { offlineBar.hidden = navigator.onLine !== false; };
window.addEventListener('online', showOnline);
window.addEventListener('offline', showOnline);
showOnline();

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

// Home: the best new matches to look at today
// Saved searches with new jobs, on the Home page
function savedSearchesCard() {
  const rows = (state.savedSearches || []).map((x) => [x, savedHits(x, jobs(), searchJobs)]).filter(([, n]) => n > 0);
  if (!rows.length) return null;
  return h('div', { class: 'card' }, h('h3', {}, 'New in your saved searches'),
    h('ul', { class: 'list' }, rows.map(([x, n]) => h('li', {}, h('a', { href: '#jobs/all', onclick: () => { jobsUi.q = x.q; x.seenAt = new Date().toISOString(); save(); } }, x.q), h('span', { class: 'count new' }, `${n} new`)))));
}

// Five interview questions picked automatically every day from the skills on the CV
function dailyPracticeCard() {
  const L = state.learning;
  const skills = [...(state.profile?.skills || [])];
  const list = dailyQuestions(questionGroups(), skills, {}, dayKey(), 5, qKey);
  if (!list.length) return null;
  const done = list.filter((x) => L.practised[qKey(x.skill, x.q)]).length;
  return h('div', { class: 'card daily-q' }, h('div', { class: 'bar' }, h('h3', {}, "Today's 5 interview questions"), h('span', { class: `score ${done === list.length ? 'hi' : 'mid'}` }, `${done}/${list.length} done`)),
    h('p', { class: 'muted small' }, 'A new set every day from the skills on your CV. Say the answer out loud, then tick it.'),
    h('ol', { class: 'list qlist' }, list.map((x) => { const key = qKey(x.skill, x.q); return h('li', { class: L.practised[key] ? 'practised' : '' },
      h('div', { class: 'grow' }, h('span', { class: 'chip' }, x.skill), ' ', x.q,
        x.hint && h('details', { class: 'small' }, h('summary', {}, 'Hint'), x.hint)),
      h('label', { class: 'small check' }, h('input', { type: 'checkbox', checked: Boolean(L.practised[key]), onchange: (e) => { if (e.target.checked) L.practised[key] = dayKey(); else delete L.practised[key]; save(); render(); } }), ' Done')); })),
    done === list.length && h('div', { class: 'note ok' }, 'All done for today. New questions tomorrow.'),
    h('a', { href: '#prep' }, 'Mock interview with feedback →'));
}

function topMatchesCard() {
  const top = jobs().filter((j) => j.status === 'new' && !j.archived).sort((a, b) => (b.score || 0) - (a.score || 0) || Date.parse(b.foundAt || 0) - Date.parse(a.foundAt || 0)).slice(0, 3);
  if (!top.length) return null;
  return h('div', { class: 'card' }, h('div', { class: 'bar' }, h('h3', {}, "Today's top matches"), h('a', { href: '#jobs/new' }, 'See all →')),
    h('ul', { class: 'list' }, top.map((j) => h('li', {}, companyLogo(j.company, 'sm'), h('div', { class: 'grow' }, h('a', { href: `#job/${encodeURIComponent(j.id)}` }, j.title), h('div', { class: 'meta' }, [j.company, j.location].filter(Boolean).join(' · '))),
      h('span', { class: `score ${j.score >= 70 ? 'hi' : j.score >= 45 ? 'mid' : 'lo'}` }, `${j.score}%`),
      h('button', { class: 'sm', onclick: () => { setStatus(j, 'shortlisted'); toast(`Approved: ${j.title}`); render(); } }, 'Approve')))));
}

// Home: this week compared with last week
function weekCard() {
  const r = weekReport(jobs());
  if (!r.some((x) => x.now || x.before)) return null;
  const label = { foundAt: 'Jobs found', appliedAt: 'Applied', interviewAt: 'Interviews' };
  return h('div', { class: 'card' }, h('h3', {}, 'This week vs last week'),
    h('div', { class: 'week-report' }, r.map((x) => {
      const d = x.now - x.before;
      return h('div', { class: 'wr' }, h('div', { class: 'stat-v' }, String(x.now)), h('div', { class: 'stat-l' }, label[x.field]),
        h('div', { class: `wr-d ${d > 0 ? 'up' : d < 0 ? 'down' : ''}` }, d === 0 ? 'same as last week' : `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} vs last week`));
    })));
}

function setupCard() {
  const steps = setupSteps(state, { providersReady: Object.entries(PROVIDERS).some(([id, p]) => state.settings.sources[id] && p.ready(state.keys, state.settings)) });
  const left = steps.filter((x) => !x.done).length;
  if (!left || state.setupHidden) return null;
  const next = steps.find((x) => !x.done);
  const pct = Math.round(((steps.length - left) / steps.length) * 100);
  return h('div', { class: 'card setup-card' }, h('div', { class: 'bar' }, h('h3', {}, `Getting started (${steps.length - left}/${steps.length})`),
    state.profile && h('button', { class: 'ghost sm', onclick: () => { state.setupHidden = true; save(); render(); } }, 'Hide')),
  h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'Setup progress' }, h('div', { class: `gap-fill w${Math.round(pct / 5) * 5}` })),
  h('ol', { class: 'setup stepper' }, steps.map((x, i) => h('li', { class: x.done ? 'done' : x === next ? 'current' : '' },
    h('span', { class: 'step-n', 'aria-hidden': 'true' }, x.done ? '✓' : String(i + 1)), x.done ? h('span', {}, x.text) : h('a', { href: x.href }, x.text)))),
  next && h('a', { class: 'btn', href: next.href }, `Next: ${next.text}`));
}

// Data lives only on this device, so remind the user to keep a backup every two weeks
// Search everything from the header: jobs, courses, interview questions and pages
function setupGlobalSearch() {
  const input = $('#gsearch'); const box = $('#gresults');
  if (!input || !box) return;
  let items = []; let active = -1;
  const close = () => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const openItem = (it) => {
    close(); input.value = ''; input.blur();
    if (it.kind === 'job') return go(`#job/${encodeURIComponent(it.id)}`);
    if (it.kind === 'course') { hub.tab = 'courses'; hub.query = it.title; Object.assign(hub, { skill: 'all', provider: 'all', format: 'all', duration: 'all', savedOnly: false, cost: 'all', level: 'all', lang: 'all', credentialOnly: false }); return location.hash === '#hub' ? render() : go('#hub'); }
    if (it.kind === 'question') { hub.tab = 'interview'; hub.iq = it.title; return location.hash === '#hub' ? render() : go('#hub'); }
    if (it.tab) hub.tab = it.tab;
    return location.hash === it.href ? render() : go(it.href);
  };
  const draw = () => {
    const groups = globalSearch(input.value, { jobs: jobs(), courses: allCourses(), questions: { ...questionGroups(), General: GENERAL, 'HR round': HR_ROUND } });
    items = groups.flatMap((g) => g.items);
    active = -1;
    if (!input.value.trim()) return close();
    box.replaceChildren(...(groups.length ? groups.map((g) => h('div', { class: 'gr-group' }, h('div', { class: 'gr-label' }, g.label),
      g.items.map((it) => h('button', { type: 'button', class: 'gr-item', role: 'option', onclick: () => openItem(it) }, h('span', { class: 'gr-title' }, it.title), it.sub && h('span', { class: 'gr-sub' }, it.sub)))))
      : [h('div', { class: 'gr-empty' }, input.value.trim().length < 2 ? 'Type at least 2 letters' : 'Nothing found')]));
    box.hidden = false; input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('input', draw);
  input.addEventListener('focus', () => { if (input.value.trim()) draw(); });
  input.addEventListener('keydown', (e) => {
    const btns = [...box.querySelectorAll('.gr-item')];
    if (e.key === 'Escape') { close(); input.blur(); }
    else if (e.key === 'ArrowDown' && btns.length) { e.preventDefault(); active = (active + 1) % btns.length; btns[active].focus(); }
    else if (e.key === 'Enter' && items.length) { e.preventDefault(); openItem(items[0]); }
  });
  box.addEventListener('keydown', (e) => {
    const btns = [...box.querySelectorAll('.gr-item')]; const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0) input.focus(); else btns[i - 1].focus(); }
    else if (e.key === 'Escape') { close(); input.focus(); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.gsearch')) close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) { e.preventDefault(); input.focus(); }
  });
}

function funnelCard() {
  const f = funnel(jobs());
  if (!f.steps[2].n) return null;
  const max = Math.max(1, f.steps[0].n);
  return h('div', { class: 'card' }, h('h3', {}, 'Your application funnel'),
    f.steps.map((st) => h('div', { class: 'gap-row' }, h('div', { class: 'gap-name' }, st.label),
      h('div', { class: 'gap-bar' }, h('div', { class: 'gap-fill', 'data-w': Math.round((st.n / max) * 100) })), h('div', { class: 'gap-n' }, String(st.n)))),
    h('p', { class: 'small' }, `Response rate ${f.responseRate}% · interviews from ${f.interviewRate}% of applications`),
    f.sources.length > 1 && h('p', { class: 'muted small' }, `Best sources: ${f.sources.slice(0, 3).map((x) => `${x.source} (${x.interviews}/${x.applied})`).join(', ')}`),
    f.responseRate < 10 && f.steps[2].n >= 15 && h('p', { class: 'small why' }, 'Few replies so far: tailor your CV with the ATS keyword check on each job, and ask for referrals.'));
}

function strengthCard() {
  const ps = profileStrength(state);
  if (ps.percent >= 100) return null;
  return h('div', { class: 'card strength' }, h('div', { class: 'bar' }, h('h3', {}, 'Profile strength'), h('b', {}, `${ps.percent}%`)),
    h('div', { class: 'progress' }, h('div', { class: 'gap-fill', 'data-w': ps.percent })),
    h('ul', { class: 'list small' }, ps.next.slice(0, 2).map((x) => h('li', {}, h('a', { href: x.href }, x.text)))));
}

function backupReminder() {
  if (!jobs().length) return null;
  const days = state.lastBackupAt ? Math.floor((Date.now() - Date.parse(state.lastBackupAt)) / 86400000) : null;
  if (days !== null && days < 14) return null;
  return h('div', { class: 'card banner' }, h('span', {}, days === null ? 'You have not made a backup yet. Your data is only on this device.' : `Your last backup was ${days} days ago.`), ' ',
    h('a', { href: '#data' }, 'Back up now'));
}

function homeLearning() {
  const L = state.learning;
  const today = L.log[dayKey()] || 0;
  const started = allCourses().filter((c) => L.courses[c.id]?.status === 'started');
  const soon = upcomingWeek(upcomingInterviews(L.interviews || [], jobs()));
  return [
    soon.length > 0 && h('div', { class: 'card' }, h('h3', {}, 'Interviews this week'),
      h('ul', { class: 'list' }, soon.map((iv) => h('li', {}, h('b', {}, iv.company || 'Interview'), iv.role ? ` · ${iv.role}` : '', ` · ${fmtDate(iv.at)}`))),
      h('a', { href: '#hub', onclick: () => { hub.tab = 'interview'; } }, 'Prepare in the Skill Hub →')),
    h('div', { class: 'card' }, h('div', { class: 'bar' }, h('h3', {}, 'Learning'), h('a', { href: '#hub' }, 'Skill Hub →')),
      h('div', { class: 'small' }, `Today ${today}/${L.goalMinutes} min · ${streak(L.log, L.goalMinutes)} day streak 🔥`),
      started.length ? h('div', { class: 'small muted' }, `In progress: ${started.slice(0, 3).map((c) => c.title).join(', ')}`) : h('div', { class: 'small muted' }, 'Start a course for the skills your jobs ask for.')),
  ];
}

function viewHome() {
  if (!state.profile) {
    const point = (title, text) => h('div', { class: 'point' }, h('b', {}, title), h('span', {}, text));
    return [announcementBanner(), restoreCard(), h('div', { class: 'welcome hero' },
      h('div', { class: 'welcome-text' }, h('h2', {}, 'Find the right job, faster'),
        h('div', { class: 'welcome-sub' }, 'Upload your CV once. Job Autopilot finds matching jobs in your cities, scores each one and helps you apply.'),
        h('div', { class: 'welcome-actions' }, h('button', { onclick: () => go('#cv') }, 'Upload CV'))),
      h('div', { class: 'points' },
        point('Matched to your CV', 'Every job gets a match score with the skills you have and the ones you lack.'),
        point('You stay in control', 'Approve each job yourself or let it auto-approve after a delay.'),
        point('Private by default', 'Your CV is read on this device and never uploaded.'))), setupCard()];
  }
  const { rows, totals } = weeklyStats(jobs());
  const today = appliedOn(jobs());
  const due = dueReminders(jobs(), { followUpDays: state.settings.followUpDays });
  const goal = state.settings.dailyGoal;
  const stat = (label, value, sub) => h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(value)), h('div', { class: 'stat-l' }, label), sub && h('div', { class: 'stat-s' }, sub));
  return [
    announcementBanner(),
    planBanner(),
    digestCard(),
    h('div', { class: 'welcome' },
      h('div', { class: 'welcome-text' },
        h('h2', {}, `Hello${state.profile.name ? `, ${state.profile.name.split(' ')[0]}` : ''}`),
        h('div', { class: 'welcome-sub' }, [state.profile.titles?.[0], state.settings.locations?.length ? state.settings.locations.join(', ') : null].filter(Boolean).join(' · ') || 'Your job search, on your terms'),
        h('div', { class: 'chips' }, (state.profile.skills || []).slice(0, 6).map((sk) => h('span', { class: 'chip' }, sk)))),
      h('div', { class: 'welcome-actions' },
        h('button', { onclick: runSearch, id: 'btn-search' }, 'Search jobs'),
        h('a', { class: 'btn ghost', href: '#jobs' }, 'View jobs'))),
    h('div', { class: 'stats' },
      stat('Applied today', `${today}/${goal}`, today >= goal ? 'Daily goal reached' : `${goal - today} to go`),
      stat('Awaiting approval', jobs().filter((j) => j.status === 'new' && !j.archived).length),
      stat('Ready to apply', totals.shortlisted),
      stat('Applied', totals.applied),
      stat('Interviews', totals.interviews),
      stat('Response rate', `${totals.responseRate}%`)),
    h('div', { class: 'card' }, h('h3', {}, 'Reminders'),
      due.length ? h('ul', { class: 'list' }, due.map((r) => h('li', {},
        h('span', { class: `tag ${r.kind}` }, r.kind === 'follow_up' ? 'Follow up' : r.kind === 'interview' ? 'Interview' : 'Reminder'),
        h('a', { href: `#job/${encodeURIComponent(r.jobId)}` }, r.text),
        r.kind === 'follow_up' && h('button', { class: 'ghost sm', onclick: () => { state.jobs[r.jobId].followedUpAt = new Date().toISOString(); save(); render(); } }, 'Done'),
        r.kind === 'custom' && h('button', { class: 'ghost sm', onclick: () => { state.jobs[r.jobId].reminderDone = true; save(); render(); } }, 'Done'),
        r.kind === 'custom' && h('button', { class: 'ghost sm', onclick: () => { state.jobs[r.jobId].remindAt = new Date(Date.now() + 864e5).toISOString(); save(); render(); toast('Snoozed until tomorrow'); } }, 'Snooze 1 day'))))
        : h('div', { class: 'muted' }, 'Nothing due. Follow-up reminders appear automatically after an application gets no reply.')),
    topMatchesCard(),
    savedSearchesCard(),
    dailyPracticeCard(),
    weekCard(),
    installCard(),
    setupCard(),
    strengthCard(),
    backupReminder(),
    funnelCard(),
    homeLearning(),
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
  const providers = Object.entries(PROVIDERS).filter(([id, p]) => s.sources[id] && p.ready(state.keys, s));
  if (!providers.length) { if (auto) return; toast('Turn on at least one job source under Settings → Job sources'); return go('#settings'); }
  const kws = keywords();
  if (!kws.length) return toast('Add at least one job title under Settings');
  const calls = providers.reduce((n, [, p]) => n + kws.length * (p.allCities ? 1 : s.locations.length), 0);
  searching = true;
  const btn = $('#btn-search'); if (btn) { btn.disabled = true; btn.textContent = 'Searching…'; }
  let added = 0, found = 0, done = 0;
  const fresh = [];
  const errors = new Set();
  const known = new Map(jobs().map((j) => [j.key, j]));
  // A job already in the tracker (found, applied, dismissed or archived) is never added again
  const knownIds = new Set(jobs().map((j) => j.sourceId).filter(Boolean));
  // Same job on another portal: remembered on the existing job ("Also on …") instead of added twice
  const cross = new Map(jobs().map((j) => [crossKey(j), j]).filter(([k]) => k));
  const bySourceId = new Map(jobs().filter((j) => j.sourceId).map((j) => [j.sourceId, j]));
  const nowIso = new Date().toISOString();
  // Source health: how many jobs each source returned and which ones failed, shown on the Jobs page
  const health = new Map();
  try {
    outer: for (const [pid, p] of providers) {
      const hs = health.get(pid) || { id: pid, name: p.name.replace(/\s*\(.*\)\s*$/, ''), found: 0, added: 0, errors: [] };
      health.set(pid, hs);
      for (const keyword of kws) {
        // Remote boards and company career boards get all cities in one call
        for (const location of p.allCities ? [s.locations.join(', ')] : s.locations) {
          try {
            const list = await p.search({ keyword, location, datePosted: s.datePosted, boards: s.boards }, state.keys);
            found += list.length; hs.found += list.length;
            for (const r of list) {
              const key = jobKey(r);
              // Seen again: remember when, so long-running reposts can be flagged as possible ghost jobs
              const same = r.sourceId && bySourceId.get(r.sourceId);
              if (same) same.lastSeenAt = nowIso;
              if ((r.sourceId && knownIds.has(r.sourceId)) || hiddenReason(r, s)) continue;
              const twin = known.get(key) || cross.get(crossKey(r));
              if (twin) {
                if (r.sourceId) knownIds.add(r.sourceId);
                twin.lastSeenAt = nowIso;
                if (jobSource(r) === jobSource(twin) && r.sourceId && r.sourceId !== twin.sourceId) twin.repostCount = (twin.repostCount || 0) + 1;
                if (jobSource(r) !== jobSource(twin) && r.url && !(twin.alsoOn || []).some((x) => x.source === jobSource(r))) {
                  (twin.alsoOn ||= []).push({ source: jobSource(r), url: r.url, sourceId: r.sourceId || '' });
                  if (!twin.salary && r.salary) twin.salary = r.salary;
                }
                continue;
              }
              if (r.sourceId) knownIds.add(r.sourceId);
              const id = `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
              const job = { id, key, ...r, foundAt: new Date().toISOString(), searchKeyword: keyword };
              Object.assign(job, scoreJob(job, state.profile, kws));
              job.status = 'new'; // every match is shown; the user decides (auto-approve alone uses the apply score)
              state.jobs[id] = job; known.set(key, job); if (crossKey(job)) cross.set(crossKey(job), job); added++; hs.added++;
              if (job.status === 'new') fresh.push(job);
            }
          } catch (e) {
            errors.add(e.message);
            if (!hs.errors.includes(e.message)) hs.errors.push(e.message);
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
    state.lastSearch = { at: state.lastSearchAt, sources: [...health.values()] };
    await saveNow();
    notifyApplyEarly(fresh);
    if (!auto) toast(errors.size && !found ? [...errors][0] : `Found ${found} jobs, ${added} new.${errors.size ? ` Some searches failed: ${[...errors][0]}` : ''}`);
    if (auto && fresh.length) alertNewJobs(fresh);
    render();
  }
}

// ---------- Jobs ----------
const FILTERS = [['new', 'Awaiting approval'], ['shortlisted', 'Ready to apply'], ['applied', 'Applied'], ['interview', 'Interviews'], ['offer', 'Offers'], ['closed', 'Closed'], ['all', 'All'], ['archived', 'Archive']];

const jobsUi = { q: '', sort: 'best', view: 'list', source: 'all', kind: 'all' };
const rankOpts = () => ({ preferKinds: state.settings.preferKinds || [], all: jobs(), overrides: state.settings.companyKinds || {} });
const kindOf = (j) => companyKind(j, state.settings.companyKinds || {});
const aiConf = () => ({ provider: state.settings.aiProvider || 'gemini', key: (state.keys.aiKey || '').trim(), model: state.settings.aiModel });
const myYears = () => state.answers.totalYears ?? state.profile?.totalYears ?? null;
function viewJobs(filter) {
  filter = FILTERS.some(([f]) => f === filter) ? filter : 'new';
  const everything = jobs();
  const all = filter === 'archived' ? everything.filter((j) => j.archived) : everything.filter((j) => !j.archived);
  const match = (j) => filter === 'all' || filter === 'archived' || (filter === 'closed' ? ['rejected', 'dismissed'].includes(j.status) : j.status === filter);
  const inTab = all.filter(match);
  const list = sortJobs(searchJobs(inTab, jobsUi.q), jobsUi.sort, filter);
  const listBox = h('div', {});
  jobsUi.dups = duplicateIds(all.filter((j) => !['dismissed', 'rejected'].includes(j.status)));
  const drawList = () => {
    let shown = searchJobs(inTab, jobsUi.q).filter((j) => (!jobsUi.source || jobsUi.source === 'all' || jobSource(j) === jobsUi.source) && (!jobsUi.kind || jobsUi.kind === 'all' || kindOf(j) === jobsUi.kind) && (!jobsUi.mode || jobsUi.mode === 'all' || (workMode(j) || 'Not stated') === jobsUi.mode) && (!jobsUi.starred || j.starred) && (!jobsUi.withSalary || salaryRange(j.salary)));
    if (jobsUi.sort === 'salary') shown = [...shown].sort((a, b) => (salaryRange(b.salary)?.max || 0) - (salaryRange(a.salary)?.max || 0));
    else if (jobsUi.sort === 'best' && filter !== 'applied') { const o = rankOpts(); shown = shown.map((j) => [j, bestRank(j, o)]).sort((a, b) => b[1] - a[1] || (b[0].score || 0) - (a[0].score || 0)).map(([j]) => j); }
    else shown = sortJobs(shown, jobsUi.sort, filter);
    drawSourceChips();
    listBox.replaceChildren(...(shown.length ? shown.map(jobCard) : [h('div', { class: 'empty' }, jobsUi.q ? 'No jobs match your search.' : all.length ? 'Nothing here.' : 'No jobs yet. Press "Search jobs" or add one manually below.')]));
  };
  // Every source on one page: one chip per source with its count; tap to show only that source
  const srcChips = h('div', { class: 'chips scroll source-chips', role: 'group', 'aria-label': 'Job source' });
  function drawSourceChips() {
    const counts = {};
    for (const j of inTab) { const k = jobSource(j); counts[k] = (counts[k] || 0) + 1; }
    const names = ['all', ...[...JOB_SOURCES, 'Manual', 'Other'].filter((x) => counts[x] || jobsUi.source === x)];
    srcChips.replaceChildren(...(names.length > 2 || jobsUi.source !== 'all' ? names.map((v) => h('button', { class: `pill ${jobsUi.source === v ? 'on' : ''}`, 'aria-pressed': String(jobsUi.source === v), onclick: () => { jobsUi.source = v; drawList(); } },
      `${v === 'all' ? 'All sources' : v} `, h('span', { class: 'count' }, String(v === 'all' ? inTab.length : counts[v] || 0)))) : []));
  }
  drawList();
  const search = h('input', { type: 'search', placeholder: 'Search title, company, city or skill', value: jobsUi.q, 'aria-label': 'Search jobs' });
  search.addEventListener('input', () => { jobsUi.q = search.value.slice(0, 80); drawList(); });
  const count = (f) => (f === 'archived' ? everything.filter((j) => j.archived).length : 0) + everything.filter((j) => !j.archived && f !== 'archived').filter((j) => (f === 'all' ? true : f === 'closed' ? ['rejected', 'dismissed'].includes(j.status) : j.status === f)).length;
  const s = state.settings;
  const head = h('div', { class: 'bar' }, h('h2', {}, 'Jobs'), h('div', { class: 'row' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'View' }, ['list', 'board'].map((v) => h('button', { class: jobsUi.view === v ? 'on' : '', 'aria-pressed': String(jobsUi.view === v), onclick: () => { jobsUi.view = v; render(); } }, v === 'list' ? 'List' : 'Board'))),
      h('button', { onclick: runSearch, id: 'btn-search' }, 'Search jobs')));
  if (jobsUi.view === 'board' && filter !== 'archived') return [head, h('p', { class: 'muted small' }, 'Drag a card to another column, or use its menu, to update where each application stands. New jobs wait in the List view for approval.'), boardView(all), manualAddCard()];
  return [
    head,
    filter === 'new' && inTab.length > 0 && h('div', { class: 'swipe-hint muted small' }, 'Tip: swipe a card right to approve or left to dismiss.'),
    h('div', { class: 'chips scroll' }, FILTERS.map(([f, t]) => h('a', { href: `#jobs/${f}`, class: `pill ${f === filter ? 'on' : ''}` }, `${t} `, h('span', { class: 'count' }, String(count(f)))))),
    filter === 'new' && h('div', { class: 'muted small' }, s.approveMode === 'auto'
      ? `Auto-approve is on: jobs move to "Ready to apply" after ${delayText(s.autoApproveDelaySec)} unless you dismiss them.`
      : 'Approve the jobs you want; they move to "Ready to apply".'),
    filter === 'new' && bestPicksCard(inTab),
    filter === 'new' && list.length > 1 && !jobsUi.q && h('button', { class: 'ghost', onclick: () => { for (const j of list) { j.status = 'shortlisted'; j.shortlistedAt = new Date().toISOString(); j.approvedBy = 'user'; } save(); render(); } }, 'Approve all'),
    filter === 'new' && inTab.filter((j) => j.score < 40).length > 1 && h('button', { class: 'ghost', onclick: () => {
      const low = inTab.filter((j) => j.score < 40);
      if (!confirmAction(`Dismiss ${low.length} job(s) with a match below 40%?`)) return;
      const prev = low.map((j) => [j, j.status]); for (const j of low) j.status = 'dismissed';
      save(); render(); toast(`${low.length} low-match job(s) dismissed`, { label: 'Undo', fn: () => { for (const [j, st] of prev) j.status = st; save(); render(); } });
    } }, 'Dismiss matches below 40%'),
    filter === 'shortlisted' && h('div', { class: 'muted small' }, `Applied today: ${appliedOn(all)}/${s.dailyGoal}. Open each listing, apply on the site, then press "Mark applied".`),
    filter === 'applied' && inTab.some((j) => noReply(j, 30)) && h('button', { class: 'ghost', onclick: () => {
      const old = inTab.filter((j) => noReply(j, 30));
      if (!confirmAction(`Move ${old.length} application(s) with no reply for 30+ days to Closed?`)) return;
      for (const j of old) { j.status = 'rejected'; j.closedReason = 'No reply'; }
      save(); render(); toast(`${old.length} moved to Closed`);
    } }, 'Close applications with no reply for 30+ days'),
    filter === 'offer' && offersCard(inTab),
    filter === 'new' && inTab.some((j) => staleDays(j, 30)) && h('button', { class: 'ghost', onclick: () => {
      const old = inTab.filter((j) => staleDays(j, 30));
      if (!confirmAction(`Dismiss ${old.length} job(s) found more than 30 days ago? They are probably closed.`)) return;
      for (const j of old) j.status = 'dismissed';
      save(); render(); toast(`${old.length} old job(s) dismissed`);
    } }, 'Dismiss jobs older than 30 days'),
    inTab.length > 0 && h('div', { class: 'row wrap job-tools' }, search,
      h('select', { 'aria-label': 'Sort jobs', onchange: (e) => { jobsUi.sort = e.target.value; drawList(); } }, Object.entries(JOB_SORTS).map(([v, t]) => h('option', { value: v, selected: jobsUi.sort === v }, t))),
      h('select', { 'aria-label': 'Work mode', onchange: (e) => { jobsUi.mode = e.target.value; drawList(); } }, [['all', 'Office / hybrid / remote'], ['On-site', 'Office'], ['Hybrid', 'Hybrid'], ['Remote', 'Remote'], ['Not stated', 'Not stated']].map(([v, t]) => h('option', { value: v, selected: (jobsUi.mode || 'all') === v }, t))),
      h('select', { 'aria-label': 'Company type', onchange: (e) => { jobsUi.kind = e.target.value; drawList(); } }, [['all', 'All company types'], ...Object.entries(COMPANY_KINDS)].map(([v, t]) => h('option', { value: v, selected: (jobsUi.kind || 'all') === v }, t))),
      h('label', { class: 'f check' }, h('input', { type: 'checkbox', checked: !!jobsUi.starred, onchange: (e) => { jobsUi.starred = e.target.checked; drawList(); } }), ' ★ Starred only'),
      h('label', { class: 'f check' }, h('input', { type: 'checkbox', checked: !!jobsUi.withSalary, onchange: (e) => { jobsUi.withSalary = e.target.checked; drawList(); } }), ' Shows salary')),
    filter !== 'archived' && savedSearchBar(search, drawList),
    filter === 'archived' && h('div', { class: 'muted small' }, state.settings.autoArchiveDays
      ? `Closed, dismissed and low-match jobs move here by themselves after ${state.settings.autoArchiveDays} days, untouched new jobs after ${state.settings.autoArchiveDays + 15}. Press "Restore" to bring one back. Change this in Settings.`
      : 'Auto-archive is off (Settings). Archived jobs stay here until you restore them.'),
    sourceHealthCard(),
    inTab.length > 0 && srcChips,
    inTab.length > 0 && h('div', { class: 'help kbd-help' }, 'Keyboard: J/K move · A approve · D dismiss · S star · Enter open'),
    listBox,
    portalSearchCard(),
    saveAnywhereCard(),
    manualAddCard(),
    all.length > 0 && h('button', { class: 'ghost', onclick: () => download(`job-tracker-${dayKey()}.csv`, jobsCsv(sortJobs(all, 'newest'), STATUS), 'text/csv') }, 'Download tracker (CSV)'),
  ];
}

// Today's best picks: jobs at or above the apply score, ranked by match, preferred company type, pay and
// freshness, as many as the daily goal. One tap approves them all.
function bestPicksCard(inTab) {
  const s = state.settings;
  const left = Math.max(0, (s.dailyGoal || 10) - appliedOn(jobs()));
  const picks = bestPicks(inTab, { minScore: s.applyMinScore ?? 70, limit: left, ...rankOpts() });
  if (!inTab.length) return null;
  return h('div', { class: 'card best-picks' },
    h('div', { class: 'bar' }, h('h3', {}, `Today's best picks (${picks.length})`),
      picks.length > 0 && h('button', { onclick: () => { for (const { job } of picks) setStatus(job, 'shortlisted'); toast(`${picks.length} job(s) moved to Ready to apply`); render(); } }, `Approve these ${picks.length}`)),
    h('p', { class: 'muted small' }, picks.length
      ? `Jobs with a ${s.applyMinScore ?? 70}%+ match, best first (your preferred company types and higher pay rank higher). ${left} more application(s) fit today's goal of ${s.dailyGoal || 10}.`
      : left ? `No new job has a ${s.applyMinScore ?? 70}%+ match yet. Lower the apply score in Settings or search again later.` : `Today's goal of ${s.dailyGoal || 10} applications is reached.`),
    picks.length > 0 && h('ol', { class: 'picks' }, picks.map(({ job, rank }) => h('li', {}, h('a', { href: `#job/${encodeURIComponent(job.id)}` }, job.title), ` · ${job.company || 'Company not shown'} · CV match ${job.score}% · Expectations match ${rank}%${kindOf(job) !== 'unknown' ? ` · ${COMPANY_KINDS[kindOf(job)]}` : ''}`))));
}

// About the company: a short public profile (Wikipedia/Wikidata through /api/company, cached on this
// device for 30 days), the company type with a one-tap correction, and typical pay at the user's experience.
const companyLoading = new Set();
// Company profile from /api/company, kept on this device for 30 days. onDone runs when a fresh answer arrives.
function companyProfile(name, onDone) {
  const ck = companyKey(name);
  if (!ck) return null;
  const cache = (state.companyProfiles ||= {});
  const entry = cache[ck];
  const fresh = entry && Date.now() - Date.parse(entry.at) < 30 * 864e5;
  if (!fresh && !companyLoading.has(ck) && navigator.onLine !== false) {
    companyLoading.add(ck);
    fetch(`/api/company?name=${encodeURIComponent(name)}`, { credentials: 'omit', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null)).then((b) => { if (b) { cache[ck] = { at: new Date().toISOString(), profile: b.profile || null }; save(); onDone?.(); } })
      .catch(() => {}).finally(() => companyLoading.delete(ck));
  }
  return entry || null;
}

// Company logo that shows the company profile in a small popup on hover, focus or tap
function companyLogoPop(j, size = '') {
  const pop = h('div', { class: 'company-pop', role: 'tooltip', id: `cp-${Math.random().toString(36).slice(2, 9)}` });
  const fill = () => {
    const entry = companyProfile(j.company, fill);
    const p = entry?.profile;
    const kind = kindOf(j);
    pop.replaceChildren(h('b', {}, j.company || 'Company not shown'),
      kind !== 'unknown' && h('span', { class: `chip kind-${kind}` }, COMPANY_KINDS[kind]),
      h('p', {}, p ? companyParagraph(p) : entry ? 'No public profile found for this company (common for smaller firms).' : navigator.onLine === false ? 'Company profile needs internet.' : 'Loading company profile…'),
      p && h('p', { class: 'muted small' }, 'Source: Wikipedia'));
  };
  const wrap = h('span', { class: 'logo-pop', tabindex: '0', role: 'button', 'aria-label': `About ${j.company || 'the company'}`, 'aria-describedby': pop.id,
    onmouseenter: fill, onfocus: fill, onclick: (e) => { e.preventDefault(); e.stopPropagation(); fill(); wrap.classList.toggle('open'); } },
  companyLogo(j.company, size), pop);
  return wrap;
}

function companyAboutCard(j) {
  const ck = companyKey(j.company);
  if (!ck) return null;
  const entry = companyProfile(j.company, () => { if (route().name === 'job') render(); });
  const p = entry?.profile;
  const kind = kindOf(j);
  const pay = typicalPay(j, jobs(), myYears());
  const lakhs = (st) => (st ? `₹${(st.min / 1e5).toFixed(st.min % 1e5 ? 1 : 0)}–${(st.max / 1e5).toFixed(st.max % 1e5 ? 1 : 0)} lakh a year (from ${st.n} listing${st.n > 1 ? 's' : ''})` : null);
  const kindSel = h('select', { 'aria-label': 'Company type', onchange: (e) => { const o = (state.settings.companyKinds ||= {}); if (e.target.value === 'auto') delete o[ck]; else o[ck] = e.target.value; save(); render(); } },
    h('option', { value: 'auto' }, `Detected: ${COMPANY_KINDS[companyKind(j, {})]}`), ...Object.entries(COMPANY_KINDS).filter(([v]) => v !== 'unknown').map(([v, t]) => h('option', { value: v, selected: state.settings.companyKinds?.[ck] === v }, t)));
  return h('div', { class: 'card about-company' }, h('h3', {}, `Company profile: ${j.company}`),
    p ? h('p', {}, companyParagraph(p, COMPANY_KINDS[kind]))
      : h('p', { class: 'muted' }, entry ? 'No public profile was found for this company (common for smaller firms). Use the links below for reviews and size.' : 'Loading the company profile…'),
    p && h('p', { class: 'muted small' }, p.website && link(p.website, 'Company website'), p.website && ' · ', link(p.source, 'Source: Wikipedia'), ' (public data, may be out of date)'),
    h('label', { class: 'f' }, h('span', {}, 'Company type'), kindSel),
    h('h4', {}, `Typical pay${pay.years != null ? ` at ${pay.years} years of experience` : ''}`),
    h('p', {}, pay.company ? `${j.company}: ${lakhs(pay.company)}${pay.companyAtLevel ? '' : ' (any experience level; none listed for yours yet)'}.` : `${j.company} has not shown pay in the listings found so far.`,
      pay.market ? ` Similar jobs elsewhere at your level: ${lakhs(pay.market)}.` : ''),
    h('p', { class: 'muted small' }, 'Pay comes only from listings in your tracker that show a salary, so it grows as you search. For reported salaries see: ',
      link(`https://www.ambitionbox.com/search?CompanyName=${encodeURIComponent(j.company)}`, 'AmbitionBox'), ' · ', link(`https://www.glassdoor.co.in/Search/results.htm?keyword=${encodeURIComponent(j.company)}`, 'Glassdoor')),
    salaryAskBox(j, pay));
}

// "What CTC should I ask for?": a range from your current pay and real listings at your level, with lines to say
function salaryAskBox(j, pay) {
  const ask = salaryAsk({ years: pay.years, currentCtc: Number(state.answers.currentCtc) || 0, expectedCtc: Number(state.answers.expectedCtc) || 0, market: pay.market, companyPay: pay.companyAtLevel ? pay.company : null });
  return h('div', { class: 'salary-ask' }, h('h4', {}, 'What CTC to ask for'),
    ask ? [h('p', {}, h('b', {}, ask.text), ask.basis && h('span', { class: 'muted' }, ` ${ask.basis}`)),
      h('ul', { class: 'list small' }, ask.script.map((x) => h('li', {}, x))),
      h('button', { class: 'ghost sm', onclick: () => copyText(ask.script.join('\n'), 'Lines copied') }, 'Copy what to say')]
      : h('p', { class: 'small muted' }, 'Add your current CTC under Settings → My answers (or search more jobs that show pay) to get a suggested range and what to say.'));
}

// Open ready-made searches on Naukri, LinkedIn and Indeed in a new tab (titles x cities from Settings)
function portalSearchCard() {
  const kws = keywords().slice(0, 4);
  const cities = (state.settings.locations || []).slice(0, 6);
  if (!kws.length) return null;
  const years = Number.isInteger(state.answers.totalYears) ? state.answers.totalYears : state.profile?.totalYears;
  const kw = h('select', { 'aria-label': 'Job title' }, kws.map((k) => h('option', { value: k }, k)));
  const city = h('select', { 'aria-label': 'City' }, (cities.length ? cities : ['India']).map((c) => h('option', { value: c }, c)));
  const out = h('div', { class: 'row wrap portal-links' });
  const draw = () => out.replaceChildren(...portalSearchLinks(kw.value, city.value === 'India' ? '' : city.value, { years }).map((l) => link(l.url, `Open on ${l.portal} ↗`, `btn portal-${l.portal.toLowerCase()}`)));
  const careers = h('div', { class: 'row wrap portal-links' });
  const drawCareers = () => careers.replaceChildren(...careerSiteLinks(kw.value).map((c) => link(c.url, `${c.name} ↗`, 'btn ghost sm')));
  kw.addEventListener('change', () => { draw(); drawCareers(); }); city.addEventListener('change', draw); draw(); drawCareers();
  return h('div', { class: 'card portal-card' }, h('h3', {}, 'Search on Naukri, LinkedIn and Indeed'),
    h('p', { class: 'muted small' }, 'Opens the site in a new tab with your job title and city filled in. Found something good? Add it below with "Add a job manually" to track it here.'),
    h('div', { class: 'row wrap' }, kw, city), out,
    h('details', {}, h('summary', {}, 'Big IT companies\' own career sites (TCS, Infosys, Wipro, Accenture…)'),
      h('p', { class: 'muted small' }, 'These companies run their own job pages with no open data feed, so they open in a new tab. Their jobs also come in through Naukri and LinkedIn.'),
      careers));
}

// Saved searches: one tap to save what is typed in the job search box. New matching jobs are counted
// automatically after every search (including the automatic ones) and shown as a badge.
function savedSearchBar(search, drawList) {
  const list = state.savedSearches || [];
  const pool = jobs();
  const open = (x) => { jobsUi.q = x.q; search.value = x.q; x.seenAt = new Date().toISOString(); save(); render(); };
  const canSave = jobsUi.q.trim() && !list.some((x) => x.q.toLowerCase() === jobsUi.q.trim().toLowerCase());
  if (!list.length && !jobsUi.q.trim()) return null;
  return h('div', { class: 'row wrap saved-searches' },
    h('span', { class: 'muted small' }, 'Saved searches:'),
    list.map((x) => { const n = savedHits(x, pool, searchJobs); return h('span', { class: 'chip saved' },
      h('button', { class: 'linkish', title: `Show jobs for "${x.q}"`, onclick: () => open(x) }, x.q, n > 0 && h('span', { class: 'count new' }, ` ${n} new`)),
      h('button', { class: 'linkish x', 'aria-label': `Delete saved search ${x.q}`, onclick: () => { state.savedSearches = list.filter((y) => y !== x); save(); render(); } }, '×')); }),
    canSave && h('button', { class: 'ghost sm', onclick: () => { const x = savedSearch(jobsUi.q); if (!x) return; state.savedSearches = [...list, x].slice(-12); save(); render(); toast(`Saved. New jobs for "${x.q}" will be counted automatically.`); } }, `☆ Save "${jobsUi.q.trim().slice(0, 30)}"`));
}

function offersCard(list) {
  const cmp = compareOffers(list, Number(state.answers.currentCtc) || 0);
  if (!cmp.length) return h('p', { class: 'muted small' }, 'Open an offer and fill in its pay details to compare offers here.');
  return h('div', { class: 'card' }, h('h3', {}, 'Compare offers'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'compare' },
      h('tr', {}, h('th', {}, ''), cmp.map((o) => h('th', {}, h('a', { href: `#job/${encodeURIComponent(o.job.id)}` }, o.job.company || o.job.title), o.best ? ' ★' : ''))),
      [['Yearly CTC', (o) => `${inr(o.total)} (${lakh(o.total)})`], ['Monthly in-hand (approx.)', (o) => { const x = inHand(o.job.offer.fixed); return x ? inr(x.monthly) : '-'; }], ['First year with bonus', (o) => inr(o.firstYear)],
        ['Hike on current CTC', (o) => (o.hike === null ? 'Add current CTC on the CV page' : `${o.hike}%`)],
        ['Office days a week', (o) => o.job.offer.officeDays ?? '-'], ['Joining date', (o) => (o.job.offer.joinBy ? fmtDay(o.job.offer.joinBy) : '-')],
        ['Reply by', (o) => (o.job.offer.deadline ? fmtDay(o.job.offer.deadline) : '-')], ['Location', (o) => o.job.location || '-']]
        .map(([label, f]) => h('tr', {}, h('th', {}, label), cmp.map((o) => h('td', {}, String(f(o)))))))),
    h('p', { class: 'muted small' }, 'In-hand is an estimate on fixed pay only (new tax regime, PF 12% of a 50% basic, no professional tax). Money is not everything: also weigh the role, team, learning, commute and growth.'));
}

const delayText = (sec) => (sec % 3600 === 0 ? `${sec / 3600} h` : sec % 60 === 0 ? `${sec / 60} min` : `${sec} sec`);

function setStatus(j, status, extra = {}) {
  j.status = status;
  const now = new Date().toISOString();
  j.statusAt = now;
  if (status === 'shortlisted') { j.shortlistedAt = now; j.approvedBy = 'user'; }
  if (status === 'applied' && !j.appliedAt) j.appliedAt = now;
  if (status === 'applied' && !j.cvUsed) { const cv = cvForApply(j, state.lastCvDownload); if (cv) j.cvUsed = cv; }
  if (status === 'interview' && !j.interviewAt) j.interviewAt = now;
  Object.assign(j, extra);
  save();
}

// Initials tile in place of a company logo (no images are fetched, so nothing leaks to logo services).
function companyLogo(name = '', size = '') {
  const words = String(name).replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toUpperCase();
  let hash = 0; for (const ch of String(name)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return h('div', { class: `logo c${hash % 6} ${size}`.trim(), 'aria-hidden': 'true' }, initials);
}

function jobCard(j) {
  const cls = j.score >= 70 ? 'hi' : j.score >= 45 ? 'mid' : 'lo';
  const act = (label, fn, c = '') => h('button', { class: c, onclick: (e) => { e.stopPropagation(); fn(); render(); } }, label);
  const undoable = (status, label) => () => { const prev = { status: j.status, shortlistedAt: j.shortlistedAt, approvedBy: j.approvedBy }; setStatus(j, status); toast(`${label}: ${j.title}`, { label: 'Undo', fn: () => { Object.assign(j, prev); save(); render(); } }); };
  const actions = {
    new: [act('Approve', undoable('shortlisted', 'Approved')), act('Dismiss', undoable('dismissed', 'Dismissed'), 'danger')],
    low_match: [act('Approve anyway', () => setStatus(j, 'shortlisted'), 'ghost')],
    shortlisted: [link(j.url, 'Open listing', 'btn ghost'), act('Mark applied', () => setStatus(j, 'applied'))],
    applied: [act('Got interview', () => go(`#job/${encodeURIComponent(j.id)}`), 'ghost')],
  }[j.status] || [];
  const btns = j.archived ? [act('Restore', () => { j.archived = false; j.archivedAt = null; j.statusAt = new Date().toISOString(); save(); toast(`Restored: ${j.title}`); }, 'ghost')] : actions;
  const mode = workMode(j);
  const fit = experienceFit(experienceAsked(j.experience || '') || experienceAsked(j.description), state.answers.totalYears ?? state.profile?.totalYears ?? null);
  const nfit = noticeFit(j, state.answers.noticePeriodDays);
  const age = postedAgo(j);
  const dream = isDream(j.company);
  const card = h('div', { class: `card job${dream ? ' dream' : ''}${j.starred ? ' starred' : ''}`, tabindex: '0', 'data-id': j.id },
    h('button', { class: `star${j.starred ? ' on' : ''}`, title: j.starred ? 'Remove star' : 'Star this job', 'aria-label': j.starred ? 'Remove star' : 'Star this job', 'aria-pressed': String(!!j.starred), onclick: (e) => { e.stopPropagation(); j.starred = !j.starred; save(); render(); } }, j.starred ? '★' : '☆'),
    j.company ? companyLogoPop(j) : companyLogo(j.company),
    h('div', { class: 'job-main' },
      h('h3', {}, h('a', { href: `#job/${encodeURIComponent(j.id)}` }, j.title)),
      h('div', { class: 'company' }, j.company),
      h('div', { class: 'meta' }, [j.location, j.salary, j.postedAt && `Posted ${j.postedAt}`, j.publisher && `via ${j.publisher}`].filter(Boolean).join(' · ')),
      h('div', { class: 'row wrap match-row' }, h('span', { class: `score ${cls}`, title: 'How well your CV matches this job' }, `CV match ${j.score}%`),
        !['applied', 'interview', 'offer', 'rejected'].includes(j.status) && h('span', { class: 'score exp', title: 'CV match plus your preferred company type, pay and how fresh the job is' }, `Expectations match ${bestRank(j, rankOpts())}%`),
        j.status === 'new' && h('span', { class: 'tag new' }, 'New'),
        age === 0 && h('span', { class: 'chip fresh' }, 'Today'),
        dream && h('span', { class: 'chip dream' }, '♥ Dream company'),
        kindOf(j) !== 'unknown' && h('span', { class: `chip kind-${kindOf(j)}` }, COMPANY_KINDS[kindOf(j)]),
        j.alsoOn?.length > 0 && h('span', { class: 'chip also-on', title: 'The same job is posted on these portals too' }, `Also on: ${j.alsoOn.map((x) => x.source).join(', ')}`),
        applyEarly(j, state.settings.applyMinScore ?? 70) && h('span', { class: 'chip early', title: 'Posted in the last 24 hours and a strong match: early applicants get more calls' }, '⚡ Apply early'),
        ghostInfo(j).ghost && h('span', { class: 'chip warn', title: ghostInfo(j).why }, 'Possibly a ghost job'),
        mode && h('span', { class: 'chip' }, mode),
        fit && fit.level !== 'fit' && h('span', { class: 'chip warn', title: fit.text }, fit.level === 'under' ? 'Needs more experience' : 'You may be senior'),
        nfit ? h('span', { class: `chip ${nfit.level === 'fit' ? 'ok' : 'warn'}`, title: nfit.text }, nfit.level === 'fit' ? 'Notice fits' : 'Notice mismatch')
          : wantsImmediate(j) && h('span', { class: 'chip', title: 'The listing asks for an immediate or quick joiner' }, 'Immediate joiner'),
        jobsUi.dups?.has(j.id) && h('span', { class: 'chip warn', title: 'Same title and company as another job in your list' }, 'Duplicate')),
      h('div', { class: 'chips' }, (j.matched || []).map((m) => h('span', { class: 'chip' }, m)), (j.missing || []).map((m) => h('span', { class: 'chip miss', title: 'Not in your CV' }, m))),
      j.appliedAt && h('div', { class: 'meta' }, `Applied ${fmtDate(j.appliedAt)}${j.approvedBy === 'auto' ? ' · auto-approved' : ''}`),
      noReply(j) > 0 && h('span', { class: 'chip warn' }, `No reply in ${noReply(j)} days`),
      j.referral?.name && h('span', { class: 'chip ok' }, `Referral: ${REFERRAL[j.referral.status] || 'To ask'}`),
      staleDays(j) > 0 && h('span', { class: 'chip warn', title: 'Old listings are often closed. Check before applying.' }, `Found ${staleDays(j)} days ago`),
      !['new', 'shortlisted'].includes(j.status) && h('div', { class: 'meta' }, STATUS[j.status] || j.status)),
    h('div', { class: 'btns' }, btns));
  card.addEventListener('keydown', (e) => {
    if (e.target !== card || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const move = (d) => { const all = [...document.querySelectorAll('.card.job[tabindex]')]; const i = all.indexOf(card); all[i + d]?.focus(); };
    if (k === 'j' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (k === 'k' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (k === 'enter' || k === 'o') go(`#job/${encodeURIComponent(j.id)}`);
    else if (k === 's') { j.starred = !j.starred; save(); render(); }
    else if (k === 'a' && j.status === 'new') { undoable('shortlisted', 'Approved')(); render(); }
    else if (k === 'd' && j.status === 'new') { undoable('dismissed', 'Dismissed')(); render(); }
  });
  if (j.status === 'new') enableSwipe(card, () => { setStatus(j, 'shortlisted'); toast(`Approved: ${j.title}`); render(); }, () => { setStatus(j, 'dismissed'); toast(`Dismissed: ${j.title}`); render(); });
  return card;
}

// Phones: swipe a job card right to approve, left to dismiss (buttons still work everywhere)
function enableSwipe(el, onRight, onLeft) {
  let x0 = null; let y0 = 0; let dx = 0; let locked = false;
  el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' || e.target.closest('button, a, select, input')) return; x0 = e.clientX; y0 = e.clientY; dx = 0; locked = false; });
  el.addEventListener('pointermove', (e) => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    if (!locked && Math.abs(e.clientY - y0) > 24 && Math.abs(dx) < 24) { x0 = null; return; } // vertical scroll wins
    if (Math.abs(dx) > 12) locked = true;
    if (!locked) return;
    el.classList.add('swiping');
    el.style.setProperty('--dx', `${dx}px`);
    el.classList.toggle('swipe-right', dx > 40); el.classList.toggle('swipe-left', dx < -40);
  });
  const end = () => {
    if (x0 === null) return;
    x0 = null; el.classList.remove('swiping', 'swipe-right', 'swipe-left'); el.style.removeProperty('--dx');
    if (dx > 100) onRight(); else if (dx < -100) onLeft();
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

// Board view: one column per stage; move a job by dragging (laptop) or with its menu (phone)
const BOARD = [['shortlisted', 'Ready to apply'], ['applied', 'Applied'], ['interview', 'Interview'], ['offer', 'Offer'], ['rejected', 'Not selected']];
function boardView(all) {
  const move = (j, to) => { if (j.status === to) return; setStatus(j, to); toast(`${j.title} → ${STATUS[to]}`); render(); };
  return h('div', { class: 'board' }, BOARD.map(([st, title]) => {
    const items = sortJobs(all.filter((j) => j.status === st), 'newest');
    const col = h('section', { class: `board-col st-${st}`, 'aria-label': title },
      h('header', {}, h('b', {}, title), h('span', { class: 'count' }, String(items.length))),
      items.length ? items.map((j) => {
        const sel = h('select', { class: 'sm', 'aria-label': `Move ${j.title}`, onchange: (e) => move(j, e.target.value) }, BOARD.map(([v, t]) => h('option', { value: v, selected: v === st }, t)));
        return h('article', { class: 'board-card', draggable: 'true', ondragstart: (e) => { e.dataTransfer.setData('text/plain', j.id); e.dataTransfer.effectAllowed = 'move'; } },
          h('div', { class: 'row' }, companyLogo(j.company, 'sm'), h('div', {}, h('a', { href: `#job/${encodeURIComponent(j.id)}` }, j.title), h('div', { class: 'meta' }, j.company))),
          h('div', { class: 'row board-foot' }, h('span', { class: `score ${j.score >= 70 ? 'hi' : j.score >= 45 ? 'mid' : 'lo'}` }, `${j.score}%`), sel));
      }) : h('div', { class: 'board-empty' }, 'Drop a job here'));
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drop'); });
    col.addEventListener('dragleave', () => col.classList.remove('drop'));
    col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('drop'); const j = state.jobs[e.dataTransfer.getData('text/plain')]; if (j) move(j, st); });
    return col;
  }));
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
const isDream = (company) => !!company && (state.settings.dreamCompanies || []).some((d) => d && String(company).toLowerCase().includes(d.toLowerCase()));
const waLink = (text) => `https://wa.me/?text=${encodeURIComponent(String(text).slice(0, 1500))}`;
const REFERRAL = { ask: 'To ask', asked: 'Asked', referred: 'Referred', declined: 'Declined', none: 'No reply' };

// Referral for one job: who can refer you and where it stands
function referralCard(j) {
  const r = j.referral || {};
  const upd = (k, v) => { j.referral = { ...(j.referral || {}), [k]: v, updatedAt: new Date().toISOString() }; if (k === 'status' && v === 'asked' && !j.referral.askedAt) j.referral.askedAt = j.referral.updatedAt; save(); };
  return h('details', { class: 'card', open: !!r.name },
    h('summary', {}, r.name ? `Referral: ${r.name} (${REFERRAL[r.status] || 'To ask'})` : 'Referral'),
    h('p', { class: 'muted small' }, 'A referral from someone inside the company is often the fastest way to an interview. Note who can refer you and track it here.'),
    h('div', { class: 'grid2' },
      h('label', { class: 'f' }, h('span', {}, 'Person'), h('input', { value: r.name || '', maxlength: '80', placeholder: 'Name', oninput: (e) => upd('name', e.target.value.slice(0, 80)) })),
      h('label', { class: 'f' }, h('span', {}, 'How you know them'), h('input', { value: r.via || '', maxlength: '80', placeholder: 'LinkedIn, ex-colleague, college…', oninput: (e) => upd('via', e.target.value.slice(0, 80)) })),
      h('label', { class: 'f' }, h('span', {}, 'Status'), h('select', { onchange: (e) => { upd('status', e.target.value); render(); } }, Object.entries(REFERRAL).map(([k, v]) => h('option', { value: k, selected: (r.status || 'ask') === k }, v))))),
    r.askedAt && h('div', { class: 'meta' }, `Asked ${fmtDay(r.askedAt)}`),
    j.company && h('div', { class: 'row wrap' }, link(`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(j.company)}`, `Find people at ${j.company}`, 'btn ghost sm'),
      ...recruiterLinks(j).map((r) => link(r.url, r.label, 'btn ghost sm')),
      ...referralLinks(j, { colleges: institutions(String(state.cvText || '').split(/\r?\n/)), pastCompanies: state.profile?.companies || [] }).map((r) => link(r.url, r.label, 'btn ghost sm'))));
}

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
  const desc = h('div', { class: 'desc' }, highlightParts(j.description || 'No description available.', state.profile?.skills || []).map((x) => (x.hit ? h('mark', {}, x.text) : x.text)));
  const fitJ = experienceFit(experienceAsked(j.experience || '') || experienceAsked(j.description), state.answers.totalYears ?? state.profile?.totalYears ?? null);
  const glance = jobAtGlance(j, { years: myYears(), noticeDays: state.answers.noticePeriodDays, mySkills: state.profile?.skills || [] });
  const sal = salaryRange(j.salary);
  const sim = similarJobs(j, jobs());
  const before = companyHistory(jobs(), j);
  const addToCalendar = (kind) => {
    const at = kind === 'interview' ? j.interviewAt : j.remindAt;
    if (!at) return toast(kind === 'interview' ? 'Set the interview date first' : 'Set the reminder date first');
    const ics = icsEvent({
      uid: `${j.id}-${kind}`, start: at, minutes: kind === 'interview' ? 60 : 15, url: j.url, location: kind === 'interview' ? j.location : '',
      title: kind === 'interview' ? `Interview: ${j.title} at ${j.company}` : `Job Autopilot: ${j.reminderNote || `follow up with ${j.company}`}`,
      description: [`${j.title} — ${j.company}`, j.notes].filter(Boolean).join('\n'),
    });
    download(`${kind}-${String(j.company || 'job').replace(/[^\w-]+/g, '-').slice(0, 30)}.ics`, ics, 'text/calendar');
    toast('Calendar file downloaded. Open it to add the event to your calendar.');
  };
  const learn = coursesForSkills(j.missing || [], allCourses(), rankCourses(allCourses(), { profileSkills: state.profile?.skills || [] }));
  return [
    h('a', { href: '#jobs', class: 'back' }, '← Jobs'),
    h('div', { class: 'card' },
      h('div', { class: 'job-head' }, j.company ? companyLogoPop(j, 'lg') : companyLogo(j.company, 'lg'),
        h('div', {}, h('h2', {}, j.title), h('div', { class: 'company' }, j.company), h('div', { class: 'meta' }, [j.location, j.salary, j.publisher && `via ${j.publisher}`].filter(Boolean).join(' · ')),
          h('span', { class: `score ${j.score >= 70 ? 'hi' : j.score >= 45 ? 'mid' : 'lo'}`, title: 'How well your CV matches this job' }, `CV match ${j.score}%`),
          h('span', { class: 'score exp', title: 'CV match plus your preferred company type, pay and how fresh the job is' }, `Expectations match ${bestRank(j, rankOpts())}%`))),
      j.alsoOn?.length > 0 && h('p', { class: 'also-on' }, `Also posted on ${j.alsoOn.length} more portal${j.alsoOn.length > 1 ? 's' : ''}: `,
        ...j.alsoOn.flatMap((x, i) => [i ? ' · ' : '', link(safeUrl(x.url) || '#', `Open on ${x.source}`)])),
      ['applied', 'interview', 'offer', 'rejected'].includes(j.status) && h('label', { class: 'f inline small' }, h('span', {}, 'CV sent: '),
        h('select', { 'aria-label': 'CV sent', onchange: (e) => { j.cvUsed = e.target.value || undefined; save(); } },
          h('option', { value: '' }, 'Not noted'), [...new Set([...(state.cvNames || []), j.cvUsed].filter(Boolean))].map((n) => h('option', { value: n, selected: j.cvUsed === n }, n)))),
      ghostInfo(j).ghost && h('p', { class: 'banner warn small' }, `Possibly a ghost job: ${ghostInfo(j).why}. Many such listings are not actively hiring; prefer fresher ones.`),
      h('div', { class: 'row wrap' }, statusSel, link(j.url, 'Open listing', 'btn ghost'),
        j.status === 'new' && h('button', { onclick: () => { setStatus(j, 'shortlisted'); render(); } }, 'Approve'),
        ['shortlisted', 'new'].includes(j.status) && h('button', { onclick: () => { setStatus(j, 'applied'); render(); } }, 'Mark applied'),
        j.status === 'applied' && !j.followedUpAt && h('button', { class: 'ghost', onclick: () => { j.followedUpAt = new Date().toISOString(); save(); render(); } }, 'Followed up')),
      j.appliedAt && h('div', { class: 'meta' }, `Applied ${fmtDate(j.appliedAt)}${j.followedUpAt ? ` · followed up ${fmtDay(j.followedUpAt)}` : ''}`),
      h('div', { class: 'chips' }, workMode(j) && h('span', { class: 'chip' }, workMode(j)), fitJ && h('span', { class: `chip ${fitJ.level === 'fit' ? 'ok' : 'warn'}` }, fitJ.text),
        glance.notice ? h('span', { class: `chip ${glance.notice.level === 'fit' ? 'ok' : 'warn'}` }, glance.notice.text) : wantsImmediate(j) && h('span', { class: 'chip' }, 'Wants an immediate joiner'),
        sal && h('span', { class: 'chip' }, `≈ ${lakh(sal.min)}${sal.max !== sal.min ? ` – ${lakh(sal.max)}` : ''}`),
        sal && Number(state.answers.expectedCtc) > 0 && h('span', { class: `chip ${sal.max >= Number(state.answers.expectedCtc) ? 'ok' : 'warn'}` }, sal.max >= Number(state.answers.expectedCtc) ? 'Meets your expected CTC' : 'Below your expected CTC')),
      glance.lines.length > 0 && h('div', { class: 'glance' }, h('h4', {}, 'At a glance'),
        h('dl', {}, glance.lines.flatMap((x) => [h('dt', {}, x.k), h('dd', { class: x.k === 'Watch out' || (x.k === 'Notice' && glance.notice?.level === 'mismatch') ? 'warn' : '' }, x.v)]))),
      h('p', { class: 'small muted' }, 'Applying on the company site? Use the "Fill application form" bookmark (Jobs → Save jobs from any website) to fill your details in one tap.'),
      layoffBox(j),
      j.interviewAt && h('a', { class: 'btn sm', href: `#pack/${encodeURIComponent(j.id)}` }, 'Open interview prep pack'),
      before.length > 0 && h('div', { class: 'small why' }, `You have ${before.length} other application(s) at ${j.company}: ${before.slice(0, 3).map((b) => `${b.title} (${STATUS[b.status] || b.status})`).join(', ')}`),
      h('div', { class: 'row wrap' },
        h('button', { class: 'ghost sm', onclick: () => copyText(jobSummary(j), 'Job details copied') }, 'Copy job details'),
        h('a', { class: 'btn ghost sm wa', href: waLink(jobSummary(j)), target: '_blank', rel: 'noopener noreferrer' }, 'Share on WhatsApp'),
        j.company && h('button', { class: 'ghost sm', onclick: () => {
          if (!confirmAction(`Hide all jobs from ${j.company}? New searches will skip them. You can undo this in Settings.`)) return;
          state.settings.hiddenCompanies = [...new Set([...(state.settings.hiddenCompanies || []), j.company])];
          for (const x of jobs()) if (x.status === 'new' && hiddenReason(x, state.settings)) x.status = 'dismissed';
          save(); go('#jobs'); toast(`${j.company} hidden`);
        } }, 'Hide this company'))),
    referralCard(j),
    ['shortlisted', 'applied', 'interview'].includes(j.status) && h('div', { class: 'card prep-card' }, h('div', { class: 'bar' }, h('h3', {}, 'Prepare for this interview'),
      h('a', { class: 'btn', href: `#prep/${encodeURIComponent(j.id)}` }, 'Open interview prep')),
      h('p', { class: 'muted small' }, `Practise questions for ${[...(j.matched || []), ...(j.missing || [])].slice(0, 5).join(', ') || 'this role'} with questions from your CV, a mock interview and feedback on every answer.`)),
    sim.length > 0 && h('div', { class: 'card' }, h('h3', {}, 'Similar jobs in your list'),
      h('ul', { class: 'list' }, sim.map((x) => h('li', {}, companyLogo(x.company, 'sm'), h('a', { href: `#job/${encodeURIComponent(x.id)}` }, x.title), h('span', { class: 'muted small' }, `${x.company || ''} · ${x.score}%`))))),
    j.company && companyMini(viewCtx, j),
    atsCard(j),
    learn.length > 0 && h('div', { class: 'card' }, h('h3', {}, 'Close the gaps for this job'),
      h('ul', { class: 'list' }, learn.map(({ skill, course }) => h('li', {}, h('b', {}, skill), ': ',
        course ? [link(course.url, course.title), ` (${course.cost === 'free' ? 'free' : 'paid'}${course.hours ? `, ~${course.hours} h` : ''}) `,
          state.learning.courses[course.id] ? h('span', { class: 'chip' }, 'Tracking') : h('button', { class: 'ghost sm', onclick: () => { state.learning.courses[course.id] = { status: 'started', at: new Date().toISOString() }; save(); render(); toast('Added to My progress in the Skill Hub'); } }, 'Start')]
          : 'no course listed yet'))),
      h('button', { class: 'ghost sm', onclick: () => { hub.tab = 'interview'; hub.iq = ''; go('#hub'); } }, 'Practise interview questions')),
    companyAboutCard(j),
    h('div', { class: 'card' }, h('div', { class: 'bar' }, h('h3', {}, 'Tailor your CV for this job'), state.profile && h('button', { class: 'sm', onclick: () => printCv(state.profile, j) }, 'Download CV tailored for this job (PDF)')),
      h('div', { class: 'meter' }, h('div', { class: 'meter-fill', style: null, 'data-pct': t.coverage }), h('span', {}, `${t.coverage}% of the skills this job asks for are in your CV`)),
      h('ul', { class: 'list tips' }, t.suggestions.map((sg) => h('li', { class: `tip ${sg.type}` }, sg.text)))),
    j.status === 'offer' && offerEditor(j),
    messagesCard(j),
    h('div', { class: 'card' }, h('div', { class: 'bar' }, h('h3', {}, 'Cover letter'), tone),
      letter, h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: async () => { try { await navigator.clipboard.writeText(letter.value); toast('Copied'); } catch { letter.select(); toast('Press Ctrl+C to copy'); } } }, 'Copy'),
        h('button', { class: 'ghost', onclick: () => { letter.value = coverLetter(j, state.profile, state.answers, { tone: tone.value }); j.coverLetter = letter.value; save(); } }, 'Regenerate'),
        aiReady(aiConf()) && h('button', { class: 'ghost', onclick: async (e) => {
          e.target.disabled = true; const was = e.target.textContent; e.target.textContent = 'Writing…';
          try {
            const [sys, user] = coverPrompt({ job: j, profile: state.profile || {}, tone: tone.value });
            const text = cleanCover(await askAI(aiConf(), sys, user), state.profile || {}, state.answers);
            if (!text) throw new Error('The AI returned an empty letter. Try again.');
            letter.value = text; j.coverLetter = text; save(); toast('Cover letter written with AI. Read it before sending.');
          } catch (err) { toast(err.message); } finally { e.target.disabled = false; e.target.textContent = was; }
        } }, '✦ Write with AI')),
      h('p', { class: 'muted small' }, 'With AI, only the job listing, your tech stack and years of experience are sent. Your name and contact details are filled in here, on this device.')),
    h('div', { class: 'card' }, h('h3', {}, 'Interview & reminders'),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', {}, 'Interview'), interview), h('label', { class: 'f' }, h('span', {}, 'Remind me on'), remind)),
      remindNote,
      h('div', { class: 'row wrap' },
        h('button', { class: 'ghost sm', onclick: () => addToCalendar('interview') }, 'Add interview to calendar'),
        h('button', { class: 'ghost sm', onclick: () => addToCalendar('reminder') }, 'Add reminder to calendar')),
      h('label', { class: 'f' }, h('span', {}, 'Notes'), notes)),
    h('details', { class: 'card' }, h('summary', {}, 'Job description'), desc),
    h('button', { class: 'danger', onclick: () => { if (confirmAction('Delete this job from your tracker?')) { delete state.jobs[id]; save(); go('#jobs'); } } }, 'Delete job'),
  ];
}

function messagesCard(j) {
  const kindFor = { applied: 'followUp', interview: 'thankYou', offer: 'thankYou', shortlisted: 'referral', new: 'referral' }[j.status] || 'followUp';
  const kind = h('select', { 'aria-label': 'Message type' }, Object.entries(MESSAGE_KINDS).map(([k, t]) => h('option', { value: k, selected: k === kindFor }, t)));
  const contact = h('input', { type: 'text', maxlength: '60', placeholder: 'Their name (optional)', 'aria-label': 'Contact name', value: j.contactName || '' });
  const email = h('input', { type: 'email', maxlength: '120', placeholder: 'Their email (optional)', 'aria-label': 'Contact email', value: j.contactEmail || '' });
  const subject = h('input', { type: 'text', 'aria-label': 'Message subject' });
  const body = h('textarea', { rows: '8', 'aria-label': 'Message text' });
  const mail = h('a', { class: 'btn ghost', href: '#' }, 'Open in email');
  const draw = () => {
    const m = draftMessage(kind.value, j, { ...state.profile, phone: state.answers.phone || state.profile?.phone, totalYears: state.answers.totalYears ?? state.profile?.totalYears }, { contact: contact.value });
    subject.value = m.subject; body.value = m.body; sync();
  };
  const sync = () => { mail.href = mailtoLink(email.value, { subject: subject.value, body: body.value }); };
  kind.addEventListener('change', draw);
  contact.addEventListener('change', () => { j.contactName = contact.value.trim().slice(0, 60); save(); draw(); });
  email.addEventListener('change', () => { j.contactEmail = email.value.trim().slice(0, 120); save(); sync(); });
  subject.addEventListener('input', sync); body.addEventListener('input', sync);
  draw();
  return h('details', { class: 'card' }, h('summary', {}, 'Messages: follow-up, thank-you, referral'),
    kind, h('div', { class: 'grid2' }, contact, email), subject, body,
    h('div', { class: 'row wrap' }, h('button', { class: 'ghost', onclick: () => copyText(`${subject.value}\n\n${body.value}`, 'Message copied') }, 'Copy'), mail));
}

function offerEditor(j) {
  const o = { ...(j.offer || {}) };
  const fields = OFFER_FIELDS.map(([k, label, type]) => h('label', { class: 'f' }, h('span', {}, label),
    h('input', { type, value: o[k] ?? '', min: type === 'number' ? '0' : null, 'aria-label': label, onchange: (e) => { o[k] = e.target.value; }, oninput: k === 'fixed' ? (e) => live.replaceChildren(...[inHandBox(e.target.value)].filter(Boolean)) : null })));
  const live = h('div', {}, ...[inHandBox(o.fixed)].filter(Boolean));
  return h('div', { class: 'card' }, h('h3', {}, 'Offer details'),
    h('div', { class: 'grid2' }, fields),
    h('button', { onclick: () => {
      j.offer = sanitizeOffer(o); save(); render();
      toast(offerTotal(j.offer) ? `Saved: ${inr(offerTotal(j.offer))} a year. Compare it under Jobs → Offers.` : 'Saved');
    } }, 'Save offer'),
    j.offer && offerTotal(j.offer) > 0 && h('p', { class: 'small muted' }, `Yearly CTC ${inr(offerTotal(j.offer))} (${lakh(offerTotal(j.offer))}); first year with joining bonus ${inr(firstYear(j.offer))}.`),
    live);
}

// Monthly take-home, worked out automatically from fixed pay
function inHandBox(fixed) {
  const x = inHand(fixed);
  if (!x) return null;
  return h('div', { class: 'inhand' }, h('div', { class: 'stat-v' }, `${inr(x.monthly)} / month`), h('div', { class: 'stat-l' }, 'Estimated in-hand salary'),
    h('div', { class: 'small muted' }, `Income tax ${inr(x.tax)} a year · your PF ${inr(x.pf)} a year. New tax regime, approx.; variable pay not included.`));
}

function answerBank() {
  const a = state.answers;
  return h('div', { class: 'card' }, h('h3', {}, 'Answers for application forms'),
    h('p', { class: 'muted small' }, 'Forms ask the same questions again and again. Keep your answers here and copy them in one tap. They stay on this device.'),
    ANSWER_FIELDS.map(([k, label, type]) => {
      const el = type === 'textarea' ? h('textarea', { rows: '2', maxlength: '1000', 'aria-label': label }) : h('input', { type, 'aria-label': label, maxlength: '300', min: type === 'number' ? '0' : null });
      el.value = a[k] ?? '';
      el.addEventListener('change', () => {
        const v = el.value.trim();
        if (type === 'url' && v && !safeUrl(v)) { toast('The link must start with https://'); return; }
        if (type === 'number') { const n = Number(v); a[k] = v === '' || !Number.isFinite(n) || n < 0 ? null : Math.round(n); } else a[k] = v;
        save();
      });
      return h('label', { class: 'f' }, h('span', {}, label), h('div', { class: 'row' }, el, h('button', { class: 'ghost sm', 'aria-label': `Copy ${label}`, onclick: () => (el.value.trim() ? copyText(el.value.trim()) : toast('Nothing to copy yet')) }, 'Copy')));
    }),
    h('button', { class: 'ghost', onclick: () => { const t = answerBankText(a); return t ? copyText(t, 'All answers copied') : toast('Fill in some answers first'); } }, 'Copy all answers'));
}

function confirmAction(text) { return window.confirm(text); }

// ---------- Skill Hub: skill gaps, courses, paths, progress and interview prep ----------
const HUB_DEFAULT = {
  tab: 'courses', cost: 'all', level: 'all', credentialOnly: false, query: '', lang: 'all',
  skill: 'all', provider: 'all', format: 'all', duration: 'all', sort: 'match', savedOnly: false, hideDone: false, showHidden: false,
};
const HUB_KEEP = ['cost', 'level', 'credentialOnly', 'lang', 'skill', 'provider', 'format', 'duration', 'sort', 'savedOnly', 'hideDone'];
const hub = { ...HUB_DEFAULT, compare: [], iq: '', selfTest: false, mock: null, prefsFor: null, focusToasted: false };
const courseById = Object.fromEntries(COURSES.map((c) => [c.id, c]));
let feedMemo = { src: undefined, list: [] };
const feedCourses = () => {
  if (feedMemo.src !== state.courseFeed) feedMemo = { src: state.courseFeed, list: parseFeed(state.courseFeed, { knownIds: Object.keys(courseById) }).courses };
  return feedMemo.list;
};
const allCourses = () => [...COURSES, ...feedCourses(), ...(state.learning.custom || [])];
const getCourse = (id) => courseById[id] || feedCourses().find((c) => c.id === id) || (state.learning.custom || []).find((c) => c.id === id);

// New courses arrive through courses-feed.json on the server, checked at most every 12 hours.
// The last copy is kept on the device, so the courses stay available offline.
async function loadCourseFeed(force = false) {
  const last = Date.parse(state.courseFeed?.checkedAt || '') || 0;
  if (!force && Date.now() - last < 12 * 3600e3) return;
  try {
    const res = await fetch('courses-feed.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const before = new Set(feedCourses().map((c) => c.id));
    const { updated, courses } = parseFeed(data, { knownIds: Object.keys(courseById) });
    state.courseFeed = { updated, courses, checkedAt: new Date().toISOString() };
    save();
    const added = courses.filter((c) => !before.has(c.id)).length;
    if (added && before.size) toast(`${added} new course${added > 1 ? 's' : ''} in the Skill Hub`);
    if (added && location.hash.startsWith('#hub')) render();
  } catch { /* offline: keep the saved copy */ }
}
const studyDaysCount = () => (state.learning.studyDays || []).length || 7;

// Filters are remembered per device (restored once per loaded state)
function loadHubPrefs() {
  if (hub.prefsFor === state) return;
  hub.prefsFor = state;
  const p = state.learning.prefs || {};
  for (const k of HUB_KEEP) hub[k] = k in p ? p[k] : HUB_DEFAULT[k];
}
function keepHubPrefs() { state.learning.prefs = Object.fromEntries(HUB_KEEP.map((k) => [k, hub[k]])); save(); }

async function copyText(text, done = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Could not copy'); }
}
function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const fmtClock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

// Interview questions: built-in, plus the user's own (grouped by skill)
function questionGroups() {
  const g = Object.fromEntries(Object.entries(INTERVIEW).map(([k, v]) => [k, [...v]]));
  for (const m of state.learning.myQuestions || []) (g[m.skill] ||= []).push([m.q, m.hint || 'your own notes']);
  return g;
}

function viewSkillHub() {
  loadHubPrefs();
  const gap = skillGap(jobs(), { minScore: 0 });
  const skills = state.profile?.skills || [];
  const L = state.learning;
  const tabs = [['courses', 'Courses'], ['paths', 'Paths'], ['progress', 'My progress'], ['interview', 'Interview prep']];
  const body = { courses: hubCourses, paths: hubPaths, progress: hubProgress, interview: hubInterview }[hub.tab] || hubCourses;
  const groups = questionGroups();
  const weak = weakSkills(practiceStats(groups, L.practised), [...skills, ...gap.map((g) => g.skill)]);
  const na = nextAction(L, {
    startedCourses: allCourses().filter((c) => L.courses[c.id]?.status === 'started'),
    gapSkills: gap.map((g) => g.skill), interviews: upcomingInterviews(L.interviews || [], jobs()), weak,
  });
  return [
    h('h2', {}, 'Skill Hub'),
    h('p', { class: 'muted' }, state.profile ? 'Courses, learning paths and interview prep picked for your CV and the jobs you are finding.' : 'Upload your CV to get courses picked for you. Meanwhile, here are popular free and paid courses.'),
    h('div', { class: 'card next-action' }, h('b', {}, 'Next step: '), na.text, ' ',
      hub.tab !== na.tab && h('button', { class: 'ghost sm', onclick: () => { hub.tab = na.tab; render(); } }, 'Go')),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, label]) => h('button', { role: 'tab', 'aria-selected': String(hub.tab === k), class: hub.tab === k ? 'on' : '', onclick: () => { hub.tab = k; render(); } }, label))),
    body(gap, skills),
  ];
}

// Course status: none -> started -> done. Finishing a course offers to add its skills to the profile.
function setCourseStatus(c, status) {
  const L = state.learning;
  if (!status) delete L.courses[c.id];
  else L.courses[c.id] = { status, at: new Date().toISOString() };
  if (status === 'done') L.progress[c.id] = 100;
  if (status === 'done' && state.profile) {
    const add = c.skills.filter((s) => !state.profile.skills.includes(s));
    if (add.length && confirmAction(`Well done! Add ${add.join(', ')} to your skills? Job matches will count them.`)) {
      state.profile.skills.push(...add);
      state.profile.learned = [...new Set([...(state.profile.learned || []), ...add])];
      L.learnedLog = [...(L.learnedLog || []), ...add.map((skill) => ({ skill, course: c.title, at: new Date().toISOString() }))].slice(-200);
      rescore();
    }
  }
  save(); render();
}

const toggleMap = (map, id) => { if (map[id]) delete map[id]; else map[id] = true; };

// One short free course a day, chosen for your gaps and rotating daily
function quickPickCard(ranked, gap) {
  const L = state.learning;
  const pool = ranked.filter((c) => c.cost === 'free' && (c.hours || 99) <= 3 && !L.hidden[c.id] && L.courses[c.id]?.status !== 'done');
  if (!pool.length) return null;
  const gapSet = new Set(gap.map((g) => g.skill));
  const best = pool.filter((c) => c.skills.some((x) => gapSet.has(x)));
  const list = best.length ? best : pool;
  const day = Math.floor(Date.now() / 864e5);
  const c = list[day % list.length];
  return h('div', { class: 'card quick-pick' }, h('div', { class: 'bar' }, h('h3', {}, "Today's quick course"), h('span', { class: 'tag free' }, 'Free')),
    h('div', {}, link(c.url, c.title), h('span', { class: 'muted small' }, ` · ${c.provider}${c.hours ? ` · ~${c.hours} h` : ''}`)),
    h('p', { class: 'muted small' }, `A short one for today${c.skills.some((x) => gapSet.has(x)) ? `, picked for your gap in ${c.skills.find((x) => gapSet.has(x))}` : ''}. A new pick every day.`));
}

function hubCourses(gap, skills) {
  const L = state.learning;
  const all = allCourses();
  const ranked = rankCourses(all, { profileSkills: skills, gaps: gap });
  const max = Math.max(1, ...gap.map((g) => g.count));
  const listBox = h('div', {});
  const count = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const compareBox = h('div', {});
  const drawCompare = () => {
    const picked = hub.compare.map(getCourse).filter(Boolean);
    compareBox.replaceChildren(...(picked.length < 2 ? (picked.length ? [h('p', { class: 'muted small' }, 'Pick one more course to compare.')] : []) : [
      h('div', { class: 'card' }, h('div', { class: 'bar' }, h('h3', {}, 'Compare courses'), h('button', { class: 'ghost sm', onclick: () => { hub.compare = []; drawCompare(); drawList(); } }, 'Clear')),
        h('div', { class: 'table-wrap' }, h('table', { class: 'compare' },
          h('tr', {}, h('th', {}, ''), picked.map((c) => h('th', {}, c.title))),
          compareRows(picked, L).map(([label, ...vals]) => h('tr', {}, h('th', {}, label), vals.map((v) => h('td', {}, v))))))),
    ]));
  };
  const drawList = () => {
    const list = sortCourses(courseFilter(filterCourses(ranked, hub), hub, L), hub.sort, L);
    count.textContent = `Showing ${list.length} of ${ranked.length} courses`;
    const card = (c) => courseCard(c, { drawList, drawCompare });
    const section = (title, help, items) => (items.length ? [h('h3', { class: 'hub-h' }, title), help && h('p', { class: 'muted small' }, help), items.map(card)] : null);
    listBox.replaceChildren(...[
      hub.sort === 'match' ? [
        section('Close your skill gaps', 'Skills your matching jobs ask for that your CV does not show.', list.filter((c) => c.group === 'gap')),
        section('Level up your strengths', 'Deepen and certify skills you already have.', list.filter((c) => c.group === 'levelup')),
        section('Explore more', null, list.filter((c) => c.group === 'explore')),
      ] : list.map(card),
      !list.length && h('div', { class: 'empty' }, 'No courses match these filters.'),
    ].flat(Infinity).filter(Boolean));
  };
  const setF = (k, v) => { hub[k] = v; keepHubPrefs(); drawList(); };
  const seg = (key, opts) => {
    const w = h('div', { class: 'seg' });
    const draw = () => w.replaceChildren(...opts.map(([v, label]) => h('button', { class: hub[key] === v ? 'on' : '', onclick: () => { setF(key, v); draw(); } }, label)));
    draw();
    return w;
  };
  const sel = (key, label, opts) => h('select', { 'aria-label': label, class: 'level-select', onchange: (e) => setF(key, e.target.value) },
    opts.map(([v, text]) => h('option', { value: v, selected: hub[key] === v }, text)));
  const check = (key, label) => h('label', { class: 'f check' }, h('input', { type: 'checkbox', checked: hub[key], onchange: (e) => setF(key, e.target.checked) }), ` ${label}`);
  const search = h('input', { type: 'search', placeholder: 'Search courses, skills or providers', value: hub.query, 'aria-label': 'Search courses' });
  search.addEventListener('input', () => { hub.query = search.value.slice(0, 80); drawList(); });
  drawList(); drawCompare();

  // Add your own course
  const ct = h('input', { type: 'text', maxlength: '120', placeholder: 'Course name', 'aria-label': 'Your course name' });
  const cu = h('input', { type: 'url', maxlength: '300', placeholder: 'https://...', 'aria-label': 'Your course link' });
  const cs = h('select', { multiple: true, 'aria-label': 'Your course skills', size: '5' }, Object.keys(SKILLS).map((s) => h('option', { value: s }, s)));
  const ch = h('input', { type: 'number', min: '0', max: '1000', placeholder: 'Hours', 'aria-label': 'Your course hours' });
  const cc = h('select', { 'aria-label': 'Your course cost' }, h('option', { value: 'free' }, 'Free'), h('option', { value: 'paid' }, 'Paid'));
  const savedN = Object.keys(L.saved).length;
  const hiddenN = Object.keys(L.hidden).length;

  return [
    gap.length > 0 && h('details', { class: 'card', open: true }, h('summary', {}, `Your skill gaps (from ${jobs().length} job${jobs().length === 1 ? '' : 's'})`),
      gap.slice(0, 5).map((g) => h('div', { class: 'gap-row' },
        h('div', { class: 'gap-name' }, g.skill),
        h('div', { class: 'gap-bar' }, h('div', { class: 'gap-fill', 'data-w': Math.round((g.count / max) * 100) })),
        h('div', { class: 'gap-n' }, `${g.count} job${g.count === 1 ? '' : 's'} · ${g.share}%`))),
      h('p', { class: 'muted small' }, 'If you already have one of these skills, add it to your CV and to the Skills list on the CV tab; scores update instantly.')),
    quickPickCard(ranked, gap),
    h('div', { class: 'card hub-filters' },
      h('div', { class: 'chips quick' }, [
        ['हिंदी में', () => { hub.lang = 'hi'; }], ['Free only', () => { hub.cost = 'free'; }], ['With certificate', () => { hub.credentialOnly = true; }],
        ['AI courses', () => { hub.skill = 'Generative AI'; }], ['Short (under 5 h)', () => { hub.duration = 'short'; }], ['Clear filters', () => { Object.assign(hub, { lang: 'all', cost: 'all', credentialOnly: false, skill: 'all', duration: 'all', query: '' }); }],
      ].map(([label, fn]) => h('button', { class: 'pick', onclick: () => { fn(); keepHubPrefs(); render(); } }, label))),
      search,
      h('div', { class: 'row wrap' }, seg('cost', [['all', 'All'], ['free', 'Free'], ['paid', 'Paid']]),
        sel('level', 'Level', [['all', 'Any level'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']]),
        sel('lang', 'Language', [['all', 'Any language'], ['hi', 'Hindi'], ['en', 'English']])),
      h('details', { class: 'more-filters' }, h('summary', {}, 'More filters and sorting'),
        h('div', { class: 'row wrap' },
          sel('sort', 'Sort', [['match', 'Best for me'], ['short', 'Shortest first'], ['free', 'Free first'], ['popular', 'Popular first'], ['rating', 'My rating'], ['az', 'A to Z']]),
          sel('skill', 'Skill', [['all', 'Any skill'], ...courseSkills(all).map((s) => [s, s])]),
          sel('provider', 'Provider', [['all', 'Any provider'], ...providers(all).map((p) => [p, p])]),
          sel('format', 'Format', [['all', 'Any format'], ...Object.entries(FORMATS)]),
          sel('duration', 'Duration', [['all', 'Any length'], ['short', 'Up to 5 hours'], ['medium', '5 to 20 hours'], ['long', 'More than 20 hours']])),
        check('savedOnly', `Only my saved courses (${savedN})`),
        check('hideDone', 'Hide completed courses'),
        hiddenN > 0 && check('showHidden', `Show courses I hid (${hiddenN})`),
        h('button', { class: 'ghost sm', onclick: () => { Object.assign(hub, HUB_DEFAULT, { tab: hub.tab }); keepHubPrefs(); render(); } }, 'Reset filters')),
      h('label', { class: 'f check' }, h('input', { type: 'checkbox', checked: hub.credentialOnly, onchange: (e) => setF('credentialOnly', e.target.checked) }), ' Only with a certificate or badge')),
    count,
    compareBox,
    listBox,
    h('details', { class: 'card' }, h('summary', {}, 'Add your own course'),
      h('p', { class: 'muted small' }, 'Track any course from another site (YouTube playlist, Udemy, college course). It stays on this device.'),
      ct, cu, h('div', { class: 'grid2' }, ch, cc), h('div', { class: 'help' }, 'Skills it teaches (hold Ctrl or long-press to pick several):'), cs,
      h('button', { onclick: () => {
        try {
          const c = makeCustomCourse({ title: ct.value, url: cu.value, skills: [...cs.selectedOptions].map((o) => o.value), hours: ch.value, cost: cc.value });
          L.custom = [...(L.custom || []), c].slice(-100); save(); render(); toast('Course added');
        } catch (e) { toast(e.message); }
      } }, 'Add course')),
    h('p', { class: 'muted small' }, `Course details were checked on ${fmtDay(state.courseFeed?.updated > REVIEWED ? state.courseFeed.updated : REVIEWED)}. New courses are added online and appear here automatically. Prices and certificate rules can change, so confirm on the provider's site before paying.`),
  ];
}

function courseCard(c, { drawList, drawCompare } = {}) {
  const L = state.learning;
  const why = c.gapSkills?.length ? `Fills your gap: ${c.gapSkills.join(', ')}` : c.haveSkills?.length ? `Builds on: ${c.haveSkills.join(', ')}` : null;
  const st = L.courses[c.id]?.status;
  const redraw = () => { save(); drawList ? drawList() : render(); };
  const pct = L.progress[c.id] || 0;
  const est = st === 'started' && finishEstimate(c, { percent: pct, goalMinutes: L.goalMinutes, studyDays: studyDaysCount() });
  const tgt = targetStatus(L.targets[c.id]);
  const mins = L.courseMinutes[c.id] || 0;
  const notes = h('textarea', { rows: '3', maxlength: '2000', placeholder: 'Key points, links, doubts...', 'aria-label': `Notes for ${c.title}`, value: L.notes[c.id] || '' });
  notes.addEventListener('change', () => { if (notes.value.trim()) L.notes[c.id] = notes.value; else delete L.notes[c.id]; save(); });
  return h('div', { class: `card course${L.hidden[c.id] ? ' dim' : ''}` },
    h('div', { class: 'course-head' },
      h('h3', {}, link(c.url, c.title)),
      h('span', { class: 'row' }, isNewCourse(c) && h('span', { class: 'tag new' }, 'New'), h('span', { class: `tag ${c.cost === 'free' ? 'free' : 'paid'}` }, c.cost === 'free' ? 'Free' : 'Paid'))),
    h('div', { class: 'meta' }, [c.provider, cap(c.level), c.hours ? `~${c.hours} h` : null, FORMATS[c.format] || 'Self-paced', (c.lang || []).includes('hi') ? 'Hindi' : null].filter(Boolean).join(' · ')),
    h('div', { class: 'chips' },
      h('span', { class: `chip cred ${c.credential}` }, CREDENTIAL_LABEL[c.credential]),
      c.popular && h('span', { class: 'chip' }, 'Popular'),
      L.ratings[c.id] && h('span', { class: 'chip' }, '★'.repeat(L.ratings[c.id])),
      c.skills.map((s) => h('span', { class: 'chip' }, s))),
    h('div', { class: 'small' }, c.credentialNote),
    h('div', { class: 'small muted' }, c.price),
    why && h('div', { class: 'small why' }, why),
    st === 'started' && h('div', { class: 'course-track' },
      h('label', { class: 'small' }, `Progress: ${pct}% `, h('input', { type: 'range', min: '0', max: '100', step: '10', value: String(pct), 'aria-label': `Progress for ${c.title}`,
        onchange: (e) => { L.progress[c.id] = Number(e.target.value); redraw(); } })),
      h('label', { class: 'small' }, 'Finish by ', h('input', { type: 'date', value: L.targets[c.id] || '', 'aria-label': `Target date for ${c.title}`,
        onchange: (e) => { if (e.target.value) L.targets[c.id] = e.target.value; else delete L.targets[c.id]; redraw(); } })),
      tgt && h('span', { class: `chip ${tgt.overdue ? 'bad' : tgt.soon ? 'warn' : ''}` }, tgt.overdue ? `${-tgt.left} day(s) overdue` : `${tgt.left} day(s) left`),
      est && h('div', { class: 'small muted' }, `At your daily goal you can finish in about ${est.days} day(s), around ${fmtDay(est.date)}.`)),
    mins > 0 && h('div', { class: 'small muted' }, `Time logged: ${fmtMin(mins)}`),
    h('div', { class: 'row wrap course-actions' },
      st === 'done' ? [h('span', { class: 'chip ok' }, '✓ Completed'), h('button', { class: 'ghost sm', onclick: () => setCourseStatus(c, 'started') }, 'Undo')]
        : st === 'started' ? [h('span', { class: 'chip' }, 'In progress'), h('button', { class: 'sm', onclick: () => setCourseStatus(c, 'done') }, 'Mark completed'), h('button', { class: 'ghost sm', onclick: () => setCourseStatus(c, null) }, 'Stop')]
          : h('button', { class: 'ghost sm', onclick: () => setCourseStatus(c, 'started') }, 'Start learning'),
      h('button', { class: 'ghost sm', 'aria-pressed': String(Boolean(L.saved[c.id])), onclick: () => { toggleMap(L.saved, c.id); redraw(); } }, L.saved[c.id] ? '★ Saved' : '☆ Save'),
      h('select', { class: 'sm', 'aria-label': `Rate ${c.title}`, onchange: (e) => { const v = Number(e.target.value); if (v) L.ratings[c.id] = v; else delete L.ratings[c.id]; redraw(); } },
        [0, 1, 2, 3, 4, 5].map((n) => h('option', { value: String(n), selected: (L.ratings[c.id] || 0) === n }, n ? `${'★'.repeat(n)}` : 'Rate'))),
      h('label', { class: 'small check' }, h('input', { type: 'checkbox', checked: hub.compare.includes(c.id), 'aria-label': `Compare ${c.title}`, onchange: (e) => {
        hub.compare = e.target.checked ? [...hub.compare, c.id].slice(-3) : hub.compare.filter((x) => x !== c.id);
        drawCompare ? drawCompare() : render();
      } }), ' Compare'),
      h('button', { class: 'ghost sm', onclick: async () => {
        const text = shareText(c);
        if (navigator.share) { try { await navigator.share({ title: c.title, text, url: c.url }); return; } catch { /* cancelled */ } }
        copyText(text, 'Course link copied');
      } }, 'Share'),
      h('a', { class: 'btn ghost sm wa', href: waLink(shareText(c)), target: '_blank', rel: 'noopener noreferrer' }, 'WhatsApp'),
      h('button', { class: 'ghost sm', onclick: () => { toggleMap(L.hidden, c.id); redraw(); toast(L.hidden[c.id] ? 'Hidden. Use "Show courses I hid" to see it again.' : 'Shown again'); } }, L.hidden[c.id] ? 'Unhide' : 'Not for me'),
      c.custom && h('button', { class: 'ghost sm', onclick: () => { if (!confirmAction(`Remove ${c.title}?`)) return; L.custom = L.custom.filter((x) => x.id !== c.id); delete L.courses[c.id]; save(); render(); } }, 'Remove')),
    h('details', { class: 'notes' }, h('summary', { class: 'small' }, L.notes[c.id] ? 'My notes ✎' : 'My notes'), notes));
}

function hubPaths(gap, skills) {
  const L = state.learning;
  const ranked = arrangePaths(rankPaths(PATHS, { profileSkills: skills, gaps: gap }), { titles: state.profile?.titles || [], pinned: L.pinnedPath });
  const byId = { ...Object.fromEntries(feedCourses().map((c) => [c.id, c])), ...courseById };
  const progressOf = (p) => pathProgress(p, { courseStatus: L.courses, profileSkills: skills, courseById: byId, known: Object.keys(L.known[p.id] || {}).map(Number) });
  const setKnown = (p, i, on) => { L.known[p.id] = { ...(L.known[p.id] || {}) }; if (on) L.known[p.id][i] = true; else delete L.known[p.id][i]; save(); render(); };
  return [
    h('p', { class: 'muted small' }, 'Step-by-step routes to a role. Paths that fill your skill gaps come first. Steps for skills already on your CV are marked, so you can skip them.'),
    h('details', { class: 'card' }, h('summary', {}, 'All paths at a glance'),
      ranked.map((p) => { const pr = progressOf(p); return h('div', { class: 'gap-row' }, h('div', { class: 'gap-name' }, p.title), h('div', { class: 'gap-bar' }, h('div', { class: 'gap-fill', 'data-w': pr.percent })), h('div', { class: 'gap-n' }, `${pr.percent}%`)); })),
    ranked.map((p) => {
      const pr = progressOf(p);
      const weeks = pathEta(pr.hoursLeft, { goalMinutes: L.goalMinutes, studyDays: studyDaysCount() });
      return h('details', { class: 'card path', open: p === ranked[0] },
        h('summary', {}, h('b', {}, p.title), L.pinnedPath === p.id ? ' 📌' : '', h('span', { class: 'muted small' }, ` · ${pr.finished}/${pr.total} steps · ${pr.percent}%`)),
        h('div', { class: 'progress' }, h('div', { class: 'gap-fill', 'data-w': pr.percent })),
        p.gapSkills.length > 0 && h('p', { class: 'small why' }, `Fills your gaps: ${p.gapSkills.join(', ')}`),
        p.roles?.length > 0 && h('p', { class: 'small muted' }, `Leads to: ${p.roles.join(', ')}`, p.roleMatch ? ' · matches your CV title' : ''),
        h('ol', { class: 'steps' }, pr.steps.map((s) => h('li', { class: `step ${s.state}` },
          h('div', {}, h('b', {}, s.title), h('span', { class: 'muted small' }, ` · ${s.skill}${s.hours ? ` · ~${s.hours} h` : ''}`),
            s.state !== 'todo' && h('span', { class: `chip ${s.state === 'started' ? '' : 'ok'}` }, { done: '✓ Done', have: 'On your CV', started: 'In progress', known: 'You know this' }[s.state])),
          h('div', { class: 'small' }, s.courses.map((c, i) => [i ? ' or ' : '', link(c.url, c.title)])),
          s.state === 'todo' && s.courses[0] && h('div', { class: 'row wrap' },
            h('button', { class: 'ghost sm', onclick: () => setCourseStatus(s.courses[0], 'started') }, 'Start this step'),
            h('button', { class: 'ghost sm', onclick: () => setKnown(p, s.index, true) }, 'I know this')),
          s.state === 'known' && h('button', { class: 'ghost sm', onclick: () => setKnown(p, s.index, false) }, 'Undo')))),
        h('p', { class: 'muted small' }, pr.next ? `Next: ${pr.next.title}. About ${pr.hoursLeft} hours of study left${weeks ? `, roughly ${weeks} week(s) at your goal of ${L.goalMinutes} min on ${studyDaysCount()} day(s) a week` : ''}.` : 'Path complete 🎉 Add the new skills and certificates to your CV, and your certificate under My progress.'),
        h('button', { class: 'ghost sm', onclick: () => { L.pinnedPath = L.pinnedPath === p.id ? '' : p.id; save(); render(); } }, L.pinnedPath === p.id ? 'Unpin goal path' : '📌 Make this my goal path'));
    }),
  ];
}

function hubProgress(gap, skills) {
  const L = state.learning;
  const today = L.log[dayKey()] || 0;
  const days = lastDays(L.log, 7);
  const maxMin = Math.max(L.goalMinutes, ...days.map((d) => d.minutes));
  const add = (m, courseId) => {
    L.log = addMinutes(L.log, m); L.courseMinutes = addCourseMinutes(L.courseMinutes, courseId, m); save(); render();
    if ((L.log[dayKey()] || 0) >= L.goalMinutes && today < L.goalMinutes) toast('Daily goal reached. Great work!');
  };
  const demand = skillDemand(jobs(), { profileSkills: skills });
  const all = allCourses();
  const started = all.filter((c) => L.courses[c.id]?.status === 'started');
  const done = all.filter((c) => L.courses[c.id]?.status === 'done');
  const week = weekSummary(L.log, { goalMinutes: L.goalMinutes, studyDays: L.studyDays });
  const badges = achievements(L);

  const title = h('input', { type: 'text', maxlength: '120', placeholder: 'Certificate or badge name', 'aria-label': 'Certificate name' });
  const issuer = h('input', { type: 'text', maxlength: '80', placeholder: 'Issued by (e.g. Microsoft)', 'aria-label': 'Issuer' });
  const url = h('input', { type: 'url', maxlength: '300', placeholder: 'Link to verify (Credly etc.), optional', 'aria-label': 'Certificate link' });
  const date = h('input', { type: 'month', 'aria-label': 'Month earned', value: new Date().toISOString().slice(0, 7) });
  const expires = h('input', { type: 'month', 'aria-label': 'Expires (optional)' });
  const credId = h('input', { type: 'text', maxlength: '80', placeholder: 'Credential ID (optional)', 'aria-label': 'Credential ID' });

  const timerCourse = h('select', { 'aria-label': 'Timer course', onchange: (e) => { L.timerCourse = e.target.value; save(); } },
    h('option', { value: '' }, 'General study'), started.map((c) => h('option', { value: c.id, selected: L.timerCourse === c.id }, c.title)));
  const startTimer = (goal) => { L.timerStartedAt = new Date().toISOString(); L.timerGoal = goal || 0; hub.focusToasted = false; save(); render(); };
  const stopTimer = (log) => {
    const m = timerMinutes(L.timerStartedAt);
    L.timerStartedAt = null; L.timerGoal = 0;
    if (log && m >= 1) { add(m, L.timerCourse); toast(`Logged ${fmtMin(m)}`); } else { save(); render(); if (log) toast('Less than a minute, not logged'); }
  };
  const journal = h('textarea', { rows: '2', maxlength: '1000', placeholder: 'What did you learn today?', 'aria-label': 'Study journal', value: L.journal[dayKey()] || '' });
  journal.addEventListener('change', () => { if (journal.value.trim()) L.journal[dayKey()] = journal.value.trim(); else delete L.journal[dayKey()]; save(); });
  const pastJournal = Object.entries(L.journal).filter(([k]) => k !== dayKey()).sort(([a], [b]) => b.localeCompare(a)).slice(0, 5);
  const mySkills = [...new Set([...skills, ...(state.profile?.learned || [])])].slice(0, 25);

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
      h('div', { class: 'row wrap days-pick', role: 'group', 'aria-label': 'Study days' }, h('span', { class: 'small' }, 'Study days:'),
        WEEKDAYS.map((d, i) => h('label', { class: 'small check' }, h('input', { type: 'checkbox', checked: L.studyDays.includes(i), 'aria-label': `Study on ${d}`, onchange: (e) => {
          L.studyDays = e.target.checked ? [...new Set([...L.studyDays, i])].sort() : L.studyDays.filter((x) => x !== i);
          if (!L.studyDays.length) { L.studyDays = [i]; toast('Keep at least one study day'); }
          save(); render();
        } }), d))),
      h('p', { class: 'muted small' }, 'Reminders appear on your study days when the app is open (installed apps on Android can show them as notifications).')),

    h('div', { class: 'card' }, h('h3', {}, 'Study timer'),
      L.timerStartedAt ? [
        h('div', { class: 'timer', id: 'study-timer', 'aria-live': 'off' }, fmtClock(Math.floor((Date.now() - Date.parse(L.timerStartedAt)) / 1000))),
        L.timerGoal ? h('p', { class: 'muted small' }, `Focus session: ${L.timerGoal} minutes. A message appears when it is done.`) : null,
        h('div', { class: 'row wrap' }, h('button', { onclick: () => stopTimer(true) }, 'Stop and log'), h('button', { class: 'ghost', onclick: () => stopTimer(false) }, 'Cancel')),
      ] : [
        h('p', { class: 'muted small' }, 'Time a study session; the minutes are added to today and to the course you pick.'),
        timerCourse,
        h('div', { class: 'row wrap' }, h('button', { onclick: () => startTimer(0) }, 'Start timer'), h('button', { class: 'ghost', onclick: () => startTimer(25) }, 'Focus 25 min')),
      ]),

    h('div', { class: 'card' }, h('h3', {}, 'Your study stats'),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, `${week.percent}%`), h('div', { class: 'stat-l' }, `This week: ${fmtMin(week.minutes)} of ${fmtMin(week.goal)}`)),
        h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, `${Math.floor(totalMinutes(L.log) / 60)} h`), h('div', { class: 'stat-l' }, 'Total study time')),
        h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(longestStreak(L.log, L.goalMinutes))), h('div', { class: 'stat-l' }, 'Longest streak (days)')),
        h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(daysStudied(L.log))), h('div', { class: 'stat-l' }, 'Days studied'))),
      h('div', { class: 'small muted' }, 'Last 30 days'),
      h('div', { class: 'heat', 'aria-label': 'Study activity for the last 30 days' },
        heatmap(L.log, L.goalMinutes, 30).map((d) => h('div', { class: `heat-cell l${d.level}`, title: `${d.day}: ${d.minutes} min` })))),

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
        h('div', { class: 'bar' }, link(c.url, c.title), h('span', { class: `chip ${L.courses[c.id].status === 'done' ? 'ok' : ''}` }, L.courses[c.id].status === 'done' ? `✓ ${fmtDay(L.courses[c.id].at)}` : `In progress · ${L.progress[c.id] || 0}%`)),
        (L.courseMinutes[c.id] || 0) > 0 && h('div', { class: 'small muted' }, `Time logged: ${fmtMin(L.courseMinutes[c.id])}`),
        L.courses[c.id].status === 'started' && h('button', { class: 'sm', onclick: () => setCourseStatus(c, 'done') }, 'Mark completed')))
        : h('p', { class: 'muted' }, 'Press "Start learning" on any course or path step to track it here.'),
      state.profile?.learned?.length > 0 && h('p', { class: 'small' }, `Skills added from courses: ${state.profile.learned.join(', ')}`)),

    (L.learnedLog || []).length > 0 && h('details', { class: 'card' }, h('summary', {}, `Skills timeline (${L.learnedLog.length})`),
      h('ul', { class: 'list' }, [...L.learnedLog].reverse().map((x) => h('li', {}, h('b', {}, x.skill), ` · ${fmtDay(x.at)} · from ${x.course}`)))),

    mySkills.length > 0 && h('details', { class: 'card' }, h('summary', {}, 'How confident are you in each skill?'),
      h('p', { class: 'muted small' }, 'Rate yourself honestly. Low ratings show where to study or practise interview questions.'),
      mySkills.map((s) => h('div', { class: 'gap-row' }, h('div', { class: 'gap-name' }, s),
        h('div', { class: 'gap-bar' }, h('div', { class: 'gap-fill', 'data-w': (L.skillRatings[s] || 0) * 20 })),
        h('select', { class: 'sm', 'aria-label': `Confidence in ${s}`, onchange: (e) => { const v = Number(e.target.value); if (v) L.skillRatings[s] = v; else delete L.skillRatings[s]; save(); render(); } },
          [0, 1, 2, 3, 4, 5].map((n) => h('option', { value: String(n), selected: (L.skillRatings[s] || 0) === n }, n ? `${n}/5` : '–')))))),

    h('details', { class: 'card' }, h('summary', {}, `Achievements (${badges.filter((b) => b.got).length}/${badges.length})`),
      h('div', { class: 'ach-grid' }, badges.map((b) => h('div', { class: `ach ${b.got ? 'got' : ''}` }, h('b', {}, `${b.got ? '🏅' : '🔒'} ${b.title}`), h('div', { class: 'small muted' }, b.how))))),

    h('div', { class: 'card' }, h('h3', {}, 'Study journal'), journal,
      pastJournal.length > 0 && h('ul', { class: 'list small' }, pastJournal.map(([k, v]) => h('li', {}, h('b', {}, fmtDay(`${k}T12:00:00`)), ` ${v}`)))),

    h('div', { class: 'card' }, h('h3', {}, 'My certificates and badges'),
      L.certs.length ? [...L.certs].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).map((c) => {
        const cs = certStatus(c);
        return h('div', { class: 'admin-row bar' },
          h('div', {}, c.url ? link(c.url, c.title) : h('b', {}, c.title),
            h('div', { class: 'muted small' }, [c.issuer, c.date, c.credentialId && `ID ${c.credentialId}`, c.expires && `expires ${c.expires}`].filter(Boolean).join(' · ')),
            cs && cs !== 'valid' && h('span', { class: `chip ${cs === 'expired' ? 'bad' : 'warn'}` }, cs === 'expired' ? 'Expired: renew it' : 'Expires soon')),
          h('button', { class: 'ghost sm', 'aria-label': `Remove ${c.title}`, onclick: () => { if (!confirmAction(`Remove ${c.title}?`)) return; L.certs = L.certs.filter((x) => x.id !== c.id); save(); render(); } }, 'Remove'));
      }) : h('p', { class: 'muted' }, 'Keep every certificate and badge link here, ready for your CV and LinkedIn.'),
      title, issuer, h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', {}, 'Earned'), date), h('label', { class: 'f' }, h('span', {}, 'Expires (optional)'), expires)), url, credId,
      h('div', { class: 'row wrap' },
        h('button', { onclick: () => {
          if (!title.value.trim()) return toast('Enter the certificate name');
          if (url.value && !safeUrl(url.value)) return toast('The link must start with https://');
          L.certs.push({ id: crypto.randomUUID(), title: title.value.trim(), issuer: issuer.value.trim(), url: url.value ? safeUrl(url.value) : '', date: date.value, expires: expires.value || '', credentialId: credId.value.trim() });
          save(); render(); toast('Certificate saved');
        } }, 'Add certificate'),
        L.certs.length > 0 && h('button', { class: 'ghost', onclick: () => copyText(certsForCv(L.certs), 'Copied. Paste it into the Certifications section of your CV.') }, 'Copy for CV'),
        L.certs.length > 0 && h('button', { class: 'ghost', onclick: () => copyText(certsForLinkedIn(L.certs), 'Copied in LinkedIn format') }, 'Copy for LinkedIn'))),

    h('div', { class: 'card' }, h('h3', {}, 'Reports'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'ghost', onclick: () => copyText(monthlyReport(L, all), 'Monthly report copied') }, 'Copy this month\'s report'),
        h('button', { class: 'ghost', onclick: () => download(`learning-progress-${dayKey()}.csv`, learningCsv(all, L), 'text/csv') }, 'Download progress (CSV)'))),
  ];
}

function hubInterview(gap, skills) {
  const L = state.learning;
  const groups = questionGroups();
  const stats = practiceStats({ ...groups, 'Asked in every interview': GENERAL, 'HR round': HR_ROUND }, L.practised);
  const found = searchQuestions(groups, hub.iq);
  const mine = skills.filter((s) => found[s]);
  const gaps = gap.map((g) => g.skill).filter((s) => found[s] && !mine.includes(s)).slice(0, 5);
  const others = Object.keys(found).filter((s) => !mine.includes(s) && !gaps.includes(s));
  const weak = weakSkills(stats, [...skills, ...gap.map((g) => g.skill)]);
  const ivs = upcomingInterviews(L.interviews || [], jobs());

  const qItem = (skill, [q, hint]) => {
    const key = qKey(skill, q);
    const ans = h('textarea', { rows: '3', maxlength: '3000', placeholder: 'Write your answer with an example from your work', 'aria-label': `My answer: ${q}`, value: L.answers[key] || '' });
    ans.addEventListener('change', () => { if (ans.value.trim()) L.answers[key] = ans.value; else delete L.answers[key]; save(); });
    return h('li', { class: L.practised[key] ? 'practised' : '' },
      h('div', {}, q),
      hub.selfTest ? h('details', {}, h('summary', { class: 'small' }, 'Show what to cover'), h('div', { class: 'muted small' }, `Cover: ${hint}`)) : h('div', { class: 'muted small' }, `Cover: ${hint}`),
      h('div', { class: 'row wrap' },
        h('label', { class: 'small check' }, h('input', { type: 'checkbox', checked: Boolean(L.practised[key]), onchange: (e) => { if (e.target.checked) L.practised[key] = dayKey(); else delete L.practised[key]; save(); render(); } }), ' Practised'),
        h('details', { class: 'small' }, h('summary', {}, L.answers[key] ? 'My answer ✎' : 'My answer'), ans)));
  };
  const block = (title, qs, open, skill = title) => {
    const s = stats[skill] || { done: 0, total: qs.length };
    return h('details', { class: 'card', open },
      h('summary', {}, h('b', {}, title), h('span', { class: 'muted small' }, ` · ${qs.length} questions · ${s.done} practised`)),
      h('ol', { class: 'qa' }, qs.map((x) => qItem(skill, x))),
      h('button', { class: 'ghost sm', onclick: () => copyText(qs.map(([q, hint], i) => `${i + 1}. ${q}\n   Cover: ${hint}`).join('\n'), 'Questions copied') }, 'Copy these questions'));
  };

  // Mock interview: one random question at a time with a 2-minute answer timer
  const pool = [...new Set([...skills, ...gap.map((g) => g.skill)])].filter((s) => groups[s]);
  const mockSkills = pool.length ? pool : Object.keys(groups);
  const m = hub.mock;
  const mockCard = h('div', { class: 'card mock' }, h('h3', {}, 'Mock interview'),
    h('p', { class: 'muted small' }, 'Mock interviews now live on the Interview page: questions from your CV and your target company, and feedback on every answer (what went well, what to fix and how, and the expected answer).'),
    h('a', { class: 'btn', href: '#prep' }, 'Open Interview prep'));

  // Upcoming interviews with a preparation checklist
  const ivCompany = h('input', { type: 'text', maxlength: '80', placeholder: 'Company', 'aria-label': 'Interview company' });
  const ivRole = h('input', { type: 'text', maxlength: '80', placeholder: 'Role', 'aria-label': 'Interview role' });
  const ivAt = h('input', { type: 'datetime-local', 'aria-label': 'Interview date and time' });
  const ivCard = h('div', { class: 'card' }, h('h3', {}, 'Upcoming interviews'),
    ivs.length ? ivs.map((iv) => {
      const cd = interviewCountdown({ ...iv, checks: L.ivChecks[iv.id] });
      return h('details', { class: 'iv' }, h('summary', {}, h('b', {}, iv.company || 'Interview'), iv.role ? ` · ${iv.role}` : '', ' · ', fmtDate(iv.at), ' ',
        h('span', { class: `chip ${cd.past ? '' : cd.days <= 2 ? 'warn' : 'ok'}` }, cd.past ? 'Done' : cd.days <= 0 ? 'Today' : `In ${cd.days} day(s)`), ` · prep ${cd.done}/${cd.total}`),
        h('ul', { class: 'list' }, PREP_CHECKLIST.map((text, i) => h('li', {}, h('label', { class: 'small check' }, h('input', { type: 'checkbox', checked: Boolean(L.ivChecks[iv.id]?.[i]), onchange: (e) => {
          L.ivChecks[iv.id] = { ...(L.ivChecks[iv.id] || {}) }; if (e.target.checked) L.ivChecks[iv.id][i] = true; else delete L.ivChecks[iv.id][i]; save(); render();
        } }), ` ${text}`)))),
        iv.fromJob ? h('p', { class: 'muted small' }, 'From your job tracker.') : h('button', { class: 'ghost sm', onclick: () => { L.interviews = L.interviews.filter((x) => x.id !== iv.id); delete L.ivChecks[iv.id]; save(); render(); } }, 'Remove'));
    }) : h('p', { class: 'muted small' }, 'Add an interview to get a countdown and a preparation checklist. Interviews you set on a job show here too.'),
    h('details', {}, h('summary', { class: 'small' }, 'Add an interview'), h('div', { class: 'grid2' }, ivCompany, ivRole), ivAt,
      h('button', { class: 'sm', onclick: () => {
        if (!ivAt.value) return toast('Choose the date and time');
        L.interviews = [...(L.interviews || []), { id: crypto.randomUUID(), company: ivCompany.value.trim(), role: ivRole.value.trim(), at: new Date(ivAt.value).toISOString() }].slice(-50);
        save(); render(); toast('Interview added');
      } }, 'Add interview')));

  // STAR story builder
  const star = L.star || { s: '', t: '', a: '', r: '' };
  const starField = (k, label, ph) => { const t = h('textarea', { rows: '2', maxlength: '800', placeholder: ph, 'aria-label': label, value: star[k] || '' }); t.addEventListener('change', () => { L.star = { ...star, [k]: t.value }; star[k] = t.value; save(); }); return h('label', { class: 'f' }, h('span', {}, label), t); };
  const starCard = h('details', { class: 'card' }, h('summary', {}, 'STAR story builder'),
    h('p', { class: 'muted small' }, 'Behavioural questions ("tell me about a time...") are best answered as Situation, Task, Action, Result.'),
    starField('s', 'Situation', 'Where were you and what was happening?'), starField('t', 'Task', 'What were you responsible for?'),
    starField('a', 'Action', 'What did you do, step by step?'), starField('r', 'Result', 'What changed? Use numbers if you can.'),
    h('button', { class: 'ghost sm', onclick: () => { const t = starText(L.star || star); return t ? copyText(t, 'Story copied') : toast('Fill in at least one part'); } }, 'Copy story'));

  // The user's own questions
  const qText = h('input', { type: 'text', maxlength: '200', placeholder: 'A question you were asked or expect', 'aria-label': 'My question' });
  const qSkill = h('select', { 'aria-label': 'Question skill' }, h('option', { value: 'My questions' }, 'My questions'), Object.keys(SKILLS).map((s) => h('option', { value: s }, s)));
  const search = h('input', { type: 'search', placeholder: 'Search questions', value: hub.iq, 'aria-label': 'Search questions' });
  search.addEventListener('change', () => { hub.iq = search.value.slice(0, 80); render(); });

  return [
    h('p', { class: 'muted small' }, 'Common questions with what a good answer should cover. Practise saying your answers out loud, with an example from your own work.'),
    ivCard,
    weak.length > 0 && h('p', { class: 'small why' }, `Focus next: ${weak.map((w) => `${w.skill} (${w.left} left)`).join(', ')}`),
    mockCard,
    h('div', { class: 'card hub-filters' }, search,
      h('label', { class: 'f check' }, h('input', { type: 'checkbox', checked: hub.selfTest, onchange: (e) => { hub.selfTest = e.target.checked; render(); } }), ' Self-test: hide what to cover until I tap')),
    !hub.iq && block('Asked in every interview', GENERAL, true),
    !hub.iq && block('HR round', HR_ROUND, false),
    mine.length > 0 && h('h3', { class: 'hub-h' }, 'Your skills'),
    mine.map((s, i) => block(s, found[s], i === 0 || Boolean(hub.iq))),
    gaps.length > 0 && h('h3', { class: 'hub-h' }, 'Skills your jobs ask for'),
    gaps.map((s) => block(s, found[s], Boolean(hub.iq))),
    others.length > 0 && h('h3', { class: 'hub-h' }, 'More skills'),
    others.map((s) => block(s, found[s], Boolean(hub.iq))),
    hub.iq && !Object.keys(found).length && h('div', { class: 'empty' }, 'No questions match your search.'),
    starCard,
    h('details', { class: 'card' }, h('summary', {}, 'Questions to ask the interviewer'),
      h('ol', { class: 'qa' }, ASK_THEM.map((q) => h('li', {}, q))),
      h('button', { class: 'ghost sm', onclick: () => copyText(ASK_THEM.join('\n'), 'Copied') }, 'Copy')),
    h('details', { class: 'card' }, h('summary', {}, `Add your own question (${(L.myQuestions || []).length})`),
      qText, qSkill,
      h('button', { class: 'sm', onclick: () => {
        const q = qText.value.trim(); if (!q) return toast('Write the question');
        L.myQuestions = [...(L.myQuestions || []), { id: crypto.randomUUID(), q: /[?.]$/.test(q) ? q : `${q}?`, skill: qSkill.value, hint: 'your own notes' }].slice(-200);
        save(); render(); toast('Question added');
      } }, 'Add question'),
      (L.myQuestions || []).length > 0 && h('ul', { class: 'list small' }, L.myQuestions.map((x) => h('li', {}, `${x.q} (${x.skill}) `,
        h('button', { class: 'ghost sm', 'aria-label': `Delete ${x.q}`, onclick: () => { L.myQuestions = L.myQuestions.filter((y) => y.id !== x.id); save(); render(); } }, 'Delete'))))),
  ];
}

// Live clocks for the study timer and the mock interview (only update text, never re-render)
setInterval(() => {
  const L = state.learning;
  const st = document.getElementById('study-timer');
  if (st && L.timerStartedAt) {
    const sec = Math.floor((Date.now() - Date.parse(L.timerStartedAt)) / 1000);
    st.textContent = fmtClock(sec);
    if (L.timerGoal && sec >= L.timerGoal * 60 && !hub.focusToasted) { hub.focusToasted = true; toast('Focus session done! Take a 5-minute break, then press "Stop and log".'); }
  }
  const mt = document.getElementById('mock-timer');
  const mockAt = prepTimerStart();
  if (mt && mockAt) {
    const left = 120 - Math.floor((Date.now() - mockAt) / 1000);
    mt.textContent = left >= 0 ? fmtClock(left) : `+${fmtClock(-left)}`;
    mt.classList.toggle('over', left < 0);
  }
}, 1000);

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
      const withHttps = (u) => (u && !/^https?:\/\//i.test(u) ? `https://${u}` : u);
      if (!state.answers.linkedin && state.profile.linkedin) state.answers.linkedin = withHttps(state.profile.linkedin);
      if (!state.answers.portfolio && (state.profile.github || state.profile.website)) state.answers.portfolio = withHttps(state.profile.github || state.profile.website);
      if (state.answers.noticePeriodDays === null && Number.isInteger(state.profile.noticePeriodDays)) state.answers.noticePeriodDays = state.profile.noticePeriodDays;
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
        h('tr', {}, h('th', {}, 'Job titles'), h('td', {}, p.titles.join(', ') || '-')),
        p.companies?.length > 0 && h('tr', {}, h('th', {}, 'Companies'), h('td', {}, p.companies.join(', '))),
        p.city && h('tr', {}, h('th', {}, 'City'), h('td', {}, p.city, !(state.settings.locations || []).includes(p.city) && [' ', h('button', { class: 'ghost sm', onclick: () => { state.settings.locations = [...(state.settings.locations || []), p.city]; save(); render(); toast(`${p.city} added to your search cities`); } }, 'Search jobs here')])),
        p.education?.length > 0 && h('tr', {}, h('th', {}, 'Education'), h('td', {}, p.education.join(', '))),
        p.certifications?.length > 0 && h('tr', {}, h('th', {}, 'Certifications'), h('td', {}, p.certifications.join(', '))),
        Number.isInteger(p.noticePeriodDays) && h('tr', {}, h('th', {}, 'Notice period'), h('td', {}, p.noticePeriodDays === 0 ? 'Immediate joiner' : `${p.noticePeriodDays} days`)),
        p.languages?.length > 0 && h('tr', {}, h('th', {}, 'Languages'), h('td', {}, p.languages.join(', '))),
        (p.linkedin || p.github) && h('tr', {}, h('th', {}, 'Links'), h('td', {}, [p.linkedin, p.github].filter(Boolean).join(' · '))))),
      h('h3', {}, 'Skills'), skillEditor(),
      h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: async () => {
        const cv = await db.loadCv(); if (!cv) return toast('No CV file stored');
        const url = URL.createObjectURL(new Blob([cv.bytes], { type: cv.type || 'application/octet-stream' }));
        const a = h('a', { href: url, download: cv.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      } }, 'Download stored CV'), h('button', { onclick: () => printCv(p) }, 'Download clean CV (PDF)'), h('button', { onclick: () => go('#cvt') }, 'CV templates →'))),
    p && cvHealthCard(p),
    p && linkedinCard(p),
    p && answerBank(),
  ];
}

// One-page CV made automatically from the extracted profile. Uses the browser's own "Save as PDF",
// so nothing leaves the device.
function printCv(p, job = null) {
  noteCv(job ? 'Tailored CV' : 'Clean CV', job?.id);
  const a = state.answers;
  const tc = job ? tailoredCv(job, p, state.cvText) : null;
  const head = tc ? tc.headline : [p.titles?.[0], Number.isFinite(p.totalYears) && p.totalYears > 0 ? `${p.totalYears} years of experience` : null].filter(Boolean).join(' · ');
  const contact = [p.email, p.phone || a.phone, p.city, p.linkedin || a.linkedin, p.github || a.portfolio].filter(Boolean);
  const sec = (title, ...kids) => (kids.flat().filter(Boolean).length ? h('section', {}, h('h2', {}, title), ...kids) : null);
  const summary = tc ? tc.summary : String(a.strengths || '').trim() || (p.skills?.length ? `${p.titles?.[0] || 'Professional'}${Number.isFinite(p.totalYears) && p.totalYears > 0 ? ` with ${p.totalYears} years of experience` : ''}, skilled in ${p.skills.slice(0, 6).join(', ')}.` : '');
  const page = h('div', { id: 'print-cv' },
    h('h1', {}, p.name || 'Your name'), head && h('div', { class: 'pc-head' }, head),
    h('div', { class: 'pc-contact' }, contact.join('  |  ')),
    sec('Summary', summary && h('p', {}, summary)),
    sec('Skills', (tc ? tc.skills : p.skills)?.length && h('p', {}, (tc ? tc.skills : p.skills).join(' · '))),
    sec('Experience', p.titles?.length && h('p', {}, `Roles: ${p.titles.join(', ')}`), p.companies?.length && h('p', {}, `Companies: ${p.companies.join(', ')}`)),
    sec('Education', p.education?.length && h('p', {}, p.education.join(', '))),
    sec('Certifications', p.certifications?.length && h('ul', {}, p.certifications.map((c) => h('li', {}, c)))),
    sec('Languages', p.languages?.length && h('p', {}, p.languages.join(', '))),
    Number.isInteger(p.noticePeriodDays) && h('p', { class: 'pc-foot' }, p.noticePeriodDays === 0 ? 'Available to join immediately' : `Notice period: ${p.noticePeriodDays} days`));
  document.getElementById('print-cv')?.remove();
  document.body.append(page);
  document.documentElement.classList.add('printing-cv');
  const done = () => { document.documentElement.classList.remove('printing-cv'); page.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  toast('Choose "Save as PDF" in the print window');
  setTimeout(() => window.print(), 50);
}

// CV health check: score, what is good, what to fix
function cvHealthCard(p) {
  const r = cvHealth(state.cvText, p);
  const level = r.score >= 80 ? 'hi' : r.score >= 55 ? 'mid' : 'lo';
  return h('div', { class: 'card cv-health' },
    h('div', { class: 'bar' }, h('h3', {}, 'CV health check'), h('span', { class: `score big ${level}` }, `${r.score}/100`)),
    h('p', { class: 'muted small' }, 'How easily recruiters and ATS filters can read your CV. Fix the red items first; each one is quick.'),
    h('ul', { class: 'checks' }, r.checks.map((c) => h('li', { class: c.ok ? 'ok' : 'bad' }, h('span', { class: 'ck', 'aria-hidden': 'true' }, c.ok ? '✓' : '!'), c.ok ? c.good : c.fix))),
    r.weak.length > 0 && h('details', {}, h('summary', { class: 'small' }, 'Weak phrases to rewrite'),
      h('ul', { class: 'list' }, r.weak.map((w) => h('li', {}, h('b', {}, `${w.label} ×${w.count}`), h('span', { class: 'muted small' }, w.tip))))));
}

// LinkedIn headline and About drafts from the CV facts, ready to copy
function linkedinCard(p) {
  const head = h('input', { value: linkedinHeadline(p), maxlength: '220', 'aria-label': 'LinkedIn headline' });
  const about = h('textarea', { rows: 6, 'aria-label': 'LinkedIn About' }); about.value = linkedinAbout(p);
  return h('details', { class: 'card' }, h('summary', {}, 'LinkedIn and Naukri profile text'),
    h('p', { class: 'muted small' }, 'Drafts built only from your CV. Edit them, then paste into your LinkedIn or Naukri profile. Recruiters search these fields.'),
    h('label', { class: 'f' }, h('span', {}, 'Headline'), head), h('button', { class: 'ghost sm', onclick: () => copyText(head.value, 'Headline copied') }, 'Copy headline'),
    h('label', { class: 'f' }, h('span', {}, 'About / profile summary'), about), h('button', { class: 'ghost sm', onclick: () => copyText(about.value, 'Summary copied') }, 'Copy summary'));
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
  }
}

// ---------- Settings ----------
function viewSettings() {
  const s = structuredClone(state.settings);
  s.hiddenCompanies ||= []; s.excludeWords ||= []; s.dreamCompanies ||= [];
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
    h('div', { class: 'bar' }, h('h2', {}, 'Settings'), h('a', { href: '#data' }, 'Data & privacy, backup →')),
    h('div', { class: 'card' }, h('h3', {}, 'Search'),
      h('label', { class: 'f' }, h('span', {}, 'Locations')), listEditor('locations', 'Add a city', POPULAR_CITIES),
      h('label', { class: 'f' }, h('span', {}, 'Job titles / keywords')), listEditor('keywords', 'e.g. .NET Developer'),
      h('details', { class: 'hide-rules' }, h('summary', {}, `Hidden companies and words (${(s.hiddenCompanies || []).length + (s.excludeWords || []).length})`),
        h('p', { class: 'help' }, 'Jobs from these companies (for example your current employer), or with these words in the title, are skipped when searching.'),
        h('label', { class: 'f' }, h('span', {}, 'Hidden companies')), listEditor('hiddenCompanies', 'Add a company to hide'),
        h('label', { class: 'f' }, h('span', {}, 'Skip titles with these words')), listEditor('excludeWords', 'e.g. Intern, Sales, Trainee', ['Intern', 'Trainee', 'Sales', 'Fresher', 'Unpaid'])),
      h('label', { class: 'f' }, h('span', {}, '♥ Dream companies (their jobs are highlighted)')), listEditor('dreamCompanies', 'Add a company you would love to join'),
      h('div', { class: 'grid2' },
        h('label', { class: 'f' }, h('span', {}, 'Posted within'), h('select', { onchange: (e) => { s.datePosted = e.target.value; } },
          [['day', 'Past 24 hours'], ['week', 'Past week'], ['month', 'Past month']].map(([v, t]) => h('option', { value: v, selected: s.datePosted === v }, t)))),
        h('div', { class: 'help' }, 'Every job found is shown with its match %, so you decide. The apply score under "Approval and goals" is used only by auto-approve and Today\'s best picks.'))),
    h('div', { class: 'card' }, h('h3', {}, 'Approval and goals'),
      h('label', { class: 'f' }, h('span', {}, 'Approval mode')), seg,
      h('div', { class: 'help' }, 'Auto-approve moves new matching jobs to "Ready to apply" after this delay unless you dismiss them:'), delay,
      h('div', { class: 'grid2' },
        num(s, 'dailyGoal', 'Daily application goal', 'Used by auto-approve and Today\'s best picks. You can still apply to any job yourself.', { min: 1, max: 50 }),
        num(s, 'applyMinScore', 'Auto-approve only at this match or above (%)', 'Only auto-approve and "Today\'s best picks" use this. All jobs are still shown. 70 is a good start.', { min: 0, max: 100 }),
        num(s, 'followUpDays', 'Follow-up reminder after (days)', null, { min: 1, max: 60 }),
        h('label', { class: 'f' }, h('span', {}, 'Auto-archive old jobs'), h('select', { 'aria-label': 'Auto-archive old jobs', onchange: (e) => { s.autoArchiveDays = Number(e.target.value); } },
          [[0, 'Off'], [7, 'After 7 days'], [15, 'After 15 days'], [30, 'After 30 days'], [60, 'After 60 days']].map(([v, t]) => h('option', { value: String(v), selected: (s.autoArchiveDays ?? 30) === v }, t))))),
      h('label', { class: 'f' }, h('span', {}, 'Preferred company types (ranked first)')),
      h('div', { class: 'row wrap' }, Object.entries(COMPANY_KINDS).filter(([v]) => !['unknown', 'agency'].includes(v)).map(([v, t]) => h('label', { class: 'f check' },
        h('input', { type: 'checkbox', checked: (s.preferKinds || []).includes(v), onchange: (e) => { s.preferKinds = e.target.checked ? [...new Set([...(s.preferKinds || []), v])] : (s.preferKinds || []).filter((x) => x !== v); } }), ` ${t}`))),
      notifyBox),
    telegramCard(),
    h('div', { class: 'card' }, h('h3', {}, 'New job alerts'),
      h('p', { class: 'muted small' }, 'Recruiters often look at the first applicants. With alerts on, the app checks for new jobs by itself and tells you as soon as a good match appears.'),
      h('label', { class: 'f' }, h('span', {}, 'Check for new jobs'), h('select', { 'aria-label': 'Check for new jobs', onchange: (e) => { s.autoCheckMin = Number(e.target.value); drawCost(); } },
        [[0, 'Off (only when I press Search)'], [30, 'Every 30 minutes'], [60, 'Every hour'], [180, 'Every 3 hours'], [360, 'Every 6 hours']].map(([v, label]) => h('option', { value: v, selected: s.autoCheckMin === v }, label)))),
      cost,
      h('p', { class: 'muted small' }, 'Checks run while the app is open or installed and running in the background (phones may pause it). Turn on notifications above to get an alert. For fully automatic applying, use the desktop tool.')),
    h('div', { class: 'card' }, h('h3', {}, 'Job sources'),
      h('p', { class: 'muted small' }, 'LinkedIn and Naukri work without any key: jobs are searched for the titles and cities above (from your CV if you have not added titles), scored against your CV, and jobs you already have are never added twice. JSearch and Adzuna are optional extras that need your own free API key, stored only on this device (encrypted if you set a password).'),
      srcBox('linkedin'), srcBox('naukri'), srcBox('bigco'), srcBox('remotive'),
      srcBox('greenhouse'), srcBox('lever'),
      h('label', { class: 'f' }, h('span', {}, 'Company career boards (greenhouse:company or lever:company)')), listEditor('boards', 'e.g. greenhouse:companyname'),
      h('div', { class: 'help' }, 'Find the name in the company\'s careers link: boards.greenhouse.io/<name> or jobs.lever.co/<name>. Only jobs in your cities, India or remote are shown.'),
      srcBox('jooble'), txt(k, 'joobleKey', 'Jooble API key', { type: 'password', autocomplete: 'off' }),
      srcBox('careerjet'), txt(k, 'careerjetAffid', 'Careerjet partner ID (affid)', { autocomplete: 'off' }),
      srcBox('jsearch'), txt(k, 'rapidApiKey', 'RapidAPI key (JSearch)', { type: 'password', autocomplete: 'off' }),
      srcBox('adzuna'), h('div', { class: 'grid2' }, txt(k, 'adzunaId', 'Adzuna App ID', { autocomplete: 'off' }), txt(k, 'adzunaKey', 'Adzuna App Key', { type: 'password', autocomplete: 'off' }))),
    aiCard(s, k, txt),
    h('div', { class: 'card' }, h('h3', {}, 'Appearance'),
      h('label', { class: 'f' }, h('span', {}, 'Theme'), h('select', { 'aria-label': 'Theme', onchange: (e) => { s.theme = e.target.value; state.settings.theme = e.target.value; save(); applyTheme(); } },
        [['system', 'Same as my phone or computer'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => h('option', { value: v, selected: (s.theme || 'system') === v }, t)))),
      h('label', { class: 'f' }, h('span', {}, 'Text size'), h('select', { 'aria-label': 'Text size', onchange: (e) => { state.textSize = e.target.value; save(); applyTheme(); } },
        [['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']].map(([v, t]) => h('option', { value: v, selected: (state.textSize || 'normal') === v }, t))))),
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

// Optional free AI (Gemini or Groq) for interview questions, answer feedback and company briefings
// Turn on Gemini in two steps: open Google AI Studio's key page, copy the key, press "Paste my key".
// The key is checked, saved on this device only, and tested. (A Google sign-in alone cannot create a key.)
function geminiSetup(onDone) {
  const on = (state.settings.aiProvider || 'gemini') === 'gemini' && !!state.keys.aiKey;
  const status = h('span', { class: 'small muted', role: 'status' }, on ? '✓ Gemini is on. Your key is saved on this device.' : '');
  const manual = h('input', { type: 'password', placeholder: 'Or paste the key here', autocomplete: 'off', 'aria-label': 'Gemini key', class: 'grow' });
  // No guessing from the key's shape (Google changes formats, e.g. "AIza…" then "AQ.…"):
  // send one real request to Gemini, and save the key only if Gemini answers.
  const useKey = async (raw) => {
    const key = String(raw || '').trim();
    if (!key) { status.textContent = 'Paste the key from AI Studio first.'; return; }
    if (!/^[\x21-\x7e]{10,300}$/.test(key)) { status.textContent = 'The pasted text has spaces or odd characters. In AI Studio, press the copy icon next to the key and paste again.'; return; }
    status.textContent = 'Checking the key with Gemini…';
    const conf = { provider: 'gemini', key, model: '' };
    try {
      await askAI(conf, 'Reply only with JSON.', 'Reply with {"ok":true}');
      state.keys.aiKey = key; state.settings.aiProvider = 'gemini'; state.settings.aiModel = ''; save();
      status.textContent = '✓ Gemini is on. Your key is saved on this device.'; toast('Gemini is on'); onDone?.();
    } catch (e) { status.textContent = `Gemini did not accept this key: ${e.message}`; }
  };
  return h('div', { class: 'gemini-setup' },
    h('b', {}, 'Turn on Gemini (free) in 2 steps'),
    h('ol', { class: 'list' },
      h('li', {}, link('https://aistudio.google.com/apikey', 'Open Google AI Studio', 'btn sm'), ' Sign in with your Google account, press "Create API key" and copy it.'),
      h('li', {}, h('button', { class: 'sm', onclick: async () => {
        try { await useKey(await navigator.clipboard.readText()); } catch { status.textContent = 'Could not read the clipboard. Paste the key in the box instead.'; manual.focus(); }
      } }, 'Paste my key'), ' ', manual, h('button', { class: 'ghost sm', onclick: () => useKey(manual.value) }, 'Save'))),
    status);
}

function aiCard(s, k, txt) {
  const models = h('select', { 'aria-label': 'AI model', onchange: (e) => { s.aiModel = e.target.value; } });
  const fill = () => models.replaceChildren(...AI_PROVIDERS[s.aiProvider || 'gemini'].models.map((m, i) => h('option', { value: m, selected: s.aiModel ? s.aiModel === m : i === 0 }, i === 0 ? `${m} (recommended)` : m)));
  fill();
  const keyLink = h('span', { class: 'small' });
  const drawLink = () => keyLink.replaceChildren('Get a free key: ', link(AI_PROVIDERS[s.aiProvider || 'gemini'].keyUrl, AI_PROVIDERS[s.aiProvider || 'gemini'].label));
  drawLink();
  return h('div', { class: 'card' }, h('h3', {}, 'AI help (optional, free)'),
    h('p', { class: 'muted small' }, 'Adds questions written for your CV, a detailed review and a model answer for every mock interview answer, and company briefings. Uses your own free key; requests go straight from this device to the AI service. Without a key everything still works with built-in questions and a quick answer check.'),
    h('div', { class: 'grid2' },
      h('label', { class: 'f' }, h('span', {}, 'AI service'), h('select', { 'aria-label': 'AI service', onchange: (e) => { s.aiProvider = e.target.value; s.aiModel = ''; fill(); drawLink(); } },
        Object.entries(AI_PROVIDERS).map(([id, p]) => h('option', { value: id, selected: (s.aiProvider || 'gemini') === id }, p.label)))),
      h('label', { class: 'f' }, h('span', {}, 'Model'), models)),
    geminiSetup(() => render()),
    txt(k, 'aiKey', 'AI key', { type: 'password', autocomplete: 'off', 'aria-label': 'AI key' }), keyLink,
    h('p', { class: 'small muted' }, 'For interview questions the AI gets only your tech stack (skills) and years of experience. Your CV, name, phone, email, college and employers are never sent.'),
    h('div', { class: 'row' }, h('button', { class: 'ghost sm', onclick: async (e) => {
      const conf = { provider: s.aiProvider || 'gemini', key: (k.aiKey || '').trim(), model: s.aiModel };
      if (!aiReady(conf)) return toast('Paste a valid AI key first');
      e.target.disabled = true; e.target.textContent = 'Testing…';
      try { const r = await askAI(conf, 'Reply only with JSON.', 'Reply with {"ok":true}'); toast(r?.ok ? 'AI is working. Press Save settings.' : 'The AI answered, but oddly. Try another model.'); } catch (err) { toast(err.message); } finally { e.target.disabled = false; e.target.textContent = 'Test AI key'; }
    } }, 'Test AI key')));
}

function validateSettings(s, k, a) {
  if (k.aiKey && !/^[\x21-\x7e]{10,300}$/.test(k.aiKey.trim())) return 'The AI key has spaces or odd characters. Copy it again from the provider.';
  if (s.aiProvider && !AI_PROVIDERS[s.aiProvider]) return 'Choose an AI service';
  if (!s.locations.length) return 'Add at least one location';
  if (![0, 30, 60, 180, 360].includes(s.autoCheckMin)) return 'Choose how often to check for new jobs';
  if (s.locations.length > 20 || s.keywords.length > 15) return 'Too many locations or keywords';
  if (!Number.isInteger(s.minScore) || s.minScore < 0 || s.minScore > 100) return 'Minimum match score must be 0–100';
  if (!Number.isInteger(s.dailyGoal) || s.dailyGoal < 1 || s.dailyGoal > 50) return 'Daily goal must be 1–50';
  if (!Number.isInteger(s.applyMinScore) || s.applyMinScore < 0 || s.applyMinScore > 100) return 'Apply score must be 0–100';
  if ((s.boards || []).some((b) => !/^(greenhouse|lever):[a-z0-9][a-z0-9-]{1,59}$/i.test(b))) return 'Career boards must look like greenhouse:company or lever:company';
  if (k.joobleKey && !/^[\w-]{8,80}$/.test(k.joobleKey.trim())) return 'The Jooble key looks wrong';
  if (k.careerjetAffid && !/^[\w-]{8,80}$/.test(k.careerjetAffid.trim())) return 'The Careerjet ID looks wrong';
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
  import('./admin.js').then((m) => { if (root.isConnected) m.renderAdmin(root, { h, toast, confirmAction, markAdmin: (email) => { if (state.adminDevice !== email) { state.adminDevice = email; save(); $('#nav-admin').hidden = false; } }, forgetAdmin: () => { state.adminDevice = ''; save(); render(); } }); })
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
        state.lastBackupAt = new Date().toISOString(); save();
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

// ---------- Install the app, invite friends, quick theme switch, back to top ----------
let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; if (state && started) render(); });
window.addEventListener('appinstalled', () => { installEvent = null; toast('Job Autopilot is installed. Open it from your home screen.'); });
function installCard() {
  const invite = `I am using Job Autopilot to find and track jobs that match my CV. Free to try, and the CV stays on your phone: ${location.origin}/`;
  return h('div', { class: 'card share-card' }, h('div', { class: 'row wrap' },
    installEvent && h('button', { onclick: async () => { installEvent.prompt(); await installEvent.userChoice.catch(() => {}); installEvent = null; render(); } }, 'Install app on this device'),
    h('a', { class: 'btn ghost wa', href: waLink(invite), target: '_blank', rel: 'noopener noreferrer' }, 'Invite friends on WhatsApp'),
    h('span', { class: 'muted small' }, 'Know someone looking for a job? Share the app with them.')));
}
function setupChrome() {
  const tb = $('#theme-btn');
  if (tb) tb.addEventListener('click', () => {
    const t = state.settings.theme;
    const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    state.settings.theme = dark ? 'light' : 'dark'; save(); applyTheme();
  });
  const top = h('button', { class: 'to-top', 'aria-label': 'Back to top', title: 'Back to top', hidden: true, onclick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, '↑');
  document.body.append(top);
  window.addEventListener('scroll', () => { top.hidden = window.scrollY < 900; }, { passive: true });
}

// ---------- Online / offline mode and Google sign-in ----------
// Offline (default): everything stays in this browser. Online: the user signs in with Google and only a
// small summary (skills, job titles, cities, keywords, years) is kept in their account, so it can be
// restored on a new phone or after clearing the browser. The CV itself never leaves the device.
const MODE_HELP = {
  offline: 'Offline: everything, including your CV, stays only on this device. Nothing is sent to our server. If you clear the browser data, you will need to upload your CV again.',
  online: 'Online: sign in with Google and your skills, job titles, cities and search keywords are saved securely in your account, so you can restore them on any device. Your CV file, contact details and job list stay only on this device.',
};

function modal(title, body, actions, { onClose } = {}) {
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); onClose?.(); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: 'modal card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('button', { class: 'modal-x', 'aria-label': 'Close', onclick: close }, '×'),
    h('h2', {}, title), body, h('div', { class: 'row wrap modal-actions' }, actions(close)));
  const back = h('div', { class: 'modal-back', onclick: (e) => { if (e.target === back) close(); } }, box);
  document.addEventListener('keydown', esc);
  document.body.append(back);
  (box.querySelector('.modal-actions button') || box).focus();
  return close;
}

function googleButton(label = 'Continue with Google') {
  return h('button', { class: 'google-btn', onclick: () => {
    if (!googleReady()) return toast('Google sign-in is coming soon. You can keep using the app offline.');
    if (navigator.onLine === false) return toast('You are offline. Connect to the internet to sign in.');
    try { startGoogleSignIn(); } catch (e) { toast(e.message); }
  } }, h('span', { class: 'g-mark', 'aria-hidden': 'true' }, 'G'), label);
}

function loginDialog() {
  modal('Save your progress',
    h('div', { class: 'login-body' },
      h('p', {}, 'Sign in with Google to keep your skills, job titles and cities in your account. Open the app on another phone or laptop and pick up where you left off.'),
      h('ul', { class: 'login-points' },
        h('li', {}, h('b', {}, 'Your CV stays on this device. '), 'Only a short skills summary is saved online.'),
        h('li', {}, h('b', {}, 'You can go offline any time. '), 'Your online copy is then deleted.'),
        h('li', {}, h('b', {}, 'Skip it if you like. '), 'Everything keeps working offline, but clearing the browser removes your data.'))),
    (close) => [googleButton(), h('button', { class: 'ghost', onclick: () => { state.loginPromptAt = new Date().toISOString(); save(); close(); } }, 'Continue offline')],
    { onClose: () => { state.loginPromptAt = new Date().toISOString(); save(); } });
}

// Ask once on a new visit; after "Continue offline" ask again only after 7 days
function maybeLoginPrompt() {
  if (state.cloud || location.hash.startsWith('#admin') || navigator.webdriver) return;
  const last = Date.parse(state.loginPromptAt || '') || 0;
  if (Date.now() - last < 7 * 864e5) return;
  setTimeout(loginDialog, 600);
}

async function completeSignIn() {
  if (authReturn.error) { toast(authReturn.error === 'access_denied' ? 'Sign-in cancelled.' : 'Google sign-in failed. Please try again.'); return; }
  try {
    state.cloud = await finishGoogleSignIn(authReturn);
    state.mode = 'online';
    state.loginPromptAt = new Date().toISOString();
    const saved = await loadSummary(state.cloud).catch(() => null);
    if (saved && !state.profile) {
      state.cloudRestore = saved;
      if (!state.settings.locations?.length && saved.locations.length) state.settings.locations = saved.locations;
      if (!state.settings.keywords?.length && saved.keywords.length) state.settings.keywords = saved.keywords;
    }
    save(); render();
    toast(`Signed in as ${state.cloud.email || state.cloud.name}. Online mode is on.`);
  } catch (e) { toast(e.message); }
}

let cloudTimer = null;
function scheduleCloudSync() {
  if (state?.mode !== 'online' || !state.cloud || !state.profile) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(async () => {
    const summary = primaryData(state);
    const key = JSON.stringify(summary);
    if (key === state.cloudSynced) return;
    try { await saveSummary(state.cloud, summary); state.cloudSynced = key; state.cloud.syncedAt = new Date().toISOString(); db.saveState(state).catch(() => {}); renderAccount(); }
    catch { /* offline or session ended: tried again on the next change */ }
  }, 2000);
}

function goOffline() {
  modal('Switch to offline?', h('p', {}, 'Your online copy (skills, titles, cities and keywords) will be deleted from the server and you will be signed out. Everything on this device stays as it is.'),
    (close) => [h('button', { onclick: async () => {
      try { if (state.cloud) await deleteSummary(state.cloud); } catch (e) { return toast(`Could not delete the online copy: ${e.message}`); }
      state.cloud = null; state.mode = 'offline'; state.cloudSynced = ''; save(); close(); render(); toast('Offline mode. Your online copy was deleted.');
    } }, 'Delete online copy and go offline'), h('button', { class: 'ghost', onclick: close }, 'Cancel')]);
}

function renderAccount() {
  const box = $('#account');
  if (!box) return;
  const online = state.mode === 'online' && !!state.cloud;
  const seg = (m, label) => h('span', { class: 'mode-item' },
    h('button', { class: `mode-btn${(m === 'online') === online ? ' on' : ''}`, 'aria-pressed': String((m === 'online') === online), 'aria-describedby': `help-${m}`,
      onclick: () => { if (m === 'online' && !online) { if (state.cloud) { state.mode = 'online'; save(); render(); } else loginDialog(); } else if (m === 'offline' && online) goOffline(); } },
    h('span', { class: `mode-dot is-${m}` }), label),
    h('span', { class: 'mode-tip', role: 'tooltip', id: `help-${m}` }, MODE_HELP[m]));
  const who = state.cloud
    ? h('details', { class: 'acct' }, h('summary', { 'aria-label': 'Account' }, h('span', { class: 'avatar' }, (state.cloud.name || state.cloud.email || '?').trim()[0].toUpperCase())),
      h('div', { class: 'acct-menu card' }, h('b', {}, state.cloud.name || 'Signed in'), h('div', { class: 'muted small' }, state.cloud.email),
        h('div', { class: 'muted small' }, state.cloud.syncedAt ? `Summary saved ${fmtDate(state.cloud.syncedAt)}` : 'Not saved yet'),
        h('button', { class: 'ghost sm', onclick: () => goOffline() }, 'Sign out and delete online copy')))
    : h('button', { class: 'signin sm', onclick: loginDialog }, 'Log in');
  box.replaceChildren(h('div', { class: 'mode', role: 'group', 'aria-label': 'Data mode' }, seg('offline', 'Offline'), seg('online', 'Online')), who);
}

// Home card after signing in on a new device: what came back, and the one step left
function restoreCard() {
  const r = state.cloudRestore;
  if (!r || state.profile) return null;
  return h('div', { class: 'card banner' }, h('h3', {}, 'Welcome back'),
    h('p', {}, `Your cities${r.keywords.length ? ' and search keywords' : ''} are restored from your account. Upload your CV once more to bring back the full profile; it is never stored online.`),
    r.skills.length && h('div', { class: 'chips' }, r.skills.slice(0, 12).map((x) => h('span', { class: 'chip' }, x))),
    h('button', { onclick: () => go('#cv') }, 'Upload CV'));
}

boot().catch((e) => { document.body.textContent = `Could not start: ${e.message}`; });

// Test hook, only when served from this machine (never on the public site)
if (['127.0.0.1', 'localhost'].includes(location.hostname)) window.__ja = { get state() { return state; }, runSearch, tick, refreshAnnouncement };
