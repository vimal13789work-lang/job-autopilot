'use strict';
// Naukri adapter.
// - Search: Naukri's own search page, opened in the app's browser. The job list is read from the JSON the page
//   itself loads (no private API keys, no scraping tricks); if that is not seen, the job cards on the page are read.
// - Apply: the "Apply" button on the job page in the user's signed-in browser. Naukri then applies with the profile
//   and resume already saved on Naukri. If its chatbot asks questions, they are answered only from the user's saved
//   answers and CV; any unknown question stops the application (nothing is submitted) and is shown under "Needs input".
const { parse } = require('node-html-parser');
const { NAUKRI_BASE } = require('../config');
const { resolve } = require('../answers');

const id = 'naukri';
const name = 'Naukri';
const AGE = { day: 1, week: 7, month: 30 };
const MAX_PAGES = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const plain = (html) => clean(parse(`<div>${String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|li|div)>/gi, ' $&')}</div>`).text);

class RateLimited extends Error { constructor(m) { super(m); this.name = 'RateLimited'; } }

// All page selectors in one place, so a Naukri layout change is a one-line fix.
const SEL = {
  applyBtn: '#apply-button, button.apply-button:not(.company-site-button)',
  companySite: '#company-site-button, button.company-site-button',
  loginToApply: '#login-apply-button, #reg-apply-button, button:has-text("Login to apply"), button:has-text("Register to apply")',
  alreadyApplied: '#already-applied, .already-applied',
  success: '.apply-message, .apply-status-header, [class*="applied-successfully"]',
  drawer: '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"]',
  botMsg: '.botMsg',
  radio: '.ssrc__radio-btn-container',
  checkbox: '.mcc__checkbox, input[type="checkbox"]',
  chip: '.chatbot_Chip',
  textInput: '[contenteditable="true"], .chatbot_InputContainer input, .chatbot_InputContainer textarea',
  send: '.sendMsg, .send:not(.disabled)',
  close: '.crossIcon, .chatBot-ic-cross, [class*="chatbot_Drawer"] [class*="cross"]',
  blocked: 'text=/Access Denied|unusual activity|verify you are human/i',
};
const SUCCESS_TEXT = /successfully applied|applied successfully|application (has been )?(sent|submitted)/i;

// ---------- URLs ----------
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const jobUrl = (job) => (typeof job === 'object' && job.url ? job.url : `${NAUKRI_BASE}/job-listings-${job}`);

function searchUrl(keyword, location, datePosted, pageNo = 1) {
  const remote = /^remote$|work from home|wfh/i.test(location);
  const path = remote ? `${slug(keyword)}-jobs` : `${slug(keyword)}-jobs-in-${slug(location)}`;
  const u = new URL(`${NAUKRI_BASE}/${path}${pageNo > 1 ? `-${pageNo}` : ''}`);
  u.searchParams.set('k', keyword);
  if (remote) u.searchParams.set('wfhType', '2'); else u.searchParams.set('l', location);
  u.searchParams.set('jobAge', String(AGE[datePosted] || AGE.week));
  return u.toString();
}

// ---------- Parsing ----------
function placeholder(j, type) { return clean((j.placeholders || []).find((p) => p.type === type)?.label); }

function parseApi(json) {
  const list = Array.isArray(json?.jobDetails) ? json.jobDetails : [];
  const out = [];
  for (const j of list) {
    const jobId = String(j.jobId || '').match(/^\d{6,20}$/)?.[0];
    const title = clean(j.title);
    if (!jobId || !title) continue;
    const href = String(j.jdURL || '');
    const url = /^\/job-listings-[\w-]+$/.test(href) ? `${NAUKRI_BASE}${href}` : jobUrl(jobId);
    const skills = clean(j.tagsAndSkills).split(',').map(clean).filter(Boolean);
    out.push({
      portalJobId: jobId,
      title,
      company: clean(j.companyName),
      location: placeholder(j, 'location'),
      experience: placeholder(j, 'experience'),
      salary: placeholder(j, 'salary'),
      postedAt: Number.isFinite(j.createdDate) ? new Date(j.createdDate).toISOString() : null,
      url,
      description: [plain(j.jobDescription), skills.length ? `Skills: ${skills.join(', ')}` : ''].filter(Boolean).join('\n').slice(0, 12000),
    });
  }
  return out;
}

