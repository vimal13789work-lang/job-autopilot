'use strict';
// Desktop tool, Naukri: search through the browser, scoring, approval, apply with the chatbot,
// pause on an unknown question, then apply after the user answers. Uses a mock Naukri.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createMock } = require('./mock-naukri');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ja-naukri-'));
process.env.JOB_AUTOPILOT_DATA_DIR = tmp;

let mock, mockSrv, base;
test.before(async () => {
  mock = createMock();
  await new Promise((r) => { mockSrv = mock.app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${mockSrv.address().port}`;
  process.env.NAUKRI_BASE_URL = base;
});
test.after(async () => {
  await require('../src/browser').closeBrowser();
  mockSrv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const CV_TEXT = `Vimal Kumar
vimal@example.com | +91 98765 43210 | Noida
Senior .NET Developer with 9 years of experience in C#, ASP.NET Core, Angular, Azure AKS, SQL Server.
Senior Software Engineer | Acme Corp | 2019 - Present`;

test('option picking never guesses', () => {
  const { pickOption } = require('../src/portals/naukri');
  const ctx = (d) => ({ answers: { noticePeriodDays: d, custom: [] }, profile: {} });
  const NOTICE = ['15 Days or less', '1 Month', '2 Months', '3 Months', 'More than 3 Months'];
  assert.strictEqual(pickOption('Notice period', null, NOTICE, ctx(0)), '15 Days or less');
  assert.strictEqual(pickOption('Notice period', null, NOTICE, ctx(30)), '1 Month');
  assert.strictEqual(pickOption('Notice period', null, NOTICE, ctx(45)), '2 Months');
  assert.strictEqual(pickOption('Notice period', null, NOTICE, ctx(120)), 'More than 3 Months');
  assert.strictEqual(pickOption('Notice period', null, NOTICE, ctx(null)), null);
  assert.strictEqual(pickOption('Relocate?', 'Yes', ['Yes', 'No'], ctx(null)), 'Yes');
  assert.strictEqual(pickOption('Years in C#', '6', ['0-2 Years', '3-5 Years', '6-8 Years', '9+ Years'], ctx(null)), '6-8 Years');
  assert.strictEqual(pickOption('Years in C#', '12', ['0-2 Years', '3-5 Years', '9+ Years'], ctx(null)), '9+ Years');
  assert.strictEqual(pickOption('Shift?', 'Maybe', ['Yes', 'No'], ctx(null)), null);
});

test('search URL and parsing', () => {
  const N = require('../src/portals/naukri');
  const u = new URL(N.searchUrl('.NET Developer', 'Greater Noida', 'day', 2));
  assert.strictEqual(u.pathname, '/net-developer-jobs-in-greater-noida-2');
  assert.strictEqual(u.searchParams.get('jobAge'), '1');
  assert.strictEqual(new URL(N.searchUrl('Angular', 'Remote', 'week')).searchParams.get('wfhType'), '2');
  const cards = N.parseCards('<div data-job-id="211224500099"><a class="title" href="/job-listings-x-211224500099">Dev</a><a class="comp-name">Co</a><ul class="tags-gt"><li>C#</li></ul></div><div data-job-id="x"></div>');
  assert.strictEqual(cards.length, 1);
  assert.match(cards[0].url, /\/job-listings-x-211224500099$/);
  assert.match(cards[0].description, /Skills: C#/);
});

test('full Naukri flow: search -> approve -> apply (chatbot) -> answer -> apply', async () => {
  const { Store } = require('../src/store');
  const { Engine } = require('../src/engine');
  const { PORTALS } = require('../src/portals');
  const { withBrowser } = require('../src/browser');
  const { parseCv } = require('../src/cv');

  const store = new Store();
  store.data.profile = { ...parseCv(CV_TEXT) };
  Object.assign(store.settings, { keywords: ['.NET Developer'], locations: ['Noida'], headless: true, minScore: 30, paused: false });
  store.settings.portals.linkedin.enabled = false;
  assert.strictEqual(store.settings.portals.naukri.enabled, true, 'Naukri is on by default');
  Object.assign(store.answers, { phone: '9876543210', totalYears: 9, noticePeriodDays: 30, willingToRelocate: 'Yes' });
  const clock = Date.parse('2026-12-21T06:00:00Z');
  const engine = new Engine(store, { portals: PORTALS, withBrowser: (fn) => withBrowser(fn, { headless: true }), now: () => clock });

  const s = await engine.runSearch();
  assert.strictEqual(s.added, 4, JSON.stringify(s));
  assert.strictEqual(mock.searches[0].k, '.NET Developer');
  assert.strictEqual(mock.searches[0].l, 'Noida');
  const j1 = store.jobs['naukri:211224500001'];
  assert.ok(j1.score >= 50, `score ${j1.score}`);
  assert.ok(!/alert|<script>/.test(j1.description));
  assert.strictEqual(j1.status, 'pending_approval');

  // Not signed in
  engine.approve('naukri:211224500001');
  let r = await engine.applyNext();
  assert.strictEqual(r.status, 'login_required', JSON.stringify(r));

  await withBrowser((page) => page.goto(`${base}/mock/login-now`), { headless: true });
  assert.strictEqual(await engine.checkLogin('naukri'), true);

  r = await engine.applyNext();
  assert.strictEqual(r.status, 'applied', JSON.stringify(r));
  assert.ok(mock.submitted.some((x) => x.id === '211224500001'));

  // Chatbot: notice period chip, years, relocate radio answered; unknown question pauses, nothing submitted
  engine.approve('naukri:211224500002');
  r = await engine.applyNext();
  assert.strictEqual(r.status, 'needs_attention', JSON.stringify(r));
  assert.deepStrictEqual(r.questions, ['What is your favourite colour?']);
  assert.ok(!mock.submitted.some((x) => x.id === '211224500002'));

  store.answers.custom.push({ question: 'What is your favourite colour?', answer: 'Blue' });
  assert.strictEqual(engine.requeueAnswered(), 1);
  r = await engine.applyNext();
  assert.strictEqual(r.status, 'applied', JSON.stringify(r));
  assert.deepStrictEqual(mock.submitted.find((x) => x.id === '211224500002'), {
    id: '211224500002', 'What is your notice period?': '1 Month', 'How many years of experience do you have in C#?': '9',
    'Are you willing to relocate to Gurugram?': 'Yes', 'What is your favourite colour?': 'Blue',
  });

  // Company website and already applied
  engine.approve('naukri:211224500003');
  assert.strictEqual((await engine.applyNext()).status, 'external');
  engine.approve('naukri:211224500004');
  assert.strictEqual((await engine.applyNext()).status, 'already_applied');

  // Never twice: searching again adds nothing, applied jobs stay applied
  assert.strictEqual((await engine.runSearch()).added, 0);
  assert.strictEqual(store.jobs['naukri:211224500001'].status, 'applied');
  assert.strictEqual(engine.approve('naukri:211224500001'), null, 'an applied job cannot be queued again');
});
