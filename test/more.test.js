'use strict';
// Ghost jobs, apply early, salary ask, referrals, CV versions, Save this job, source health and hands-free interview.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const M = () => import(path.join(__dirname, '..', 'web/js/core/more.js'));
const DAY = 864e5;
const NOW = Date.parse('2026-12-21T10:00:00Z');
const ago = (d) => new Date(NOW - d * DAY).toISOString();

test('ghost jobs and apply early', async () => {
  const { ghostInfo, applyEarly } = await M();
  assert.strictEqual(ghostInfo({ postedAt: ago(50) }, NOW).ghost, true);
  assert.strictEqual(ghostInfo({ foundAt: ago(35), lastSeenAt: ago(1) }, NOW).ghost, true);
  assert.strictEqual(ghostInfo({ foundAt: ago(25), repostCount: 4 }, NOW).ghost, true);
  assert.strictEqual(ghostInfo({ foundAt: ago(5), lastSeenAt: ago(0), postedAt: ago(6) }, NOW).ghost, false);
  assert.strictEqual(applyEarly({ status: 'new', score: 82, postedAt: ago(0.5) }, 70, NOW), true);
  assert.strictEqual(applyEarly({ status: 'new', score: 82, postedAt: ago(2) }, 70, NOW), false, 'older than a day');
  assert.strictEqual(applyEarly({ status: 'new', score: 60, postedAt: ago(0.2) }, 70, NOW), false, 'weak match');
  assert.strictEqual(applyEarly({ status: 'applied', score: 90, postedAt: ago(0.2) }, 70, NOW), false);
  assert.strictEqual(applyEarly({ status: 'new', score: 90, foundAt: ago(0.1) }, 70, NOW), true, 'no posting date: when it was found');
});

test('salary ask, referrals and CV versions', async () => {
  const { salaryAsk, institutions, referralLinks, cvVersionStats, cvForApply } = await M();
  const a = salaryAsk({ years: 9, currentCtc: 1800000, market: { min: 2000000, max: 3000000, n: 3 } });
  assert.strictEqual(a.text, 'Ask for ₹24.5–30 lakh a year');
  assert.match(a.basis, /35% over your current ₹18 lakh and similar jobs at your level/);
  assert.strictEqual(a.script.length, 3);
  assert.strictEqual(salaryAsk({}), null, 'no data, no guess');
  const b = salaryAsk({ years: 3, currentCtc: 600000 });
  assert.ok(b.low === 800000 && b.high >= b.low, JSON.stringify(b));

  assert.deepStrictEqual(institutions(['B.Tech, Graphic Era University, Dehradun, 2016', 'MCA from Delhi University', 'IIT Delhi']), ['Graphic Era University', 'Delhi University', 'IIT Delhi']);
  const r = referralLinks({ company: 'Acme Tech' }, { colleges: ['Graphic Era University'], pastCompanies: ['Contoso', 'Acme Tech Pvt Ltd'] });
  assert.deepStrictEqual(r.map((x) => x.label), ['Graphic Era University alumni at Acme Tech', 'Ex-Contoso people at Acme Tech']);
  assert.match(r[0].url, /^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?keywords=Acme\+Tech\+Graphic\+Era\+University$/);

  const jobs = [
    { cvUsed: 'Classic (PDF)', status: 'interview' }, { cvUsed: 'Classic (PDF)', status: 'applied' },
    { cvUsed: 'Tailored CV', status: 'offer' }, { cvUsed: 'Tailored CV', status: 'interview' },
    { cvUsed: 'Modern (Word)', status: 'rejected' }, { status: 'applied' }, { cvUsed: 'Classic (PDF)', status: 'new' },
  ];
  assert.deepStrictEqual(cvVersionStats(jobs).map((x) => [x.name, x.sent, x.replies, x.interviews, x.interviewRate]), [
    ['Tailored CV', 2, 2, 2, 100], ['Classic (PDF)', 2, 1, 1, 50], ['Modern (Word)', 1, 1, 0, 0]]);
  assert.strictEqual(cvForApply({ id: 'a' }, { name: 'Tailored CV', jobId: 'a', at: ago(30) }, NOW), 'Tailored CV');
  assert.strictEqual(cvForApply({ id: 'b' }, { name: 'Tailored CV', jobId: 'a', at: ago(0) }, NOW), null, 'tailored for another job');
  assert.strictEqual(cvForApply({ id: 'b' }, { name: 'Classic (PDF)', at: ago(3) }, NOW), 'Classic (PDF)');
  assert.strictEqual(cvForApply({ id: 'b' }, { name: 'Classic (PDF)', at: ago(9) }, NOW), null, 'too long ago');
});

