'use strict';
// node --test: unit tests, the full workflow against a mock LinkedIn, and security checks.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createMock } = require('./mock-linkedin');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ja-test-'));
process.env.JOB_AUTOPILOT_DATA_DIR = tmp;

let mock, mockSrv, base;
test.before(async () => {
  mock = createMock();
  await new Promise((r) => { mockSrv = mock.app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${mockSrv.address().port}`;
  process.env.LINKEDIN_BASE_URL = base;
});
test.after(async () => {
  await require('../src/browser').closeBrowser();
  mockSrv.close();
  if (!process.env.KEEP_TMP) fs.rmSync(tmp, { recursive: true, force: true }); else console.log('TMP', tmp);
});

const CV_TEXT = `Vimal Kumar
vimal@example.com | +91 98765 43210 | Noida
Senior .NET Developer with 9 years of experience in C#, ASP.NET Core, Angular, Azure AKS, BizTalk, SQL Server.
Senior Software Engineer | Acme Corp | 2019 - Present
Built microservices on Azure Kubernetes and Node.js REST APIs, Docker, TypeScript, SonarQube.
Software Developer - Beta Ltd, 2015-2019. Worked on WCF, Web API, MS SQL, JavaScript.`;

test('answers: only user-provided answers, never guesses', () => {
  const { resolve } = require('../src/answers');
  const ctx = { answers: { phone: '9876543210', totalYears: 9, authorizedToWork: 'Yes', needSponsorship: '', custom: [{ question: 'What is your favourite colour?', answer: 'Blue' }], skillYears: {} },
    profile: { skills: ['C#', '.NET'] } };
  assert.strictEqual(resolve('Mobile phone number', ctx), '9876543210');
  assert.strictEqual(resolve('How many years of work experience do you have with C#?', ctx), '9');
  assert.strictEqual(resolve('How many years of work experience do you have with Java?', ctx), '0');
  assert.strictEqual(resolve('Are you legally authorized to work in India?', ctx), 'Yes');
  assert.strictEqual(resolve('Will you require visa sponsorship?', ctx), null);
  assert.strictEqual(resolve('what is your favourite colour', ctx), 'Blue');
  assert.strictEqual(resolve('Gender', ctx), null);
  assert.strictEqual(resolve('Some random question', ctx), null);
});

test('parses LinkedIn search results', () => {
  const { parseSearch } = require('../src/portals/linkedin');
  const html = '<li><div data-entity-urn="urn:li:jobPosting:555"><h3 class="base-search-card__title">A</h3><h4 class="base-search-card__subtitle">B</h4><span class="job-search-card__location">Noida</span></div></li><li>junk</li>';
  const r = parseSearch(html);
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].portalJobId, '555');
});

test('full workflow: CV -> search -> approval -> apply -> answer -> apply', async () => {
  const { Store } = require('../src/store');
  const { Engine } = require('../src/engine');
  const { PORTALS } = require('../src/portals');
  const { withBrowser } = require('../src/browser');
  const { parseCv } = require('../src/cv');

  const store = new Store();
  const cvPath = path.join(tmp, 'cv.txt');
  fs.writeFileSync(cvPath, CV_TEXT);
  store.data.profile = { ...parseCv(CV_TEXT), cvFile: 'cv.txt' };
  Object.assign(store.settings, { keywords: ['.NET Developer'], locations: ['Noida'], headless: true, minScore: 30, paused: false, applyGapSec: { min: 30, max: 30 } });
  Object.assign(store.answers, { phone: '9876543210', totalYears: 9, authorizedToWork: 'Yes' });
  let clock = Date.parse('2026-12-12T06:00:00Z');
  const engine = new Engine(store, { portals: PORTALS, withBrowser: (fn) => withBrowser(fn, { headless: true }), cvPath: () => cvPath, now: () => clock });

  const s = await engine.runSearch();
  assert.strictEqual(s.added, 3, JSON.stringify(s));
  assert.strictEqual(mock.searches[0].f_AL, 'true');
  assert.strictEqual(mock.searches[0].location, 'Noida, India');
  const j1 = store.jobs['linkedin:1001'];
  assert.ok(j1.score >= 60, `score ${j1.score}`);
  assert.ok(!j1.description.includes('<script>'), 'description plain text');
  assert.strictEqual(j1.status, 'pending_approval');

  // Not signed in: applying stops and the job returns to the queue
  engine.approve('linkedin:1001');
  let r = await engine.applyNext();
  assert.strictEqual(r.status, 'login_required');
  assert.strictEqual(store.jobs['linkedin:1001'].status, 'approved');

  // Sign in (mock)
  await withBrowser((page) => page.goto(`${base}/mock/login-now`), { headless: true });
  assert.strictEqual(await engine.checkLogin('linkedin'), true);

  r = await engine.applyNext();
  assert.strictEqual(r.status, 'applied', JSON.stringify(r));
  const sub = mock.submitted.find((x) => x.id === '1001');
  assert.deepStrictEqual({ phone: sub.phone, yrs: sub.yrs, auth: sub.auth, follow: sub.follow, cv: sub.cv }, { phone: '9876543210', yrs: '9', auth: 'Yes', follow: false, cv: 'cv.txt' });

  // Unknown question: needs_attention, nothing is submitted
  engine.approve('linkedin:1002');
  r = await engine.applyNext();
  assert.strictEqual(r.status, 'needs_attention', JSON.stringify(r));
  assert.deepStrictEqual(r.questions, ['What is your favourite colour?']);
  assert.ok(!mock.submitted.some((x) => x.id === '1002'));

  // Answer it: back to the queue, then applied
  store.answers.custom.push({ question: 'What is your favourite colour?', answer: 'Blue' });
  assert.strictEqual(engine.requeueAnswered(), 1);
  r = await engine.applyNext();
  assert.strictEqual(r.status, 'applied', JSON.stringify(r));
  assert.strictEqual(mock.submitted.find((x) => x.id === '1002').col, 'Blue');

  // No Easy Apply: external
  engine.approve('linkedin:1003');
  r = await engine.applyNext();
  assert.strictEqual(r.status, 'external', JSON.stringify(r));

  // Daily limit
  assert.strictEqual(engine.appliedToday(), 2);
  store.settings.dailyLimit = 2;
  store.jobs['linkedin:1003'].status = 'approved';
  assert.strictEqual(await engine.applyNext(), null, 'limit reached, nothing applied');

  // Auto-approve delay
  store.settings.approveMode = 'auto';
  store.settings.autoApproveDelaySec = 600;
  store.jobs['linkedin:1003'].status = 'pending_approval';
  store.jobs['linkedin:1003'].pendingSince = new Date(clock).toISOString();
  clock += 300 * 1000;
  assert.strictEqual(engine.autoApprove(), 0);
  clock += 301 * 1000;
  assert.strictEqual(engine.autoApprove(), 1);
  assert.strictEqual(store.jobs['linkedin:1003'].history.at(-1).by, 'auto');

  // Searching again adds no duplicates
  assert.strictEqual((await engine.runSearch()).added, 0);
});

test('server security controls', async () => {
  const { Store } = require('../src/store');
  const { Engine } = require('../src/engine');
  const { createApp } = require('../src/server');
  const store = new Store();
  const engine = new Engine(store, { portals: {}, withBrowser: async () => {} });
  const port = 47000 + Math.floor(Math.random() * 1000);
  const { app, token } = createApp({ store, engine, portals: {}, openForLogin: async () => {}, port });
  const srv = await new Promise((r) => { const s = app.listen(port, '127.0.0.1', () => r(s)); });
  const url = `http://127.0.0.1:${port}`;
  const H = { 'X-Requested-With': 'job-autopilot' };
  try {
    assert.strictEqual((await fetch(`${url}/api/state`)).status, 401);
    assert.strictEqual((await fetch(`${url}/?token=wrong`)).status, 401);
    const login = await fetch(`${url}/?token=${token}`, { redirect: 'manual' });
    assert.strictEqual(login.status, 302);
    const ck = login.headers.get('set-cookie');
    assert.match(ck, /HttpOnly/); assert.match(ck, /SameSite=Strict/);
    const cookie = ck.split(';')[0];
    const res = await fetch(`${url}/api/state`, { headers: { cookie } });
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);

    // DNS rebinding: wrong Host header
    const http = require('node:http');
    const status = await new Promise((r) => http.get({ host: '127.0.0.1', port, path: '/api/state', headers: { host: 'evil.com', cookie } }, (x) => r(x.statusCode)));
    assert.strictEqual(status, 421);

    // CSRF: missing header / foreign origin
    assert.strictEqual((await fetch(`${url}/api/pause`, { method: 'POST', headers: { cookie } })).status, 403);
    assert.strictEqual((await fetch(`${url}/api/pause`, { method: 'POST', headers: { cookie, ...H, origin: 'http://evil.com' } })).status, 403);
    assert.strictEqual((await fetch(`${url}/api/pause`, { method: 'POST', headers: { cookie, ...H, 'content-type': 'application/json' }, body: '{"paused":true}' })).status, 200);

    // Validation
    const bad = await fetch(`${url}/api/settings`, { method: 'PUT', headers: { cookie, ...H, 'content-type': 'application/json' }, body: JSON.stringify({ ...store.settings, dailyLimit: 5000 }) });
    assert.strictEqual(bad.status, 400);
    const extra = await fetch(`${url}/api/settings`, { method: 'PUT', headers: { cookie, ...H, 'content-type': 'application/json' }, body: JSON.stringify({ ...store.settings, evil: 1 }) });
    assert.strictEqual(extra.status, 400);
    const good = await fetch(`${url}/api/settings`, { method: 'PUT', headers: { cookie, ...H, 'content-type': 'application/json' }, body: JSON.stringify({ ...store.settings, locations: ['Bengaluru', 'Delhi'] }) });
    assert.strictEqual(good.status, 200);
    assert.deepStrictEqual(store.settings.locations, ['Bengaluru', 'Delhi']);
    assert.strictEqual((await fetch(`${url}/api/jobs/..%2F..%2Fetc/approve`, { method: 'POST', headers: { cookie, ...H } })).status, 400);

    // CV: a text file named .pdf is rejected; a real DOCX is accepted
    const fd1 = new FormData(); fd1.append('cv', new Blob([CV_TEXT]), 'fake.pdf');
    assert.strictEqual((await fetch(`${url}/api/cv`, { method: 'POST', headers: { cookie, ...H }, body: fd1 })).status, 400);
    const docx = path.join(tmp, 'cv.docx');
    execFileSync('python3', ['-I', '-c', 'import sys,docx; d=docx.Document(); [d.add_paragraph(l) for l in sys.argv[2].splitlines()]; d.save(sys.argv[1])', docx, CV_TEXT]);
    const fd2 = new FormData(); fd2.append('cv', new Blob([fs.readFileSync(docx)]), 'My CV.docx');
    const up = await fetch(`${url}/api/cv`, { method: 'POST', headers: { cookie, ...H }, body: fd2 });
    const upj = await up.json();
    assert.strictEqual(up.status, 200, JSON.stringify(upj));
    assert.ok(upj.profile.skills.includes('.NET'));
    assert.strictEqual(upj.profile.name, 'Vimal Kumar');

    // Data files are readable by the owner only
    if (process.platform !== 'win32') {
      assert.strictEqual(fs.statSync(path.join(tmp, 'store.json')).mode & 0o077, 0);
      assert.strictEqual(fs.statSync(path.join(tmp, 'secret.json')).mode & 0o077, 0);
    }
  } finally { srv.close(); }
});
