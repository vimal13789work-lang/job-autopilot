'use strict';
// Tailored CV, AI cover letter privacy, recruiter links, big IT career sites, morning digest, Gemini key check.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const imp = (f) => import(path.join(__dirname, '..', f));

test('tailored CV only reorders and highlights what the CV already has', async () => {
  const { tailoredCv } = await imp('web/js/core/tailor.js');
  const profile = { titles: ['Senior Software Engineer'], totalYears: 9, skills: ['Angular', 'SQL Server', '.NET', 'C#', 'Azure'] };
  const job = { title: '.NET Azure Developer', company: 'Acme', description: 'Need C#, .NET Core, Azure and Kubernetes.' };
  const t = tailoredCv(job, profile, 'Worked with C#, .NET, Azure, Angular and SQL Server');
  assert.deepStrictEqual(t.skills.slice(0, 3).map((s) => s.replace(/ \(.*\)$/, '')).sort(), ['.NET', 'Azure', 'C#'].sort(), 'job skills first');
  assert.ok(t.skills.some((s) => s.startsWith('Angular')) && !t.skills.some((s) => /Kubernetes/.test(s)), 'nothing invented');
  assert.ok(t.gaps.includes('Kubernetes'));
  assert.match(t.headline, /Senior Software Engineer · Target role: \.NET Azure Developer · 9 years of experience/);
  assert.match(t.summary, /9 years of experience, with hands-on work in .*Applying for the \.NET Azure Developer role at Acme\./);
});

test('AI cover letter sends only the job, stack and years; name and contacts are added on the device', async () => {
  const A = await imp('web/js/core/ai.js');
  const profile = { name: 'Vimal Kumar', email: 'vimal@example.com', phone: '9876543210', skills: ['.NET', 'Azure'], totalYears: 9, companies: ['Contoso'], education: ['B.Tech'] };
  const [, user] = A.coverPrompt({ job: { title: '.NET Dev', company: 'Acme', description: 'C# role' }, profile });
  assert.match(user, /9 years of experience; tech stack: \.NET, Azure/);
  assert.ok(!/Vimal|example\.com|9876543210|Contoso|B\.Tech/.test(user));
  const letter = A.cleanCover({ letter: 'Dear Hiring Manager,\nI would love to join.\nRegards,\n[Your name]' }, profile);
  assert.match(letter, /Regards,\nVimal Kumar\nvimal@example\.com \| 9876543210$/);
  assert.strictEqual(A.cleanCover({}, profile), '');
});

test('recruiter links, career sites and digest timing', async () => {
  const X = await imp('web/js/core/extras.js');
  const r = X.recruiterLinks({ company: 'Acme Tech', title: 'Senior .NET Developer' });
  assert.deepStrictEqual(r.map((x) => x.label), ['Recruiters at Acme Tech', 'Hiring managers at Acme Tech']);
  assert.ok(r.every((x) => x.url.startsWith('https://www.linkedin.com/search/results/people/?keywords=')));
  assert.deepStrictEqual(X.recruiterLinks({ company: '' }), []);
  const sites = X.careerSiteLinks('.NET Developer');
  assert.ok(['TCS', 'Infosys', 'Wipro', 'Accenture'].every((n) => sites.some((s) => s.name === n)));
  assert.ok(sites.every((s) => s.url.startsWith('https://')));
  assert.match(sites.find((s) => s.name === 'Wipro').url, /q=\.NET%20Developer/);
  const at = (h) => new Date(2026, 11, 22, h, 0, 0);
  assert.strictEqual(X.digestDue(null, at(8)), false, 'not before 9 AM');
  assert.strictEqual(X.digestDue(null, at(9)), true);
  assert.strictEqual(X.digestDue(at(9).toDateString(), at(18)), false, 'once a day');
  assert.match(X.digestText([{ job: { title: 'Dev', company: 'Acme', location: 'Noida', score: 80, url: 'https://x.in/1' }, rank: 77 }]), /1\. Dev at Acme \(Noida\)\n {3}CV match 80% · Expectations match 77%\n {3}https:\/\/x\.in\/1/);
});

