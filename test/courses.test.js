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
  const srv = createServer().listen(0, '127.0.0.1');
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
    const tags = await page.locator('.course .tag').allInnerTexts();
    assert.ok(tags.length && tags.every((t) => t === 'Paid'));
    const hrefs = await page.locator('.course h3 a').evaluateAll((as) => as.map((a) => [a.protocol, a.rel]));
    assert.ok(hrefs.every(([p, rel]) => p === 'https:' && /noopener/.test(rel)));
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
