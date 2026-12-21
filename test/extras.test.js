'use strict';
// Hidden companies and words, ATS keywords, calendar files, research links, funnel, old listings.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { createServer } = require('../scripts/serve-web');

const imp = (p) => import(path.join(__dirname, '..', 'web/js', p));
const NOW = Date.parse('2026-12-15T06:00:00Z');

test('hidden companies and words', async () => {
  const X = await imp('core/extras.js');
  const rules = { hiddenCompanies: ['Acme Technologies Pvt Ltd'], excludeWords: ['Intern', 'sales'] };
  assert.strictEqual(X.hiddenReason({ title: 'Dev', company: 'ACME technologies' }, rules), 'company: Acme Technologies Pvt Ltd');
  assert.strictEqual(X.hiddenReason({ title: '.NET Developer Intern', company: 'Beta' }, rules), 'word: Intern');
  assert.strictEqual(X.hiddenReason({ title: 'Inside Sales Executive', company: 'Beta' }, rules), 'word: sales');
  assert.strictEqual(X.hiddenReason({ title: 'Internal Tools Developer', company: 'Beta' }, rules), '', 'whole words only');
  assert.strictEqual(X.hiddenReason({ title: 'Dev', company: '' }, rules), '');
  assert.strictEqual(X.hiddenReason({ title: 'Dev', company: 'Acme' }, {}), '');
  assert.deepStrictEqual(X.parseList('Acme, Beta\nAcme\n\n'), ['Acme', 'Beta']);
});

test('ATS keywords: repeated words missing from the CV', async () => {
  const X = await imp('core/extras.js');
  const desc = 'We need Terraform and Terraform modules. Experience with Azure DevOps pipelines and Azure DevOps boards. '
    + 'Kubernetes and Kubernetes. Strong communication skills and communication. Microservices microservices. The team and the team.';
  const cv = 'C# developer with Azure, Kubernetes and microservice design. Good communication.';
  const words = X.atsKeywords(desc, cv).map((w) => w.word);
  assert.ok(words.includes('terraform'));
  assert.ok(words.includes('azure devops'), 'two-word phrases count');
  assert.ok(!words.includes('kubernetes') && !words.includes('communication'), 'words already in the CV are left out');
  assert.ok(!words.includes('microservices'), 'plural of a CV word counts as present');
  assert.ok(!words.includes('team') && !words.includes('the'), 'filler words are ignored');
  assert.ok(!words.includes('devops') || !words.includes('azure devops'), 'no overlapping duplicates');
  assert.deepStrictEqual(X.atsKeywords('', cv), []);
});

test('calendar file, research links, funnel and old listings', async () => {
  const X = await imp('core/extras.js');
  const ics = X.icsEvent({ uid: 'j1-interview', title: 'Interview: Dev, Acme; round 1', start: '2026-12-20T05:30:00Z', minutes: 45, description: 'Line 1\nLine 2', location: 'Noida', url: 'https://x.y/job' }, NOW);
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /DTSTART:20261220T053000Z\r\nDTEND:20261220T061500Z\r\n/);
  assert.ok(ics.includes('SUMMARY:Interview: Dev\\, Acme\\; round 1\r\n'), 'commas and semicolons are escaped');
  assert.match(ics, /DESCRIPTION:Line 1\\nLine 2\r\n/);
  assert.match(ics, /TRIGGER:-PT60M/);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75), 'long lines are folded');
  assert.throws(() => X.icsEvent({ uid: 'x', title: 't', start: 'soon' }));

  const links = X.researchLinks('Tata Consultancy & Co');
  assert.strictEqual(links.length, 5);
  assert.ok(links.every((l) => l.url.startsWith('https://') && l.url.includes('Tata%20Consultancy%20%26%20Co')));
  assert.deepStrictEqual(X.researchLinks(''), []);

  const jobs = [
    { id: 'a', status: 'applied', appliedAt: 'x', publisher: 'LinkedIn' },
    { id: 'b', status: 'interview', appliedAt: 'x', interviewAt: 'y', publisher: 'Naukri' },
    { id: 'c', status: 'rejected', appliedAt: 'x', publisher: 'LinkedIn' },
    { id: 'd', status: 'offer', appliedAt: 'x', interviewAt: 'y', publisher: 'Naukri' },
    { id: 'e', status: 'new' }, { id: 'f', status: 'shortlisted' }, { id: 'g', status: 'low_match' },
  ];
  const f = X.funnel(jobs);
  assert.deepStrictEqual(f.steps.map((s) => s.n), [6, 5, 4, 2, 1]);
  assert.strictEqual(f.responseRate, 75);
  assert.strictEqual(f.interviewRate, 50);
  assert.deepStrictEqual(f.sources.map((s) => [s.source, s.applied, s.interviews, s.rate]), [['Naukri', 2, 2, 100], ['LinkedIn', 2, 0, 0]]);

  assert.strictEqual(X.staleDays({ status: 'new', foundAt: '2026-11-25T06:00:00Z' }, 14, NOW), 20);
  assert.strictEqual(X.staleDays({ status: 'new', foundAt: '2026-12-10T06:00:00Z' }, 14, NOW), 0);
  assert.strictEqual(X.staleDays({ status: 'applied', foundAt: '2026-10-01T06:00:00Z' }, 14, NOW), 0);
});