test('ATS check: score, missing skills and keywords, format problems', async () => {
  const { atsCheck, formatIssues } = await imp('web/js/core/ats.js');
  const cv = `Vimal Kumar\nvimal@example.com | +91 98765 43210\nSUMMARY\nSenior .NET Developer.\nSKILLS\nC#, .NET, Azure, SQL Server\nEXPERIENCE\nSenior .NET Developer | Contoso | 2020 - Present\n- Cut hosting cost by 30% moving 40 services to Azure\nEDUCATION\nB.Tech ${'built APIs and services for payments '.repeat(40)}`;
  const profile = { skills: ['C#', '.NET', 'Azure', 'SQL Server'], totalYears: 9 };
  const good = atsCheck({ title: 'Senior .NET Developer', description: 'C# .NET Azure SQL Server developer. Azure DevOps pipelines. Azure DevOps.' }, profile, cv);
  const weak = atsCheck({ title: 'Java Backend Engineer', description: 'Java Spring Boot Kafka Kubernetes. Kafka streaming. Spring Boot microservices. Kafka.' }, profile, cv);
  assert.ok(good.score > weak.score, `${good.score} > ${weak.score}`);
  assert.ok(good.score >= 75, `good ${good.score}`);
  assert.ok(weak.missingSkills.includes('Java'), JSON.stringify(weak.missingSkills));
  assert.ok([...weak.missingSkills, ...weak.missingKeywords.map((k) => k.word)].some((x) => /kafka/i.test(x)), 'Kafka flagged as a skill or keyword');
  assert.ok(good.titleHit && !weak.titleHit);
  assert.deepStrictEqual(good.issues, []);
  const issues = formatIssues('Name\nShort cv', {});
  assert.ok(issues.some((x) => /very short/.test(x)) && issues.some((x) => /No email/.test(x)) && issues.some((x) => /"Experience" heading/.test(x)));
  const cols = Array.from({ length: 12 }, () => 'Senior Engineer at Contoso        Skills: C#, Azure, SQL').join('\n');
  assert.ok(formatIssues(cols, {}).some((x) => /two columns or tables/.test(x)));
});

test('Gemini setup: any key is tried with one real request and saved only if Gemini answers', async () => {
  const { aiReady } = await imp('web/js/core/ai.js');
  assert.ok(aiReady({ provider: 'gemini', key: 'AQ.Ab8RN6x_y-Z9x_y-Z9x_y-Z9' }), 'new AQ. keys are tried');
  assert.ok(!aiReady({ provider: 'gemini', key: 'has spaces in it ok' }));
  const { chromium } = require('playwright');
  const { createServer } = require('../scripts/serve-web');
  const srv = createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const seen = [];
    await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-goog-api-key', 'access-control-allow-methods': 'POST' } });
      const key = route.request().headers()['x-goog-api-key'];
      seen.push(key);
      if (key === 'AQ.Ab-good-key_123456') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }) });
      return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }) });
    });
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(`${base}#settings`);
    const box = page.locator('.gemini-setup').first();
    await box.waitFor();
    await box.locator('input[aria-label="Gemini key"]').fill('wrong-key-0000000');
    await box.getByRole('button', { name: 'Save' }).click();
    await box.getByText(/Gemini did not accept this key/).waitFor();
    assert.strictEqual(await page.evaluate(() => window.__ja.state.keys.aiKey), '', 'a key Gemini rejects is not saved');
    await box.locator('input[aria-label="Gemini key"]').fill('AQ.Ab-good-key_123456');
    await box.getByRole('button', { name: 'Save' }).click();
    await page.locator('.gemini-setup').first().getByText('✓ Gemini is on. Your key is saved on this device.').waitFor();
    assert.strictEqual(await page.evaluate(() => window.__ja.state.keys.aiKey), 'AQ.Ab-good-key_123456');
    assert.deepStrictEqual(seen, ['wrong-key-0000000', 'AQ.Ab-good-key_123456']);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

