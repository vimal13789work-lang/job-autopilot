'use strict';
// Job tracker extras: search, sort, CSV, company history, course suggestions, getting started, and the pages in a browser.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { createServer } = require('../scripts/serve-web');

const ROOT = path.join(__dirname, '..');
const imp = (p) => import(path.join(ROOT, 'web/js', p));

const JOBS = [
  { id: 'a', title: '.NET Developer', company: 'Acme Technologies Pvt Ltd', location: 'Noida', score: 80, status: 'applied', foundAt: '2026-12-01T10:00:00Z', appliedAt: '2026-12-02T10:00:00Z', matched: ['C#'], missing: ['Kubernetes'] },
  { id: 'b', title: 'Azure Engineer', company: 'ACME technologies', location: 'Delhi', score: 60, status: 'new', foundAt: '2026-12-05T10:00:00Z', matched: ['Azure'], missing: ['Docker'] },
  { id: 'c', title: 'Node.js Developer', company: 'Beta', location: 'Gurugram', score: 70, status: 'shortlisted', foundAt: '2026-12-03T10:00:00Z', notes: '=cmd|calc' },
];

test('search, sort, CSV, company history and summaries', async () => {
  const T = await imp('core/tracker.js');
  assert.deepStrictEqual(T.searchJobs(JOBS, 'noida').map((j) => j.id), ['a']);
  assert.deepStrictEqual(T.searchJobs(JOBS, 'developer kubernetes').map((j) => j.id), ['a']);
  assert.strictEqual(T.searchJobs(JOBS, '').length, 3);
  assert.deepStrictEqual(T.sortJobs(JOBS, 'score').map((j) => j.id), ['a', 'c', 'b']);
  assert.deepStrictEqual(T.sortJobs(JOBS, 'newest').map((j) => j.id), ['b', 'c', 'a']);
  assert.deepStrictEqual(T.sortJobs(JOBS, 'oldest').map((j) => j.id), ['a', 'c', 'b']);
  assert.deepStrictEqual(T.sortJobs(JOBS, 'company').map((j) => j.id), ['b', 'a', 'c']);

  const csv = T.jobsCsv(JOBS, { applied: 'Applied' }).split('\n');
  assert.strictEqual(csv[0], 'Title,Company,Location,Status,Match %,Found,Applied,Interview,Followed up,Salary,Link,Notes');
  assert.match(csv[1], /^\.NET Developer,Acme Technologies Pvt Ltd,Noida,Applied,80,2026-12-01,2026-12-02,/);
  assert.ok(csv[3].endsWith(",'=cmd|calc"), 'formula injection is neutralised');
  assert.strictEqual(T.csvCell('a,"b"'), '"a,""b"""');

  assert.deepStrictEqual(T.companyHistory(JOBS, JOBS[1]).map((j) => j.id), ['a'], 'company names match despite Pvt Ltd and case');
  assert.deepStrictEqual(T.companyHistory(JOBS, JOBS[0]), [], 'jobs not applied to do not count');
  assert.match(T.jobSummary(JOBS[0]), /\.NET Developer — Acme[\s\S]*Match with my CV: 80%/);
});

test('course suggestions per missing skill, getting started, upcoming week', async () => {
  const T = await imp('core/tracker.js');
  const { COURSES } = await imp('data/courses.js');
  const s = T.coursesForSkills(['Kubernetes', 'AWS', 'Banking'], COURSES);
  assert.strictEqual(s[0].course.cost, 'free');
  assert.ok(s[0].course.skills.includes('Kubernetes') && s[0].course.format !== 'exam');
  assert.ok(s[1].course.skills.includes('AWS'));
  assert.strictEqual(s[2].course, null);

  const steps = T.setupSteps({ profile: { skills: [] }, settings: { keywords: ['x'], locations: ['Delhi'] }, jobs: {}, learning: { courses: {} } });
  assert.deepStrictEqual(steps.map((x) => x.done), [true, true, false, false, false, false]);
  assert.ok(T.setupSteps({ jobs: { a: JOBS[0] }, settings: {}, learning: {} }, { providersReady: true }).find((x) => x.id === 'apply').done);

  const now = Date.parse('2026-12-13T12:00:00Z');
  const items = [{ at: '2026-12-14T10:00:00Z' }, { at: '2026-12-25T10:00:00Z' }, { at: '2026-12-10T10:00:00Z' }];
  assert.strictEqual(T.upcomingWeek(items, now).length, 1);
});