test('Save this job: page details become a job; bookmark code', async () => {
  const { savedJobFromParams, bookmarkletCode } = await M();
  const j = savedJobFromParams(new URLSearchParams({ u: 'https://www.naukri.com/job-listings-x-123', t: 'Senior .NET Developer - Acme Ltd | Naukri.com', d: 'C# and Azure role' }));
  assert.deepStrictEqual([j.title, j.company, j.publisher, j.url, j.description], ['Senior .NET Developer', 'Acme Ltd', 'Naukri', 'https://www.naukri.com/job-listings-x-123', 'C# and Azure role']);
  const shared = savedJobFromParams(new URLSearchParams({ title: 'Backend Engineer', text: 'Look at this https://careers.example.com/jobs/42 great' }));
  assert.strictEqual(shared.url, 'https://careers.example.com/jobs/42', 'link found inside shared text');
  assert.strictEqual(shared.publisher, 'Saved');
  assert.strictEqual(savedJobFromParams(new URLSearchParams({ u: 'javascript:alert(1)' })), null);
  assert.strictEqual(savedJobFromParams(new URLSearchParams()), null);
  const code = bookmarkletCode('https://jobs.privacy360.online');
  assert.ok(code.startsWith('javascript:'));
  const js = decodeURIComponent(code.slice(11));
  assert.ok(js.includes("window.open('https://jobs.privacy360.online/#add?'"));
  assert.doesNotThrow(() => new Function(js), 'valid JavaScript');
});

test('browser: saved job from a link, phone Share page, hands-free interview', async () => {
  const { chromium } = require('playwright');
  const { createServer } = require('../scripts/serve-web');
  const srv = createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.__spoken = [];
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, getVoices: () => [], speak(u) { window.__spoken.push(u.text); setTimeout(() => u.onend?.(), 20); } } });
      window.SpeechSynthesisUtterance = function (t) { this.text = t; };
      window.__answers = ['I planned the migration in waves with rollback and cut cost by 30%', 'I would use caching and indexes to cut latency by 40%'];
      window.SpeechRecognition = function () {
        const self = this;
        self.start = () => setTimeout(() => {
          const a = window.__answers.shift() || 'ok';
          self.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: a }], { isFinal: true })] });
        }, 50);
        self.stop = () => setTimeout(() => self.onend(), 10);
      };
    });
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('#view');
    await page.evaluate(() => { const s = window.__ja.state; s.profile = { name: 'V', skills: ['.NET', 'C#', 'Azure'], titles: ['Engineer'], totalYears: 8 }; s.cvText = 'C# .NET Azure'; });

    // Save this job (what the bookmark button opens)
    const q = new URLSearchParams({ u: 'https://www.naukri.com/job-listings-dotnet-acme-999', t: 'Senior .NET Developer - Acme Ltd | Naukri.com', d: 'We need C#, .NET Core and Azure.' });
    await page.goto(`${base}#add?${q}`);
    await page.waitForFunction(() => location.hash.startsWith('#job/'));
    await page.getByText('Senior .NET Developer').first().waitFor();
    const saved = await page.evaluate(() => Object.values(window.__ja.state.jobs).find((j) => j.company === 'Acme Ltd'));
    assert.ok(saved.score > 0 && saved.publisher === 'Naukri');
    await page.goto(`${base}#add?${q}`);
    await page.waitForFunction(() => location.hash.startsWith('#job/'));
    assert.strictEqual(await page.evaluate(() => Object.values(window.__ja.state.jobs).filter((j) => j.company === 'Acme Ltd').length), 1, 'saving twice keeps one');

    // Phone Share lands on share.html and is handed to the app
    await page.goto(`${base}share.html?title=${encodeURIComponent('Cloud Engineer')}&text=${encodeURIComponent('https://careers.example.com/jobs/7')}`);
    await page.waitForFunction(() => location.hash.startsWith('#job/'));
    assert.ok(await page.evaluate(() => Object.values(window.__ja.state.jobs).some((j) => j.url === 'https://careers.example.com/jobs/7')));

    // Hands-free mock interview: question read, answer heard, checked after silence, next question read
    await page.goto(`${base}#prep`);
    await page.click('button:has-text("Start mock interview")');
    await page.check('text=Voice mode');
    await page.check('text=Hands-free');
    const firstQ = await page.locator('.mock-q').innerText();
    await page.waitForFunction(() => window.__spoken.some((t) => /You scored \d+ out of 10/.test(t)), null, { timeout: 15000 });
    await page.waitForFunction((q1) => document.querySelector('.mock-q') && document.querySelector('.mock-q').innerText !== q1, firstQ, { timeout: 10000 });
    const secondQ = await page.locator('.mock-q').innerText();
    await page.waitForFunction((q2) => window.__spoken.some((t) => t.endsWith(q2)), secondQ, { timeout: 10000 });
    assert.ok(await page.evaluate(() => window.__ja.state.settings.prepHandsFree));
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
