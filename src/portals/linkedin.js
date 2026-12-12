'use strict';
// LinkedIn adapter.
// - Search: LinkedIn's public (signed-out) job listings. The user's account is not used for searching.
// - Apply: the "Easy Apply" form in the user's signed-in browser, filled from their answers. Stops on any unknown question.
const { parse } = require('node-html-parser');
const { LINKEDIN_BASE } = require('../config');
const { resolve } = require('../answers');

const id = 'linkedin';
const name = 'LinkedIn';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TPR = { day: 'r86400', week: 'r604800', month: 'r2592000' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const text = (el) => (el ? el.text.replace(/\s+/g, ' ').trim() : '');

const jobUrl = (jobId) => `${LINKEDIN_BASE}/jobs/view/${jobId}/`;

class RateLimited extends Error { constructor(m) { super(m); this.name = 'RateLimited'; } }

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }, redirect: 'follow' });
  if (res.status === 429 || res.status === 999) throw new RateLimited(`LinkedIn is rate limiting requests (${res.status})`);
  if (!res.ok) throw new Error(`LinkedIn ${res.status}`);
  return res.text();
}

function parseSearch(html) {
  const root = parse(html);
  const out = [];
  for (const card of root.querySelectorAll('li')) {
    const urn = card.querySelector('[data-entity-urn]')?.getAttribute('data-entity-urn') || '';
    const link = card.querySelector('a.base-card__full-link, a[href*="/jobs/view/"]')?.getAttribute('href') || '';
    const jobId = (urn.match(/jobPosting:(\d+)/) || link.match(/(\d{6,})(?:[/?]|$)/) || [])[1];
    const title = text(card.querySelector('.base-search-card__title, h3'));
    if (!jobId || !title) continue;
    out.push({
      portalJobId: jobId,
      title,
      company: text(card.querySelector('.base-search-card__subtitle, h4')),
      location: text(card.querySelector('.job-search-card__location')),
      postedAt: card.querySelector('time')?.getAttribute('datetime') || null,
      url: jobUrl(jobId),
    });
  }
  return out;
}

async function search({ keyword, location, settings }) {
  const lset = settings.portals.linkedin;
  const loc = location.includes(',') ? location : `${location}, India`;
  const results = [];
  for (let start = 0; results.length < settings.maxResultsPerSearch && start < 100; start += 25) {
    const u = new URL(`${LINKEDIN_BASE}/jobs-guest/jobs/api/seeMoreJobPostings/search`);
    u.searchParams.set('keywords', keyword);
    u.searchParams.set('location', loc);
    u.searchParams.set('f_TPR', TPR[settings.datePosted] || TPR.week);
    if (lset.easyApplyOnly) u.searchParams.set('f_AL', 'true');
    u.searchParams.set('start', String(start));
    const page = parseSearch(await get(u.toString()));
    if (!page.length) break;
    results.push(...page);
    await sleep(rand(1500, 3500));
  }
  return results.slice(0, settings.maxResultsPerSearch);
}

async function fetchDetails(job) {
  const html = await get(`${LINKEDIN_BASE}/jobs-guest/jobs/api/jobPosting/${job.portalJobId}`);
  const root = parse(html);
  const desc = root.querySelector('.show-more-less-html__markup, .description__text');
  const criteria = root.querySelectorAll('.description__job-criteria-text').map(text);
  return { description: text(desc).slice(0, 12000), seniority: criteria[0] || '', employmentType: criteria[1] || '' };
}

// ---------- Login ----------
const loginUrl = () => `${LINKEDIN_BASE}/login`;