test('jobs page, job detail and home extras in the browser', async () => {
  const srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const browser = await require('playwright').chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 800 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('text=Getting started');
    assert.match(await page.locator('.setup').innerText(), /Upload your CV/);

    await page.evaluate((jobs) => {
      const s = window.__ja.state;
      s.profile = { name: 'Asha Rao', skills: ['C#', '.NET', 'Azure'], titles: ['.NET Developer'], suggestedKeywords: ['.NET Developer'] };
      for (const j of jobs) s.jobs[j.id] = { ...j };
      s.learning.interviews = [{ id: 'i1', company: 'Gamma', role: 'Dev', at: new Date(Date.now() + 2 * 86400000).toISOString() }];
    }, JOBS);
    await page.goto(`${base}#jobs/all`);
    await page.waitForSelector('.job');

    // Search and sort
    await page.fill('input[aria-label="Search jobs"]', 'gurugram');
    assert.deepStrictEqual(await page.locator('.job h3').allInnerTexts(), ['Node.js Developer']);
    await page.fill('input[aria-label="Search jobs"]', '');
    await page.selectOption('select[aria-label="Sort jobs"]', 'company');
    assert.deepStrictEqual(await page.locator('.job h3').allInnerTexts(), ['Azure Engineer', '.NET Developer', 'Node.js Developer']);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download tracker (CSV)")')]);
    assert.match(dl.suggestedFilename(), /^job-tracker-\d{4}-\d{2}-\d{2}\.csv$/);

    // Job detail: other applications at the same company, courses for the missing skill, start one
    await page.goto(`${base}#job/b`);
    await page.waitForSelector('text=Close the gaps for this job');
    assert.match(await page.locator('#view').innerText(), /1 other application\(s\) at ACME technologies: \.NET Developer \(Applied\)/);
    assert.match(await page.locator('#view').innerText(), /Docker[\s:]*Docker: Get started/);
    await page.locator('.card', { hasText: 'Close the gaps' }).locator('button:has-text("Start")').first().click();
    assert.strictEqual(await page.evaluate(() => window.__ja.state.learning.courses['docker-get-started'].status), 'started');

    // In-page updates keep the scroll position
    await page.goto(`${base}#hub`);
    await page.waitForSelector('.course');
    await page.evaluate(() => window.scrollTo(0, 1500));
    await page.waitForTimeout(100);
    const y = await page.evaluate(() => window.scrollY);
    assert.ok(y > 500);
    await page.click('[role=tab]:has-text("Interview prep")');
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.locator('.qa li input[type=checkbox]').first().check();
    assert.ok((await page.evaluate(() => window.scrollY)) > 300, 'ticking a question does not jump to the top');

    // Home: interviews this week, learning widget, getting started can be hidden
    await page.goto(base);
    await page.locator('#view').getByText('Interviews this week').waitFor();
    assert.match(await page.locator('#view').innerText(), /Interviews this week[\s\S]*Gamma[\s\S]*Learning[\s\S]*In progress: Docker: Get started/);
    await page.locator('.card', { hasText: 'Getting started' }).locator('button:has-text("Hide")').click();
    assert.strictEqual(await page.locator('text=Getting started').count(), 0);

    // Offline notice
    await ctx.setOffline(true);
    await page.waitForSelector('.offline:not([hidden])');
    await ctx.setOffline(false);
    await page.waitForSelector('.offline', { state: 'hidden' });
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