// Fallback: read the job cards rendered on the search page
function parseCards(html) {
  const root = parse(html);
  const out = [];
  for (const card of root.querySelectorAll('[data-job-id]')) {
    const jobId = (card.getAttribute('data-job-id') || '').match(/^\d{6,20}$/)?.[0];
    const a = card.querySelector('a.title');
    const title = clean(a?.text);
    if (!jobId || !title) continue;
    let url = a.getAttribute('href') || '';
    try { url = new URL(url, NAUKRI_BASE).toString(); } catch { url = ''; }
    if (!url.startsWith(NAUKRI_BASE)) url = jobUrl(jobId);
    const skills = card.querySelectorAll('.tags-gt li, ul.tags li').map((li) => clean(li.text)).filter(Boolean);
    out.push({
      portalJobId: jobId, title,
      company: clean(card.querySelector('.comp-name')?.text),
      location: clean(card.querySelector('.locWdth, .loc-wrap, .location')?.text),
      experience: clean(card.querySelector('.expwdth, .exp-wrap')?.text),
      salary: clean(card.querySelector('.sal-wrap, .salary')?.text),
      postedAt: null, url,
      description: [clean(card.querySelector('.job-desc')?.text), skills.length ? `Skills: ${skills.join(', ')}` : ''].filter(Boolean).join('\n'),
    });
  }
  return out;
}

// ---------- Search ----------
async function search({ keyword, location, settings, withBrowser }) {
  if (!withBrowser) throw new Error('Naukri search needs the browser');
  const max = settings.maxResultsPerSearch;
  return withBrowser(async (page) => {
    const seen = new Map();
    for (let p = 1; seen.size < max && p <= MAX_PAGES; p++) {
      const apiResp = page.waitForResponse((r) => /\/jobapi\/v\d+\/search/.test(r.url()), { timeout: 20000 }).catch(() => null);
      const main = await page.goto(searchUrl(keyword, location, settings.datePosted, p), { waitUntil: 'domcontentloaded', timeout: 45000 });
      if (main && [403, 429].includes(main.status())) throw new RateLimited(`Naukri is blocking requests (${main.status()})`);
      const resp = await apiResp;
      let list = [];
      if (resp && resp.ok()) list = parseApi(await resp.json().catch(() => null));
      if (!list.length) {
        await page.locator('[data-job-id]').first().waitFor({ timeout: 5000 }).catch(() => {});
        list = parseCards(await page.content());
      }
      if (!list.length) {
        if (await page.locator(SEL.blocked).first().isVisible().catch(() => false)) throw new RateLimited('Naukri asked to verify you are human. Open Naukri in the browser window, then try again later.');
        break;
      }
      const before = seen.size;
      for (const j of list) if (!seen.has(j.portalJobId)) seen.set(j.portalJobId, j);
      if (seen.size === before) break; // the same page again: no more results
      await sleep(rand(2000, 4500));
    }
    return [...seen.values()].slice(0, max);
  });
}

// Search results already carry the description and skills; no extra request per job
async function fetchDetails() { return {}; }

// ---------- Login ----------
const loginUrl = () => `${NAUKRI_BASE}/nlogin/login`;

async function checkLogin(page) {
  await page.goto(`${NAUKRI_BASE}/mnjuser/profile`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  return !/\/nlogin|\/login/.test(page.url());
}

// ---------- Choosing an option without guessing ----------
const NOTICE = [
  [0, /immediate|15 days or less|0\s*-\s*15|less than 15/i],
  [15, /15 days or less|0\s*-\s*15|less than 15/i],
  [30, /^1 month|30 days|1 month/i],
  [60, /^2 months?|60 days/i],
  [90, /^3 months?|90 days/i],
  [Infinity, /more than 3 months|beyond 3 months|> ?3 months/i],
];

function pickOption(question, answer, options, ctx) {
  const opts = options.map(clean).filter(Boolean);
  const low = (s) => s.toLowerCase();
  // Notice period options are buckets ("15 Days or less", "1 Month", ...)
  if (/notice period/i.test(question) && ctx.answers.noticePeriodDays !== null && ctx.answers.noticePeriodDays !== undefined) {
    const d = ctx.answers.noticePeriodDays;
    for (const [limit, re] of NOTICE) {
      if (d > limit) continue;
      const hit = opts.find((o) => re.test(o));
      if (hit) return hit;
    }
  }
  if (answer === null || answer === undefined) return null;
  const a = low(String(answer));
  const exact = opts.find((o) => low(o) === a) || opts.find((o) => low(o).startsWith(`${a} `) || low(o).startsWith(a));
  if (exact) return exact;
  // Numeric answer and range options ("0-2 Years", "5+ years"): pick the range that contains it
  const n = Number(answer);
  if (Number.isFinite(n)) {
    for (const o of opts) {
      const r = o.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)/i);
      if (r && n >= Number(r[1]) && n <= Number(r[2])) return o;
      const plus = o.match(/(\d+(?:\.\d+)?)\s*\+|more than\s*(\d+(?:\.\d+)?)|above\s*(\d+(?:\.\d+)?)/i);
      if (plus) { const lim = Number(plus[1] ?? plus[2] ?? plus[3]); if (plus[1] ? n >= lim : n > lim) return o; }
    }
  }
  return null;
}

