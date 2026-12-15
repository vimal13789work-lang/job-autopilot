'use strict';
// Skill Hub tests: catalogue integrity, personalised ranking, and the page in a browser.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { createServer } = require('../scripts/serve-web');
const { SKILLS } = require('../src/skills');

const ROOT = path.join(__dirname, '..');
const imp = (p) => import(path.join(ROOT, 'web/js', p));

test('catalogue entries are complete and valid', async () => {
  const { COURSES, REVIEWED } = await imp('data/courses.js');
  assert.ok(COURSES.length >= 30);
  assert.ok(!Number.isNaN(Date.parse(REVIEWED)));
  const ids = new Set();
  for (const c of COURSES) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`); ids.add(c.id);
    assert.ok(c.title && c.provider && c.price && c.credentialNote, c.id);
    assert.strictEqual(new URL(c.url).protocol, 'https:', c.id);
    assert.ok(['beginner', 'intermediate', 'advanced'].includes(c.level), c.id);
    assert.ok(['free', 'paid'].includes(c.cost), c.id);
    assert.ok(['certificate', 'credly', 'badge', 'exam', 'none'].includes(c.credential), c.id);
    assert.ok(c.skills.length && c.skills.every((s) => SKILLS[s]), `${c.id}: unknown skill`);
  }
  assert.ok(COURSES.some((c) => c.cost === 'free') && COURSES.some((c) => c.cost === 'paid'));
});

test('ranking puts skill-gap courses first, then strengths', async () => {
  const { COURSES } = await imp('data/courses.js');
  const { rankCourses, filterCourses } = await imp('core/courses.js');
  const r = rankCourses(COURSES, { profileSkills: ['.NET', 'C#', 'Azure'], gaps: [{ skill: 'Kubernetes', count: 5 }, { skill: 'AWS', count: 3 }] });
  assert.strictEqual(r[0].group, 'gap');
  assert.ok(r[0].skills.includes('Kubernetes') || r[0].skills.includes('AWS'));
  const firstLevelUp = r.findIndex((c) => c.group === 'levelup');
  const lastGap = r.map((c) => c.group).lastIndexOf('gap');
  assert.ok(lastGap < firstLevelUp, 'all gap courses before level-up courses');
  assert.ok(r.find((c) => c.id === 'fcc-csharp').group === 'levelup');
  assert.ok(filterCourses(r, { cost: 'paid' }).every((c) => c.cost === 'paid'));
  assert.ok(filterCourses(r, { credentialOnly: true }).every((c) => c.credential !== 'none'));
  assert.ok(filterCourses(r, { query: 'kubernetes' }).every((c) => /kubernetes/i.test(`${c.title} ${c.skills}`)));
});

test('Skill Hub page shows personalised sections and filters', async () => {
  const srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const browser = await require('playwright').chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/#hub`);
    await page.waitForSelector('.course');
    await page.evaluate(() => {
      const s = window.__ja.state;
      s.profile = { name: 'A', skills: ['.NET', 'C#'], titles: [], suggestedKeywords: [] };
      s.jobs = { a: { id: 'a', title: 'X', company: 'Y', score: 70, missing: ['Kubernetes'], status: 'new', foundAt: new Date().toISOString() } };
    });
    await page.goto(`http://127.0.0.1:${srv.address().port}/#jobs`);
    await page.goto(`http://127.0.0.1:${srv.address().port}/#hub`);
    await page.waitForSelector('text=Close your skill gaps');
    const firstGapCourse = await page.locator('.course').first().innerText();
    assert.match(firstGapCourse, /Fills your gap: Kubernetes/);
    assert.match(await page.locator('#view').innerText(), /Level up your strengths/);
    await page.click('.seg button:has-text("Paid")');
    const tags = await page.locator('.course .tag.free, .course .tag.paid').allInnerTexts();
    assert.ok(tags.length && tags.every((t) => t === 'Paid'));
    const hrefs = await page.locator('.course h3 a').evaluateAll((as) => as.map((a) => [a.protocol, a.rel]));
    assert.ok(hrefs.every(([p, rel]) => p === 'https:' && /noopener/.test(rel)));
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

test('learning paths, streaks, demand and interview data are consistent', async () => {
  const L = await imp('core/learning.js');
  const { PATHS } = await imp('data/paths.js');
  const { COURSES } = await imp('data/courses.js');
  const { INTERVIEW, GENERAL } = await imp('data/interview.js');
  const feed = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'web/courses-feed.json'), 'utf8')).courses;
  const byId = Object.fromEntries([...COURSES, ...feed].map((c) => [c.id, c]));
  for (const p of PATHS) for (const s of p.steps) assert.ok(byId[s.courses[0]], `${p.id}: first course of each step must exist`);
  for (const p of PATHS) for (const s of p.steps) {
    assert.ok(SKILLS[s.skill], `${p.id}: unknown skill ${s.skill}`);
    for (const id of s.courses) assert.ok(byId[id], `${p.id}: unknown course ${id}`);
  }
  for (const [skill, qs] of Object.entries(INTERVIEW)) {
    assert.ok(SKILLS[skill], `interview: unknown skill ${skill}`);
    assert.ok(qs.length >= 2 && qs.every(([q, hint]) => q.endsWith('?') || q.endsWith('.')) && qs.every(([, hint]) => hint));
  }
  assert.ok(GENERAL.length >= 4);
  assert.ok(COURSES.filter((c) => (c.lang || []).includes('hi')).length >= 3, 'Hindi courses present');

  // Paths: gaps rank first; steps for skills on the CV count as done (but not certification steps)
  const ranked = L.rankPaths(PATHS, { profileSkills: ['C#', '.NET'], gaps: [{ skill: 'Kubernetes' }, { skill: 'Docker' }] });
  assert.strictEqual(ranked[0].id, 'devops');
  const dotnet = PATHS.find((p) => p.id === 'dotnet-azure');
  let pr = L.pathProgress(dotnet, { profileSkills: ['C#', 'Azure'], courseById: byId });
  assert.deepStrictEqual(pr.steps.map((s) => s.state), ['have', 'todo', 'todo', 'have', 'todo']);
  pr = L.pathProgress(dotnet, { profileSkills: [], courseById: byId, courseStatus: { 'az-900': { status: 'done' }, 'docker-get-started': { status: 'started' } } });
  assert.strictEqual(pr.steps[1].state, 'done');
  assert.strictEqual(pr.next.title, 'Containers');

  // Streak: today not met yet still counts yesterday's run
  const now = new Date(2026, 11, 13, 20, 0).getTime();
  const d = (n) => L.dayKey(now - n * 86400000);
  const log = { [d(1)]: 30, [d(2)]: 45, [d(3)]: 10, [d(0)]: 5 };
  assert.strictEqual(L.streak(log, 30, now), 2);
  assert.strictEqual(L.streak(L.addMinutes(log, 30, now), 30, now), 3);
  assert.strictEqual(L.addMinutes({}, -15, now)[d(0)], 0, 'never negative');
  assert.ok(L.reminderDue({ reminderAt: '19:30', goalMinutes: 30, log, remindedOn: '' }, now));
  assert.ok(!L.reminderDue({ reminderAt: '21:00', goalMinutes: 30, log, remindedOn: '' }, now));
  assert.ok(!L.reminderDue({ reminderAt: '19:30', goalMinutes: 30, log, remindedOn: d(0) }, now));

  const demand = L.skillDemand([{ matched: ['C#'], missing: ['Azure'] }, { matched: [], missing: ['Azure'] }], { profileSkills: ['C#'] });
  assert.deepStrictEqual(demand.skills[0], { skill: 'Azure', count: 2, share: 100, have: false });
  assert.match(L.certsForCv([{ title: 'AZ-900', issuer: 'Microsoft', date: '2026-11', url: 'https://www.credly.com/x' }]), /AZ-900 \(Microsoft\) — Nov 2026 — https:\/\/www\.credly\.com\/x/);
});