test('Mock interview voice mode: question read aloud, spoken answer typed, feedback read aloud', async () => {
  const { chromium } = require('playwright');
  const { createServer } = require('../scripts/serve-web');
  const srv = createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Fake microphone (speech recognition) and fake speech output
    await page.addInitScript(() => {
      window.__spoken = [];
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, getVoices: () => [], speak(u) { window.__spoken.push(u.text); } } });
      window.SpeechSynthesisUtterance = function (t) { this.text = t; };
      window.SpeechRecognition = function () {
        const self = this;
        window.__rec = self;
        self.start = () => setTimeout(() => {
          const res = (t, fin) => Object.assign([{ transcript: t }], { isFinal: fin });
          self.onresult({ resultIndex: 0, results: [res('I led the migration of 40 services', true)] });
          self.onresult({ resultIndex: 1, results: [res('I led the migration of 40 services', true), res(' to AKS and cut cost by 30%', true)] });
        }, 50);
        self.stop = () => setTimeout(() => self.onend(), 10);
      };
    });
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('#view');
    await page.evaluate(() => { const s = window.__ja.state; s.profile = { name: 'V', skills: ['.NET', 'Azure'], titles: ['Engineer'], totalYears: 8 }; s.cvText = 'Migrated 40 services to AKS'; });
    await page.goto(`${base}#prep`);
    await page.click('button:has-text("Start mock interview")');
    await page.check('text=Voice mode');
    await page.waitForFunction(() => window.__spoken.length >= 1);
    const q = await page.locator('.mock-q').innerText();
    assert.strictEqual(await page.evaluate(() => window.__spoken[0]), q, 'the question is read aloud');
    await page.click('button:has-text("Speak my answer")');
    await page.waitForFunction(() => /cut cost by 30%/.test(document.getElementById('mock-answer').value));
    assert.strictEqual(await page.inputValue('#mock-answer'), 'I led the migration of 40 services to AKS and cut cost by 30%');
    await page.click('button:has-text("Stop and check")');
    await page.waitForSelector('.feedback');
    await page.waitForFunction(() => window.__spoken.some((t) => /You scored \d+ out of 10/.test(t)));
    assert.ok(await page.evaluate(() => window.__ja.state.settings.prepVoice), 'voice mode is remembered');
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

test('AI requests: busy errors (503) are retried, then other free models are tried', async () => {
  const { askAI } = await imp('web/js/core/ai.js');
  const gem = { provider: 'gemini', key: 'AQ.Ab-test-key-123456', model: '' };
  const ok = { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }) };
  const busy = { ok: false, status: 503 };
  const modelOf = (url) => decodeURIComponent(String(url).match(/models\/([^:]+):/)[1]);
  const opts = (fn) => ({ fetchImpl: fn, waits: [0, 0] });

  let calls = [];
  let r = await askAI(gem, 's', 'u', opts(async (url) => { calls.push(modelOf(url)); return calls.length < 3 ? busy : ok; }));
  assert.deepStrictEqual(r, { ok: true });
  assert.deepStrictEqual(calls, ['gemini-flash-latest', 'gemini-flash-latest', 'gemini-flash-latest'], 'two retries on the same model');

  calls = [];
  r = await askAI(gem, 's', 'u', opts(async (url) => { calls.push(modelOf(url)); return modelOf(url) === 'gemini-flash-latest' ? busy : ok; }));
  assert.deepStrictEqual(r, { ok: true });
  assert.deepStrictEqual(calls, ['gemini-flash-latest', 'gemini-flash-latest', 'gemini-flash-latest', 'gemini-3.8-flash'], 'then the next free model');

  calls = [];
  await assert.rejects(askAI(gem, 's', 'u', opts(async (url) => { calls.push(modelOf(url)); return busy; })), /busy right now/);
  assert.strictEqual(calls.length, 9, '3 tries on each of 3 models');

  calls = [];
  await assert.rejects(askAI(gem, 's', 'u', opts(async (url) => { calls.push(modelOf(url)); return { ok: false, status: 400 }; })), /rejected/);
  assert.strictEqual(calls.length, 1, 'a bad request is not retried');
});
