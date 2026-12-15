'use strict';
// Header search across jobs, courses, interview questions and pages; profile strength; icon navigation.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { createServer } = require('../scripts/serve-web');

const imp = (p) => import(path.join(__dirname, '..', 'web/js', p));

test('global search groups and ranks results; profile strength', async () => {
  const S = await imp('core/search.js');
  const { COURSES } = await imp('data/courses.js');
  const { INTERVIEW } = await imp('data/interview.js');
  const jobs = [{ id: 'a', title: 'Azure Engineer', company: 'Beta', location: 'Gurugram', matched: [], missing: ['Kubernetes'] }, { id: 'b', title: 'Node.js Developer', company: 'Gamma', matched: [], missing: [] }];
  const r = S.globalSearch('azure', { jobs, courses: COURSES, questions: INTERVIEW });
  assert.deepStrictEqual(r.map((g) => g.label), ['Jobs', 'Courses', 'Interview questions']);
  assert.strictEqual(r[0].items[0].id, 'a');
  assert.ok(r[1].items.length <= 5 && r[1].items.every((c) => /azure/i.test(`${c.title} ${c.sub}`) || COURSES.find((x) => x.id === c.id).skills.includes('Azure')));
  assert.ok(r[1].items[0].title.toLowerCase().startsWith('azure'), 'titles starting with the query rank first');
  assert.deepStrictEqual(S.globalSearch('kubernetes administrator', { courses: COURSES })[0].items.map((c) => c.id), ['cka'], 'every word must match');
  assert.deepStrictEqual(S.globalSearch('backup', {}).map((g) => g.label), ['Pages']);
  assert.strictEqual(S.globalSearch('backup', {})[0].items[0].href, '#data');
  assert.deepStrictEqual(S.globalSearch('a', { jobs }), [], 'one letter is too short');
  assert.deepStrictEqual(S.globalSearch('zzzz', { jobs, courses: COURSES }), []);

  assert.deepStrictEqual(S.profileStrength({}), { percent: 0, next: S.profileStrength({}).next });
  const full = S.profileStrength({
    profile: { skills: Array.from({ length: 8 }, (_, i) => `s${i}`) }, settings: { keywords: ['x'], locations: ['Delhi'] },
    answers: { phone: '1', totalYears: 5, expectedCtc: 1, earliestJoin: '30 days', linkedin: 'https://linkedin.com/in/x' }, learning: { certs: [{}] },
  });
  assert.deepStrictEqual(full, { percent: 100, next: [] });
  const part = S.profileStrength({ profile: { skills: ['C#'] }, settings: {}, answers: {}, learning: {} });
  assert.strictEqual(part.percent, 25);
  assert.strictEqual(part.next[0].text, 'List at least 8 skills on the CV page');
});

test('header search, profile strength and icon navigation in the browser', async () => {
  const srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const browser = await require('playwright').chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('#view .card');
    await page.evaluate(() => {
      const s = window.__ja.state;
      s.profile = { name: 'A', skills: ['C#'], titles: [], suggestedKeywords: [] };
      s.jobs.a = { id: 'a', title: 'Azure Engineer', company: 'Beta', score: 70, status: 'new', foundAt: new Date().toISOString(), matched: [], missing: [] };
    });
    await page.goto(`${base}#home`);
    assert.match(await page.locator('.strength').innerText(), /Profile strength\s+\d+%[\s\S]*List at least 8 skills/);

    // Icons load from the sprite and every nav link keeps its text label
    assert.strictEqual(await page.locator('nav.bottom a:visible svg use').count(), 6);
    assert.deepStrictEqual((await page.locator('nav.bottom a:visible').allInnerTexts()).map((t) => t.trim()), ['Home', 'Jobs', 'Interview', 'Skill Hub', 'CV', 'Settings']);
    const sprite = await page.request.get(`${base}icons/sprite.svg`);
    assert.strictEqual(sprite.status(), 200);
    assert.match(await sprite.text(), /<symbol id="i-jobs"/);
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('nav.bottom')).flexDirection), 'row', 'navigation sits in the top bar on wide screens');

    // "/" focuses the search; results open the right place
    await page.keyboard.press('/');
    await page.keyboard.type('azure');
    await page.waitForSelector('#gresults:not([hidden])');
    assert.match(await page.locator('#gresults').innerText(), /JOBS[\s\S]*Azure Engineer[\s\S]*COURSES[\s\S]*INTERVIEW QUESTIONS/i);
    await page.keyboard.press('Enter');
    await page.waitForURL(/#job\/a$/);
    assert.ok(await page.locator('#gresults').isHidden());

    await page.fill('#gsearch', 'cka');
    await page.click('.gr-item:has-text("Certified Kubernetes Administrator")');
    await page.waitForURL(/#hub$/);
    assert.match(await page.locator('.course h3').first().innerText(), /Certified Kubernetes Administrator/);

    await page.fill('#gsearch', 'garbage collection');
    await page.click('.gr-item:has-text("garbage collection")');
    assert.match(await page.locator('#view').innerText(), /How does garbage collection work in \.NET\?/);
    assert.strictEqual(await page.inputValue('input[aria-label="Search questions"]'), 'How does garbage collection work in .NET?');

    await page.fill('#gsearch', 'backup');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#gresults').isHidden());
    await page.fill('#gsearch', 'backup');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForURL(/#data$/);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