test('Skill Hub: paths, progress, certificates, Hindi filter and interview prep in the browser', async () => {
  const srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const browser = await require('playwright').chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dlg) => dlg.accept());
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(`${base}#hub`);
    await page.waitForSelector('.course');
    await page.evaluate(() => {
      const s = window.__ja.state;
      s.profile = { name: 'A', skills: ['.NET', 'C#'], titles: ['.NET Developer'], suggestedKeywords: [] };
      s.jobs = { a: { id: 'a', title: '.NET Developer', description: 'C# with Kubernetes and Docker', company: 'Y', score: 70, matched: ['C#'], missing: ['Kubernetes', 'Docker'], status: 'new', foundAt: new Date().toISOString() } };
    });
    await page.goto(`${base}#jobs`); await page.goto(`${base}#hub`);

    // Hindi filter
    await page.selectOption('select[aria-label="Language"]', 'hi');
    const metas = await page.locator('.course .meta').allInnerTexts();
    assert.ok(metas.length >= 3 && metas.every((m) => m.includes('Hindi')));
    await page.selectOption('select[aria-label="Language"]', 'all');

    // Paths: DevOps first (fills Kubernetes/Docker gaps); start a step
    await page.click('[role=tab]:has-text("Paths")');
    assert.match(await page.locator('.path').first().innerText(), /DevOps[\s\S]*Fills your gaps: Docker, Kubernetes|DevOps[\s\S]*Fills your gaps: Kubernetes, Docker/);
    await page.locator('.path').first().locator('button:has-text("Start this step")').first().click();

    // Progress: course in progress, complete it and the skill is added to the profile
    await page.click('[role=tab]:has-text("My progress")');
    await page.waitForSelector('text=1 in progress');
    await page.click('.card button:has-text("Mark completed")');
    assert.ok((await page.evaluate(() => window.__ja.state.profile.skills)).includes('DevOps'));
    await page.click('[role=tab]:has-text("My progress")');
    await page.click('button:has-text("+30 min")');
    assert.match(await page.locator('.stats').first().innerText(), /30\/30[\s\S]*1 🔥/);
    assert.match(await page.locator('#view').innerText(), /Skills in demand[\s\S]*Kubernetes/);

    // Certificates: https links only
    await page.fill('input[aria-label="Certificate name"]', 'AZ-900 Azure Fundamentals');
    await page.fill('input[aria-label="Issuer"]', 'Microsoft');
    await page.fill('input[aria-label="Certificate link"]', 'javascript:alert(1)');
    await page.click('button:has-text("Add certificate")');
    await page.waitForSelector('#toast:has-text("must start with https")');
    await page.fill('input[aria-label="Certificate link"]', 'https://www.credly.com/badges/demo');
    await page.click('button:has-text("Add certificate")');
    await page.waitForSelector('a:has-text("AZ-900 Azure Fundamentals")');

    // Interview prep: general questions and the user's own skills
    await page.click('[role=tab]:has-text("Interview prep")');
    assert.match(await page.locator('#view').innerText(), /Asked in every interview[\s\S]*Your skills[\s\S]*\.NET[\s\S]*Skills your jobs ask for[\s\S]*Kubernetes/);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