test('the new job tools in the browser', async () => {
  const srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const browser = await require('playwright').chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('#view .card');
    await page.evaluate(() => {
      const s = window.__ja.state;
      const old = new Date(Date.now() - 40 * 86400000).toISOString();
      s.profile = { name: 'A', skills: ['C#', 'Azure'], titles: [], suggestedKeywords: [] };
      s.cvText = 'C# developer. Azure and SQL.';
      s.jobs = {
        a: { id: 'a', title: '.NET Developer', company: 'Acme', location: 'Noida', score: 80, status: 'new', foundAt: old, matched: ['C#'], missing: ['Terraform'], url: 'https://example.com/a',
          description: 'Terraform, Terraform and more Terraform. Azure Functions and Azure Functions daily. C# and C#.' },
        b: { id: 'b', title: 'Azure Engineer', company: 'Acme Pvt Ltd', score: 70, status: 'new', foundAt: new Date().toISOString(), matched: [], missing: [] },
        c: { id: 'c', title: 'Dev', company: 'Beta', score: 60, status: 'applied', appliedAt: old, foundAt: old, publisher: 'LinkedIn', matched: [], missing: [] },
      };
    });
    await page.goto(`${base}#home`);
    assert.match(await page.locator('#view').innerText(), /Your application funnel[\s\S]*Applied\s+1[\s\S]*Response rate 0%/);

    await page.goto(`${base}#jobs/new`);
    assert.match(await page.locator('.job', { hasText: '.NET Developer' }).innerText(), /Found 40 days ago/);
    await page.click('button:has-text("Dismiss jobs older than 30 days")');
    assert.strictEqual(await page.evaluate(() => window.__ja.state.jobs.a.status), 'dismissed');

    await page.goto(`${base}#job/a`);
    const atsText = await page.locator('.ats-card').innerText();
    assert.match(atsText, /ATS score \d+\/100/);
    assert.match(atsText, /terraform/i);
    assert.match(atsText, /azure functions/i);
    assert.match(await page.locator('.card', { hasText: 'About Acme' }).innerText(), /Prepare and mock interview/);
    await page.click('a:has-text("Prepare and mock interview")');
    await page.waitForSelector('.company-card');
    await page.click('summary:has-text("Reviews, salaries and interview experiences")');
    const hrefs = await page.locator('.company-card details.links a').evaluateAll((as) => as.map((a) => [a.href, a.rel]));
    assert.strictEqual(hrefs.length, 10);
    assert.ok(hrefs.every(([h, rel]) => h.startsWith('https://') && /noopener/.test(rel)));
    await page.goto(`${base}#job/a`);

    await page.fill('input[aria-label="Interview date and time"]', '2099-01-05T11:00');
    await page.locator('input[aria-label="Interview date and time"]').dispatchEvent('change');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Add interview to calendar")')]);
    assert.strictEqual(dl.suggestedFilename(), 'interview-Acme.ics');
    const ics = require('node:fs').readFileSync(await dl.path(), 'utf8');
    assert.match(ics, /SUMMARY:Interview: \.NET Developer at Acme/);

    // Hide the company: other new jobs from it are dismissed, and it is listed in Settings
    await page.click('button:has-text("Hide this company")');
    await page.waitForURL(/#jobs$/);
    assert.strictEqual(await page.evaluate(() => window.__ja.state.jobs.b.status), 'dismissed');
    await page.goto(`${base}#settings`);
    await page.click('summary:has-text("Hidden companies and words")');
    assert.match(await page.locator('.hide-rules').innerText(), /Acme/);
    await page.click('.hide-rules button.pick:has-text("+ Intern")');
    await page.click('button:has-text("Save settings")');
    assert.deepStrictEqual(await page.evaluate(() => window.__ja.state.settings.excludeWords), ['Intern']);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
