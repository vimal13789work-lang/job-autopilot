'use strict';
// Skill Hub extras: pure logic and the new features in a real browser.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { createServer } = require('../scripts/serve-web');

const ROOT = path.join(__dirname, '..');
const imp = (p) => import(path.join(ROOT, 'web/js', p));
const NOW = new Date(2026, 11, 13, 20, 0).getTime(); // Sunday 13 Dec 2026, 8 pm

test('course filters, sorting, custom courses, estimates and compare', async () => {
  const H = await imp('core/hub.js');
  const { COURSES } = await imp('data/courses.js');
  const L = { saved: { 'k8s-basics': true }, hidden: { 'cka': true }, courses: { 'fcc-csharp': { status: 'done' } }, ratings: { 'sqlbolt': 5, 'mdn-js': 3 } };

  assert.ok(H.courseFilter(COURSES, { skill: 'Kubernetes' }, L).every((c) => c.skills.includes('Kubernetes')));
  assert.ok(!H.courseFilter(COURSES, {}, L).some((c) => c.id === 'cka'), 'hidden courses are left out');
  assert.ok(H.courseFilter(COURSES, { showHidden: true }, L).some((c) => c.id === 'cka'));
  assert.deepStrictEqual(H.courseFilter(COURSES, { savedOnly: true }, L).map((c) => c.id), ['k8s-basics']);
  assert.ok(!H.courseFilter(COURSES, { hideDone: true }, L).some((c) => c.id === 'fcc-csharp'));
  assert.ok(H.courseFilter(COURSES, { duration: 'short' }, L).every((c) => c.hours > 0 && c.hours <= 5));
  assert.ok(H.courseFilter(COURSES, { duration: 'long' }, L).every((c) => c.hours > 20));
  assert.ok(H.courseFilter(COURSES, { format: 'video' }, L).every((c) => c.format === 'video'));
  assert.ok(H.courseFilter(COURSES, { provider: 'Microsoft' }, L).every((c) => c.provider === 'Microsoft'));

  const short = H.sortCourses(COURSES, 'short');
  assert.ok(short[0].hours <= short[short.length - 1].hours);
  assert.strictEqual(H.sortCourses(COURSES, 'rating', L)[0].id, 'sqlbolt');
  assert.strictEqual(H.sortCourses(COURSES, 'free')[0].cost, 'free');
  assert.ok(H.providers(COURSES).includes('Microsoft Learn') && H.courseSkills(COURSES).includes('Docker'));

  const mine = H.makeCustomCourse({ title: ' My Udemy course ', url: 'https://www.udemy.com/course/x/', skills: ['Docker', 'Nope'], hours: '12' }, NOW);
  assert.strictEqual(mine.title, 'My Udemy course');
  assert.deepStrictEqual(mine.skills, ['Docker']);
  assert.ok(mine.id.startsWith('my-') && mine.custom);
  assert.throws(() => H.makeCustomCourse({ title: 'x', url: 'javascript:alert(1)', skills: ['Docker'] }), /https/);
  assert.throws(() => H.makeCustomCourse({ title: 'x', url: 'http://a.com', skills: ['Docker'] }), /https/);
  assert.throws(() => H.makeCustomCourse({ title: 'x', url: 'https://a.com', skills: [] }), /skill/);
  assert.throws(() => H.makeCustomCourse({ title: ' ', url: 'https://a.com', skills: ['Docker'] }), /name/);

  const est = H.finishEstimate({ hours: 10 }, { percent: 50, goalMinutes: 60, studyDays: 5 }, NOW);
  assert.strictEqual(est.minutesLeft, 300);
  assert.strictEqual(est.days, 7, '300 min at 60 min x 5 days a week = 1 week');
  assert.strictEqual(H.finishEstimate({ hours: 0 }, {}), null);
  assert.ok(H.targetStatus('2026-12-10', NOW).overdue);
  assert.ok(H.targetStatus('2026-12-15', NOW).soon);

  const rows = H.compareRows([COURSES[0], COURSES[1]], L);
  assert.strictEqual(rows[0][0], 'Provider');
  assert.strictEqual(rows[0].length, 3);
  assert.match(H.shareText(COURSES[0]), /https:\/\//);
});

test('study stats: streaks, week, heatmap, timer, achievements, reports', async () => {
  const H = await imp('core/hub.js');
  const { dayKey } = await imp('core/learning.js');
  const { COURSES } = await imp('data/courses.js');
  const d = (n) => dayKey(NOW - n * 86400000);
  const log = { [d(0)]: 30, [d(1)]: 30, [d(2)]: 30, [d(5)]: 10, [d(10)]: 30, [d(11)]: 30, [d(12)]: 30, [d(13)]: 30 };
  assert.strictEqual(H.longestStreak(log, 30), 4);
  assert.strictEqual(H.totalMinutes(log), 220);
  assert.strictEqual(H.daysStudied(log), 8);
  const wk = H.weekSummary(log, { goalMinutes: 30, studyDays: [1, 2, 3, 4, 5] }, NOW); // Mon 7 – Sun 13 Dec
  assert.strictEqual(wk.goal, 150);
  assert.strictEqual(wk.minutes, 30 + 30 + 30 + 10);
  const hm = H.heatmap(log, 30, 30, NOW);
  assert.strictEqual(hm.length, 30);
  assert.strictEqual(hm[29].level, 3);
  assert.strictEqual(hm[24].level, 1);
  assert.strictEqual(H.timerMinutes(new Date(NOW - 25 * 60000).toISOString(), NOW), 25);
  assert.strictEqual(H.timerMinutes(new Date(NOW - 20 * 3600000).toISOString(), NOW), 720, 'capped at 12 hours');
  assert.deepStrictEqual(H.addCourseMinutes({ a: 5 }, 'a', 10), { a: 15 });
  assert.deepStrictEqual(H.addCourseMinutes({}, '', 10), {});

  const L = { courses: { 'fcc-csharp': { status: 'done', at: '2026-12-02T10:00:00Z' } }, log, goalMinutes: 30, certs: [{ title: 'AZ-900', date: '2026-12' }], practised: {}, journal: {}, learnedLog: [{ skill: 'C#' }],
    progress: { 'fcc-csharp': 100 }, courseMinutes: { 'fcc-csharp': 90 }, ratings: { 'fcc-csharp': 4 }, saved: {}, targets: {} };
  const got = Object.fromEntries(H.achievements(L, NOW).map((a) => [a.id, a.got]));
  assert.ok(got['first-step'] && got.finisher && got['streak-3'] && got.certified && got['new-skill']);
  assert.ok(!got['streak-7'] && !got['hours-10'] && !got['five-courses']);

  const csv = H.learningCsv(COURSES, L);
  assert.match(csv.split('\n')[1], /^Foundational C# with Microsoft,freeCodeCamp \+ Microsoft,done,100,90,4,,https/);
  assert.strictEqual(H.learningCsv([{ id: 'x', title: '=HYPERLINK("bad")', provider: 'p', url: 'https://a' }], { courses: { x: { status: 'started' } } }).split('\n')[1].split(',')[0], '"\'=HYPERLINK(""bad"")"', 'formula injection is neutralised');
  const rep = H.monthlyReport(L, COURSES, NOW);
  assert.match(rep, /December 2026/);
  assert.match(rep, /Foundational C# with Microsoft/);
  assert.match(rep, /AZ-900/);

  assert.strictEqual(H.certStatus({ expires: '2026-11' }, NOW), 'expired');
  assert.strictEqual(H.certStatus({ expires: '2027-01' }, NOW), 'soon');
  assert.strictEqual(H.certStatus({ expires: '2028-01' }, NOW), 'valid');
  assert.match(H.certsForLinkedIn([{ title: 'CKA', issuer: 'CNCF', date: '2026-10', credentialId: 'LF-1', url: 'https://x' }]), /Name: CKA\nIssuing organization: CNCF\nIssue date: 2026-10\nCredential ID: LF-1\nCredential URL: https:\/\/x/);
});

test('paths: pinned and role order, known steps, ETA; reminders only on study days', async () => {
  const H = await imp('core/hub.js');
  const Lr = await imp('core/learning.js');
  const { PATHS } = await imp('data/paths.js');
  const { COURSES } = await imp('data/courses.js');
  const byId = Object.fromEntries(COURSES.map((c) => [c.id, c]));
  const ranked = Lr.rankPaths(PATHS, { profileSkills: [], gaps: [] });
  assert.strictEqual(H.arrangePaths(ranked, { pinned: 'qa' })[0].id, 'qa');
  assert.strictEqual(H.arrangePaths(ranked, { titles: ['Data Analyst'] })[0].id, 'data-analyst', 'equal scores: role match first');
  const dev = PATHS.find((p) => p.id === 'devops');
  const pr = Lr.pathProgress(dev, { courseById: byId, known: [0, 1] });
  assert.deepStrictEqual(pr.steps.slice(0, 2).map((s) => s.state), ['known', 'known']);
  assert.strictEqual(pr.finished, 2);
  assert.strictEqual(pr.next.title, 'Kubernetes basics');
  assert.strictEqual(H.pathEta(10, { goalMinutes: 60, studyDays: 5 }), 2);
  assert.strictEqual(H.pathEta(0), 0);
  assert.ok(PATHS.every((p) => p.roles?.length));

  const base = { reminderAt: '19:30', goalMinutes: 30, log: {}, remindedOn: '' };
  assert.ok(Lr.reminderDue({ ...base, studyDays: [0] }, NOW), 'Sunday is a study day');
  assert.ok(!Lr.reminderDue({ ...base, studyDays: [1, 2, 3, 4, 5] }, NOW), 'no reminder on a rest day');
});

test('interview prep: search, practice, mock set, focus, STAR, countdowns, next action', async () => {
  const H = await imp('core/hub.js');
  const { INTERVIEW, GENERAL, ASK_THEM, HR_ROUND } = await imp('data/interview.js');
  assert.ok(ASK_THEM.length >= 5 && HR_ROUND.length >= 5 && GENERAL.length >= 4);
  const k = H.qKey('C#', INTERVIEW['C#'][0][0]);
  const stats = H.practiceStats(INTERVIEW, { [k]: '2026-12-13' });
  assert.deepStrictEqual(stats['C#'], { done: 1, total: INTERVIEW['C#'].length });
  const found = H.searchQuestions(INTERVIEW, 'deadlock');
  assert.ok(Object.keys(found).length >= 1 && Object.values(found).flat().every(([q, h]) => /deadlock/i.test(`${q} ${h}`)));
  assert.strictEqual(H.searchQuestions(INTERVIEW, 'kubernetes').Kubernetes.length, INTERVIEW.Kubernetes.length, 'skill name matches all its questions');
  assert.strictEqual(H.searchQuestions(INTERVIEW, ''), INTERVIEW);

  const set = H.mockSet(INTERVIEW, ['C#', 'SQL'], 5, { [k]: 'x' }, () => 0.5);
  assert.strictEqual(set.length, 5);
  assert.ok(set.every((x) => ['C#', 'SQL'].includes(x.skill)));
  assert.ok(!set.some((x) => x.q === INTERVIEW['C#'][0][0]), 'practised questions come last');
  assert.strictEqual(H.weakSkills(stats, ['C#', 'SQL'])[0].skill, 'SQL');
  assert.strictEqual(H.starText({ s: 'Prod outage', t: '', a: 'Rolled back', r: 'Fixed in 10 min' }), 'Situation: Prod outage\nAction: Rolled back\nResult: Fixed in 10 min');

  const iv = { id: 'a', company: 'Acme', at: new Date(NOW + 3 * 86400000).toISOString(), checks: { 0: true, 2: true } };
  assert.deepStrictEqual(H.interviewCountdown(iv, NOW), { days: 3, past: false, done: 2, total: H.PREP_CHECKLIST.length });
  const up = H.upcomingInterviews([iv], [{ id: 'j1', company: 'Beta', title: 'Dev', status: 'interview', interviewAt: new Date(NOW + 86400000).toISOString() }, { id: 'j2', status: 'applied', interviewAt: new Date(NOW).toISOString() }], NOW);
  assert.deepStrictEqual(up.map((x) => x.company), ['Beta', 'Acme']);

  assert.strictEqual(H.nextAction({ log: {}, goalMinutes: 30 }, { interviews: up, weak: [{ skill: 'SQL', left: 3 }] }, NOW).tab, 'interview');
  assert.match(H.nextAction({ log: {}, goalMinutes: 30 }, { startedCourses: [{ title: 'Docker' }] }, NOW).text, /Continue "Docker"\. 30 minutes left/);
  assert.match(H.nextAction({ log: {}, goalMinutes: 30 }, { gapSkills: ['AWS'] }, NOW).text, /AWS/);
});

test('Skill Hub extras work in the browser and are remembered', async () => {
  const srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const browser = await require('playwright').chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dlg) => dlg.accept());
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(`${base}#hub`);
    await page.waitForSelector('.course');
    await page.evaluate(() => {
      const s = window.__ja.state;
      s.profile = { name: 'A', skills: ['.NET', 'C#'], titles: ['.NET Developer'], suggestedKeywords: [] };
      s.jobs = { a: { id: 'a', title: '.NET Developer', company: 'Y', score: 70, matched: ['C#'], missing: ['Kubernetes', 'Docker'], status: 'new', foundAt: new Date().toISOString() } };
    });
    await page.goto(`${base}#jobs`); await page.goto(`${base}#hub`);
    assert.match(await page.locator('.next-action').innerText(), /Next step:[\s\S]*(Kubernetes|Docker)/);

    // Save, rate, compare, hide and notes on course cards
    const first = page.locator('.course').first();
    const firstTitle = await first.locator('h3').innerText();
    await first.locator('button:has-text("☆ Save")').click();
    await page.locator('.course').first().locator('select[aria-label^="Rate"]').selectOption('4');
    await page.locator('.course').nth(0).locator('input[aria-label^="Compare"]').check();
    await page.locator('.course').nth(1).locator('input[aria-label^="Compare"]').check();
    await page.waitForSelector('table.compare');
    assert.match(await page.locator('table.compare').innerText(), /Provider[\s\S]*Your rating[\s\S]*★★★★/);

    // More filters: saved only, then sorting and reset
    await page.click('summary:has-text("More filters")');
    await page.check('label:has-text("Only my saved courses") input');
    assert.strictEqual(await page.locator('.course').count(), 1);
    assert.strictEqual(await page.locator('.course h3').first().innerText(), firstTitle);
    await page.uncheck('label:has-text("Only my saved courses") input');
    await page.selectOption('select[aria-label="Sort"]', 'short');
    await page.selectOption('select[aria-label="Duration"]', 'short');
    const metas = await page.locator('.course .meta').allInnerTexts();
    assert.ok(metas.length > 0 && metas.every((m) => { const h = Number((m.match(/~(\d+) h/) || [])[1]); return h > 0 && h <= 5; }));
    assert.match(await page.locator('p[aria-live]').innerText(), /Showing \d+ of \d+ courses/);

    // Filters are remembered after a reload
    await page.waitForTimeout(400);
    await page.reload(); await page.waitForSelector('.course');
    assert.strictEqual(await page.locator('select[aria-label="Duration"]').inputValue(), 'short');
    await page.click('summary:has-text("More filters")');
    await page.click('button:has-text("Reset filters")');
    assert.strictEqual(await page.locator('select[aria-label="Duration"]').inputValue(), 'all');

    // Hide a course
    const hideTitle = await page.locator('.course h3').nth(2).innerText();
    await page.locator('.course').nth(2).locator('button:has-text("Not for me")').click();
    assert.ok(!(await page.locator('.course h3').allInnerTexts()).includes(hideTitle));

    // Add your own course (https only)
    await page.click('summary:has-text("Add your own course")');
    await page.fill('input[aria-label="Your course name"]', 'My Docker playlist');
    await page.fill('input[aria-label="Your course link"]', 'javascript:alert(1)');
    await page.selectOption('select[aria-label="Your course skills"]', ['Docker']);
    await page.click('button:has-text("Add course")');
    await page.waitForSelector('#toast:has-text("https")');
    await page.fill('input[aria-label="Your course link"]', 'https://www.youtube.com/playlist?list=demo');
    await page.fill('input[aria-label="Your course hours"]', '6');
    await page.click('button:has-text("Add course")');
    const mine = page.locator('.course', { hasText: 'My Docker playlist' });
    await mine.waitFor();
    assert.match(await mine.innerText(), /Added by you[\s\S]*Fills your gap: Docker/);

    // Start it: progress, target date and estimate
    await mine.locator('button:has-text("Start learning")').click();
    const mine2 = page.locator('.course', { hasText: 'My Docker playlist' });
    await mine2.locator('input[type=range]').fill('50');
    await mine2.locator('input[type=range]').dispatchEvent('change');
    await page.locator('.course', { hasText: 'My Docker playlist' }).locator('input[type=date]').fill('2099-01-01');
    await page.locator('.course', { hasText: 'My Docker playlist' }).locator('input[type=date]').dispatchEvent('change');
    assert.match(await page.locator('.course', { hasText: 'My Docker playlist' }).innerText(), /Progress: 50%[\s\S]*day\(s\) left[\s\S]*finish in about \d+ day/);
    await page.locator('.course', { hasText: 'My Docker playlist' }).locator('summary:has-text("My notes")').click();
    await page.locator('.course', { hasText: 'My Docker playlist' }).locator('textarea').fill('Volumes and networks');
    await page.locator('.course', { hasText: 'My Docker playlist' }).locator('textarea').dispatchEvent('change');

    // Paths: "I know this" and pin a goal path
    await page.click('[role=tab]:has-text("Paths")');
    await page.locator('.path').first().locator('button:has-text("I know this")').first().click();
    assert.match(await page.locator('.path').first().innerText(), /You know this/);
    await page.locator('.path').nth(2).locator('summary').click();
    await page.locator('.path').nth(2).locator('button:has-text("Make this my goal path")').click();
    assert.match(await page.locator('.path').first().innerText(), /📌[\s\S]*Unpin goal path/);

    // Progress: timer, study days, journal, achievements, certificate extras, CSV
    await page.click('[role=tab]:has-text("My progress")');
    await page.selectOption('select[aria-label="Timer course"]', { label: 'My Docker playlist' });
    await page.click('button:has-text("Start timer")');
    await page.waitForSelector('#study-timer');
    await page.evaluate(() => { window.__ja.state.learning.timerStartedAt = new Date(Date.now() - 20 * 60000).toISOString(); });
    await page.click('button:has-text("Stop and log")');
    await page.waitForSelector('#toast:has-text("Logged 20 min")');
    assert.strictEqual(await page.evaluate(() => Object.values(window.__ja.state.learning.courseMinutes)[0]), 20);
    assert.match(await page.locator('.stats').first().innerText(), /20\/30/);
    await page.uncheck('input[aria-label="Study on Sat"]');
    assert.ok(!(await page.evaluate(() => window.__ja.state.learning.studyDays)).includes(6));
    await page.fill('textarea[aria-label="Study journal"]', 'Learned Docker volumes');
    await page.locator('textarea[aria-label="Study journal"]').dispatchEvent('change');
    assert.match(await page.locator('#view').innerText(), /Your study stats[\s\S]*This week[\s\S]*Longest streak/);
    await page.click('summary:has-text("Achievements")');
    assert.match(await page.locator('.ach.got').first().innerText(), /First step/);
    await page.fill('input[aria-label="Certificate name"]', 'CKA');
    await page.fill('input[aria-label="Credential ID"]', 'LF-123');
    await page.fill('input[aria-label="Expires (optional)"]', '2020-01');
    await page.click('button:has-text("Add certificate")');
    assert.match(await page.locator('#view').innerText(), /CKA[\s\S]*ID LF-123[\s\S]*Expired: renew it/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download progress (CSV)")')]);
    assert.match(dl.suggestedFilename(), /^learning-progress-\d{4}-\d{2}-\d{2}\.csv$/);

    // Interview prep: add an interview, practise, search, self-test, mock interview, STAR, own question
    await page.click('[role=tab]:has-text("Interview prep")');
    await page.click('summary:has-text("Add an interview")');
    await page.fill('input[aria-label="Interview company"]', 'Acme');
    await page.fill('input[aria-label="Interview date and time"]', '2099-01-02T10:30');
    await page.click('button:has-text("Add interview")');
    assert.match(await page.locator('.iv').first().innerText(), /Acme[\s\S]*In \d+ day\(s\)[\s\S]*prep 0\/7/);
    await page.locator('.qa li').first().locator('input[type=checkbox]').check();
    assert.match(await page.locator('details.card summary', { hasText: 'Asked in every interview' }).innerText(), /1 practised/);
    await page.check('label:has-text("Self-test") input');
    assert.strictEqual(await page.locator('.qa li').first().locator('details summary', { hasText: 'Show what to cover' }).count(), 1);
    await page.fill('input[aria-label="Search questions"]', 'garbage collection');
    await page.locator('input[aria-label="Search questions"]').dispatchEvent('change');
    assert.match(await page.locator('#view').innerText(), /How does garbage collection work/);
    assert.doesNotMatch(await page.locator('#view').innerText(), /Asked in every interview/);
    await page.fill('input[aria-label="Search questions"]', '');
    await page.locator('input[aria-label="Search questions"]').dispatchEvent('change');
    await page.click('button:has-text("Start mock interview")');
    await page.waitForSelector('#mock-timer');
    assert.match(await page.locator('.mock').innerText(), /Question 1 of 5/);
    await page.click('button:has-text("Show hint")');
    await page.click('button:has-text("Answered, next")');
    assert.match(await page.locator('.mock').innerText(), /Question 2 of 5/);
    await page.click('.mock button:has-text("End")');
    await page.click('summary:has-text("STAR story builder")');
    await page.fill('textarea[aria-label="Situation"]', 'Release failed');
    await page.locator('textarea[aria-label="Situation"]').dispatchEvent('change');
    assert.strictEqual(await page.evaluate(() => window.__ja.state.learning.star.s), 'Release failed');
    await page.click('summary:has-text("Add your own question")');
    await page.fill('input[aria-label="My question"]', 'How does Docker layer caching work');
    await page.selectOption('select[aria-label="Question skill"]', 'Docker');
    await page.click('button:has-text("Add question")');
    assert.ok((await page.evaluate(() => window.__ja.state.learning.myQuestions[0].q)).endsWith('work?'));
    assert.match(await page.locator('#view').innerText(), /HR round[\s\S]*Docker/);

    // Everything survives a reload (saved on the device)
    await page.waitForTimeout(400);
    await page.reload(); await page.waitForSelector('.tabs');
    const L = await page.evaluate(() => window.__ja.state.learning);
    assert.strictEqual(Object.keys(L.saved).length, 1);
    assert.strictEqual(Object.values(L.ratings)[0], 4);
    assert.strictEqual(L.custom[0].title, 'My Docker playlist');
    assert.strictEqual(Object.values(L.notes)[0], 'Volumes and networks');
    assert.ok(L.pinnedPath && Object.keys(L.known).length === 1);
    assert.strictEqual(L.interviews[0].company, 'Acme');
    assert.ok(Object.keys(L.practised).length >= 2);
    assert.strictEqual(L.certs[0].credentialId, 'LF-123');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); srv.close(); }
});