async function checkLogin(page) {
  await page.goto(`${LINKEDIN_BASE}/feed/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  return !/\/(login|authwall|checkpoint|uas\/login)/.test(page.url());
}

// ---------- Easy Apply ----------
async function labelFor(page, el) {
  return el.evaluate((node) => {
    const byFor = node.id && document.querySelector(`label[for="${CSS.escape(node.id)}"]`);
    const fs = node.closest('fieldset');
    const legend = fs && fs.querySelector('legend');
    const t = (byFor && byFor.innerText) || node.getAttribute('aria-label') || (legend && legend.innerText) || node.closest('label')?.innerText || node.placeholder || '';
    return t.replace(/\s+/g, ' ').trim();
  });
}

async function isRequired(el) {
  return el.evaluate((n) => n.required || n.getAttribute('aria-required') === 'true'
    || !!n.closest('[data-test-form-element]')?.querySelector('[class*="required"], .fb-dash-form-element__label-title--is-required'));
}

// Fill every empty field in the current step. Returns the questions that could not be answered.
async function fillStep(page, dialog, ctx) {
  const unanswered = [];

  // Text / number / textarea
  for (const el of await dialog.locator('input[type="text"], input[type="tel"], input[type="number"], input:not([type]), textarea').all()) {
    if (!(await el.isVisible()) || (await el.inputValue())) continue;
    const q = await labelFor(page, el);
    const numeric = (await el.getAttribute('type')) === 'number' || /years|number|ctc|salary|days/i.test(q);
    let a = resolve(q, ctx, { numeric });
    if (a !== null && numeric && !/^\d+(\.\d+)?$/.test(a)) a = null;
    if (a === null) { if (await isRequired(el)) unanswered.push(q); continue; }
    await el.fill(a);
    // City fields show a suggestion list
    if (/city|location/i.test(q)) {
      const opt = page.locator('[role="listbox"] [role="option"]').first();
      if (await opt.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await opt.click();
    }
  }

  // Dropdowns
  for (const sel of await dialog.locator('select').all()) {
    if (!(await sel.isVisible())) continue;
    const cur = await sel.evaluate((s) => (s.selectedIndex > 0 ? s.options[s.selectedIndex].text : ''));
    if (cur && !/select an option/i.test(cur)) continue;
    const q = await labelFor(page, sel);
    const a = resolve(q, ctx);
    const opts = await sel.evaluate((s) => [...s.options].map((o) => o.text.trim()));
    const pick = a && opts.find((o) => o.toLowerCase() === a.toLowerCase()) || (a && opts.find((o) => o.toLowerCase().startsWith(a.toLowerCase())));
    if (!pick) { unanswered.push(q); continue; }
    await sel.selectOption({ label: pick });
  }

  // Radio groups (Yes/No etc.)
  for (const fs of await dialog.locator('fieldset').all()) {
    const radios = fs.locator('input[type="radio"]');
    if (!(await fs.isVisible()) || !(await radios.count()) || (await fs.locator('input[type="radio"]:checked').count())) continue;
    const legend = (await fs.locator('legend').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    const q = legend || (await fs.innerText()).split('\n')[0].trim();
    const a = resolve(q, ctx);
    const target = a && fs.locator('label').filter({ hasText: new RegExp(`^\\s*${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i') }).first();
    if (!target || !(await target.count())) { unanswered.push(q); continue; }
    await target.click();
  }

  // Resume: upload the CV if an upload is requested and no resume is selected yet
  const file = dialog.locator('input[type="file"]').first();
  if (ctx.cvPath && (await file.count())) {
    const chosen = await dialog.locator('input[type="radio"][name*="resume" i]:checked, [class*="resume"][class*="selected"]').count();
    if (!chosen) await file.setInputFiles(ctx.cvPath).catch(() => {});
  }

  // Required consent checkboxes (e.g. "I agree") are never ticked automatically
  for (const cb of await dialog.locator('input[type="checkbox"]').all()) {
    if ((await cb.isVisible()) && !(await cb.isChecked()) && (await isRequired(cb))) unanswered.push(await labelFor(page, cb));
  }
  return [...new Set(unanswered.filter(Boolean))];
}

// On failure, save a screenshot (locally only) to help diagnose what happened
async function snap(page, job) {
  try {
    const { PATHS } = require('../config');
    await page.screenshot({ path: require('node:path').join(PATHS.screenshots, `${id}-${job.portalJobId}-${Date.now()}.png`) });
  } catch { /* screenshots are best-effort */ }
}

async function visible(loc) { return loc.isVisible({ timeout: 500 }).catch(() => false); }

async function discard(page) {
  await page.keyboard.press('Escape').catch(() => {});
  const d = page.locator('button[data-control-name="discard_application_confirm_btn"], button:has-text("Discard")').first();
  if (await visible(d)) await d.click().catch(() => {});
}

async function apply(page, job, ctx) {
  await page.goto(jobUrl(job.portalJobId), { waitUntil: 'domcontentloaded', timeout: 45000 });
  if (/\/(login|authwall|checkpoint)/.test(page.url())) return { status: 'login_required', message: 'LinkedIn sign-in required' };
  await sleep(rand(1500, 3000));

  if (await visible(page.locator('.artdeco-inline-feedback__message:has-text("Applied"), .post-apply-timeline'))) {
    return { status: 'already_applied', message: 'Already applied' };
  }
  const easy = page.locator('button.jobs-apply-button[aria-label*="Easy Apply"], button[aria-label^="Easy Apply"]').first();
  if (!(await easy.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false))) {
    return { status: 'external', message: 'No Easy Apply; apply on the company website' };
  }
  await easy.click();
  const dialog = page.locator('[role="dialog"]').filter({ has: page.locator('button') }).first();
  await dialog.waitFor({ timeout: 10000 });

  for (let step = 0; step < 15; step++) {
    await sleep(rand(800, 1800));
    const missing = await fillStep(page, dialog, ctx);
    if (missing.length) { await discard(page); return { status: 'needs_attention', questions: missing, message: 'Some questions need your answer' }; }

    const submit = dialog.locator('button[aria-label="Submit application"]').filter({ visible: true }).first();
    if (await visible(submit)) {
      const follow = dialog.locator('input[type="checkbox"][id*="follow-company"]');
      if ((await follow.count()) && (await follow.isChecked())) await follow.uncheck({ force: true }).catch(() => {});
      await submit.click();
      const done = page.getByText(/application (was )?sent/i).filter({ visible: true }).first();
      if (await done.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)) {
        await page.keyboard.press('Escape').catch(() => {});
        return { status: 'applied', message: 'Application submitted' };
      }
      await snap(page, job);
      return { status: 'failed', message: 'No confirmation shown after submitting' };
    }

    const next = dialog.locator('button[aria-label="Review your application"], button[aria-label="Continue to next step"]').filter({ visible: true }).first();
    if (!(await visible(next))) { await discard(page); return { status: 'failed', message: 'Could not find the next button in the form' }; }
    await next.click();
    await sleep(rand(700, 1400));
    const errs = dialog.locator('.artdeco-inline-feedback--error');
    if (await errs.count() && await visible(errs.first())) {
      const msgs = await errs.allInnerTexts();
      await discard(page);
      return { status: 'needs_attention', questions: msgs.map((m) => m.trim()).filter(Boolean), message: 'The form rejected some answers' };
    }
  }
  await discard(page);
  return { status: 'failed', message: 'The form had too many steps' };
}

module.exports = { id, name, search, fetchDetails, parseSearch, loginUrl, checkLogin, apply, jobUrl, RateLimited };