// ---------- Apply ----------
async function visible(loc, timeout = 500) { return loc.first().isVisible({ timeout }).catch(() => false); }

async function snap(page, job) {
  try {
    const { PATHS } = require('../config');
    await page.screenshot({ path: require('node:path').join(PATHS.screenshots, `${id}-${job.portalJobId}-${Date.now()}.png`) });
  } catch { /* screenshots are best-effort */ }
}

async function succeeded(page) {
  if (/\/myapply\/|saveApply/i.test(page.url())) return true;
  if (await visible(page.locator(SEL.success).filter({ hasText: /applied|success/i }))) return true;
  return visible(page.getByText(SUCCESS_TEXT));
}

async function closeDrawer(page) {
  const x = page.locator(SEL.close).first();
  if (await visible(x)) await x.click().catch(() => {});
  else await page.keyboard.press('Escape').catch(() => {});
}

async function lastQuestion(drawer) {
  const msgs = await drawer.locator(SEL.botMsg).allInnerTexts().catch(() => []);
  return { count: msgs.length, text: clean(msgs.at(-1) || '') };
}

// Answers one chatbot question. Returns null on success, or the question text when it cannot be answered.
async function answerQuestion(page, drawer, question, ctx) {
  const numeric = /years|number|ctc|salary|lakh|lpa|days|how many/i.test(question);

  const radios = drawer.locator(SEL.radio);
  if (await radios.count()) {
    const labels = (await radios.allInnerTexts()).map(clean);
    const pick = pickOption(question, resolve(question, ctx), labels, ctx);
    if (!pick) return question;
    await radios.nth(labels.indexOf(pick)).locator('label, input').first().click();
    await drawer.locator(SEL.send).first().click();
    return null;
  }

  const chips = drawer.locator(SEL.chip);
  if (await chips.count()) {
    const labels = (await chips.allInnerTexts()).map(clean);
    const pick = pickOption(question, resolve(question, ctx), labels.filter((l) => !/^skip/i.test(l)), ctx);
    if (!pick) return question;
    await chips.nth(labels.indexOf(pick)).click();
    return null;
  }

  // Multi-select checkboxes need a judgement call: always left to the user
  if (await drawer.locator(SEL.checkbox).count()) return question;

  const input = drawer.locator(SEL.textInput).first();
  if (await input.count()) {
    let a = resolve(question, ctx, { numeric });
    if (a !== null && numeric && !/^\d+(\.\d+)?$/.test(a)) a = null;
    if (a === null) return question;
    await input.fill(String(a));
    await drawer.locator(SEL.send).first().click();
    return null;
  }
  return question;
}

async function apply(page, job, ctx) {
  await page.goto(jobUrl(job), { waitUntil: 'domcontentloaded', timeout: 45000 });
  if (/\/nlogin/.test(page.url())) return { status: 'login_required', message: 'Naukri sign-in required' };
  await sleep(rand(1500, 3000));

  if (await visible(page.locator(SEL.alreadyApplied), 1500)) return { status: 'already_applied', message: 'Already applied' };
  if (await visible(page.locator(SEL.loginToApply))) return { status: 'login_required', message: 'Naukri sign-in required' };
  const applyBtn = page.locator(SEL.applyBtn).filter({ hasText: /^\s*apply\s*$/i }).first();
  if (!(await applyBtn.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false))) {
    if (await visible(page.locator(SEL.companySite))) return { status: 'external', message: 'Apply on the company website' };
    await snap(page, job);
    return { status: 'failed', message: 'Apply button not found' };
  }
  await applyBtn.click();

  const drawer = page.locator(SEL.drawer).first();
  for (let round = 0; round < 20; round++) {
    await sleep(rand(900, 1600));
    if (await succeeded(page)) return { status: 'applied', message: 'Application submitted' };
    if (!(await visible(drawer, 1500))) {
      if (round >= 6) break;
      continue;
    }
    const q = await lastQuestion(drawer);
    if (!q.text) continue;
    const missing = await answerQuestion(page, drawer, q.text, ctx);
    if (missing) {
      await closeDrawer(page);
      return { status: 'needs_attention', questions: [missing], message: 'Naukri asked a question that needs your answer' };
    }
    // Wait for the next question or the confirmation
    for (let w = 0; w < 20; w++) {
      await sleep(500);
      if (await succeeded(page)) return { status: 'applied', message: 'Application submitted' };
      const now = await lastQuestion(drawer);
      if (now.count > q.count || now.text !== q.text) break;
    }
  }
  if (await succeeded(page)) return { status: 'applied', message: 'Application submitted' };
  await snap(page, job);
  await closeDrawer(page);
  return { status: 'failed', message: 'No confirmation shown after applying' };
}

module.exports = { id, name, search, fetchDetails, parseApi, parseCards, searchUrl, pickOption, loginUrl, checkLogin, apply, jobUrl, RateLimited, SEL };
