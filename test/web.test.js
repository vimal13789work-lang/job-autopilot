'use strict';
// Web app tests: pure modules in Node, then the real app in a browser with the job API mocked.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createServer } = require('../scripts/serve-web');

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ja-web-'));
const CV = `Aarav Mehta
aarav.mehta@example.com | +91 98100 00000 | Noida
Senior .NET Developer with 8 years of experience in C#, ASP.NET Core, Angular, Azure AKS, SQL Server.
Senior Software Engineer | Northwind Labs | 2020 - Present
Built microservices on Azure Kubernetes, Node.js REST APIs, Docker, TypeScript, SonarQube.
Software Developer - Contoso Systems, 2016-2020. Worked on Web API, MS SQL and JavaScript.`;
const imp = (p) => import(path.join(ROOT, 'web/js', p));

test('desktop and web use the very same engine (one source, no copies)', async () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-web.js'), '--check'], { stdio: 'pipe' });
  const web = { skills: await imp('core/skills.js'), profile: await imp('core/profile.js'), match: await imp('core/match.js') };
  assert.strictEqual(require('../src/skills').findSkills, web.skills.findSkills);
  assert.strictEqual(require('../src/skills').SKILLS, web.skills.SKILLS);
  assert.strictEqual(require('../src/cv').parseCv, web.profile.parseCv);
  assert.strictEqual(require('../src/cv').sniffType, web.profile.sniffType);
  assert.strictEqual(require('../src/match').scoreJob, web.match.scoreJob);
  assert.ok(parseCvOk(web.profile.parseCv(CV)));
});
const parseCvOk = (p) => p.skills.includes('.NET') && p.titles.length > 0;

test('tailoring is honest and the cover letter uses real data', async () => {
  const { tailorSuggestions, coverLetter } = await imp('core/tailor.js');
  const { parseCv } = await imp('core/profile.js');
  const p = parseCv(CV);
  const job = { title: 'Backend Engineer', company: 'Tailspin', description: 'We need dotnet, C#, Azure, Kafka and Terraform.' };
  const t = tailorSuggestions(job, p, CV);
  assert.ok(t.gaps.includes('Integration') && t.gaps.includes('DevOps'));
  assert.ok(t.suggestions.some((s) => s.type === 'wording' && /dotnet/.test(s.text)));
  assert.ok(t.suggestions.filter((s) => s.type === 'gap').every((s) => /only if/.test(s.text)));
  const letter = coverLetter(job, p, { totalYears: 8, noticePeriodDays: 30, phone: '+919810000000' });
  assert.match(letter, /Backend Engineer position at Tailspin/);
  assert.match(letter, /8 years/);
  assert.match(letter, /notice period is 30 days/);
  assert.doesNotMatch(letter, /Kafka|Terraform/, 'never claims skills the CV lacks');
});

test('insights: skill gap, weekly stats, reminders', async () => {
  const { skillGap, weeklyStats, dueReminders, appliedOn } = await imp('core/insights.js');
  const now = Date.parse('2026-12-12T10:00:00Z');
  const D = 86400000;
  const jobs = [
    { id: 'a', title: 'A', company: 'X', score: 80, missing: ['Kafka', 'AWS'], status: 'applied', foundAt: new Date(now - 10 * D).toISOString(), appliedAt: new Date(now - 8 * D).toISOString() },
    { id: 'b', title: 'B', company: 'Y', score: 70, missing: ['AWS'], status: 'interview', foundAt: new Date(now - 3 * D).toISOString(), appliedAt: new Date(now - 2 * D).toISOString(), interviewAt: new Date(now + D).toISOString() },
    { id: 'c', title: 'C', company: 'Z', score: 30, missing: ['Go'], status: 'new', foundAt: new Date(now).toISOString(), remindAt: new Date(now - 1000).toISOString() },
  ];
  assert.deepStrictEqual(skillGap(jobs).map((g) => [g.skill, g.count]), [['AWS', 2], ['Go', 1], ['Kafka', 1]]);
  const w = weeklyStats(jobs, { now });
  assert.strictEqual(w.totals.applied, 2);
  assert.strictEqual(w.totals.responseRate, 50);
  assert.strictEqual(w.rows.reduce((a, r) => a + r.found, 0), 3);
  const due = dueReminders(jobs, { now, followUpDays: 7 }).map((r) => r.kind).sort();
  assert.deepStrictEqual(due, ['custom', 'follow_up', 'interview']);
  assert.strictEqual(appliedOn(jobs, now - 2 * D), 1);
});

test('encryption round-trip and wrong password', async () => {
  const c = await imp('core/crypto.js');
  const salt = c.randomBytes(16);
  const key = await c.deriveKey('correct horse', salt, 1000);
  const box = await c.encryptJSON(key, { secret: 'my cv' });
  assert.ok(!JSON.stringify(box).includes('my cv'));
  assert.deepStrictEqual(await c.decryptJSON(key, box), { secret: 'my cv' });
  const wrong = await c.deriveKey('wrong', salt, 1000);
  await assert.rejects(c.decryptJSON(wrong, box));
  const big = new Uint8Array(require('node:crypto').randomBytes(3 * 1024 * 1024));
  assert.deepStrictEqual(await c.decryptBytes(key, await c.encryptBytes(key, big)), big);
});

// ---------------- Browser end-to-end ----------------
const FAKE_JOBS = [
  { job_id: 'J1', job_title: 'Senior .NET Developer', employer_name: 'Northwind Labs', job_city: 'Noida', job_state: 'UP', job_description: 'C#, ASP.NET Core, Azure, AKS, SQL Server, Angular', job_apply_link: 'https://example.com/apply/1', job_publisher: 'LinkedIn', job_posted_at_datetime_utc: '2026-12-10T00:00:00Z' },
  { job_id: 'J2', job_title: 'Backend Engineer', employer_name: 'Tailspin Tech', job_city: 'Gurugram', job_state: 'HR', job_description: 'Node.js, TypeScript, Kafka, Kubernetes, AWS', job_apply_link: 'javascript:alert(1)', job_publisher: 'Naukri' },
  { job_id: 'J3', job_title: '<img src=x onerror="window.__xss=1"> Java Developer', employer_name: 'Blue Yonder', job_city: 'Delhi', job_description: 'Java, Spring Boot, AWS', job_apply_link: 'https://example.com/apply/3', job_publisher: 'Indeed' },
];

let srv, browser, base;
test.before(async () => {
  srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  base = `http://127.0.0.1:${srv.address().port}/`;
  browser = await require('playwright').chromium.launch();
  fs.writeFileSync(path.join(tmp, 'cv.txt'), CV);
  execFileSync('python3', ['-I', '-c', 'import sys,docx; d=docx.Document(); [d.add_paragraph(l) for l in sys.argv[2].splitlines()]; d.save(sys.argv[1])', path.join(tmp, 'cv.docx'), CV]);
  execFileSync('python3', ['-I', '-c', [
    'import sys', 'from reportlab.lib.pagesizes import A4', 'from reportlab.pdfgen import canvas',
    'c=canvas.Canvas(sys.argv[1],pagesize=A4); y=800',
    'for l in sys.argv[2].splitlines():', '  c.drawString(40,y,l); y-=18', 'c.save()'].join('\n'), path.join(tmp, 'cv.pdf'), CV]);
});
test.after(async () => { await browser?.close(); srv?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function freshPage() {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const calls = [];
  await ctx.route('https://jsearch.p.rapidapi.com/**', (route) => {
    calls.push({ url: route.request().url(), key: route.request().headers()['x-rapidapi-key'] });
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: FAKE_JOBS }) });
  });
  // Built-in LinkedIn and Naukri search (Cloudflare Worker /api/jobs in production)
  const builtIn = [];
  await ctx.route('**/api/jobs?**', (route) => {
    const u = new URL(route.request().url());
    builtIn.push(Object.fromEntries(u.searchParams));
    const src = u.searchParams.get('source');
    if (src === 'linkedin' && u.searchParams.get('l') === 'Noida') {
      // The same job as on Naukri: shown once, with "Also on"
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ source: src, jobs: [{ sourceId: 'linkedin:4100000777', title: 'Dot Net Core Developer', company: 'Naukri Test Co', location: 'Noida, Uttar Pradesh, India', url: 'https://www.linkedin.com/jobs/view/4100000777/', description: 'C#, .NET Core' }] }) });
    }
    const jobs = src === 'naukri' && u.searchParams.get('l') === 'Noida' ? [{ sourceId: 'naukri:211224500777', title: 'Dot Net Core Developer', company: 'Naukri Test Co', location: 'Noida',
      url: 'https://www.naukri.com/job-listings-dot-net-core-developer-211224500777', description: 'C#, .NET Core, Azure, SQL Server', salary: '12-18 Lacs PA' }] : [];
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ source: src, jobs }) });
  });
  await ctx.route('**/api/news?**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ articles: [] }) }));
  await ctx.route('**/api/telegram/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ready: false, bot: null }) }));
  await ctx.route('**/api/company?**', (route) => {
    const name = new URL(route.request().url()).searchParams.get('name');
    const profile = /northwind/i.test(name) ? { name: 'Northwind Labs', summary: 'Northwind Labs is a software product company.', hq: 'Noida', founded: 2012, employees: 850, employeesYear: 2025, industry: ['software'], website: 'https://northwind.example', source: 'https://en.wikipedia.org/wiki/Northwind_Labs' } : null;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ found: !!profile, profile }) });
  });
  await page.goto(base);
  return { ctx, page, errors, calls, builtIn };
}

async function uploadCv(page, file) {
  await page.goto(`${base}#cv`);
  await page.setInputFiles('input[type=file]', path.join(tmp, file));
  await page.click('button:has-text("Upload")');
  await page.waitForSelector('text=Extracted profile', { timeout: 20000 });
  return page.evaluate(() => window.__ja.state.profile);
}

test('reads PDF and Word CVs in the browser under the strict CSP', async () => {
  for (const f of ['cv.pdf', 'cv.docx']) {
    const { ctx, page, errors } = await freshPage();
    const p = await uploadCv(page, f);
    assert.strictEqual(p.name, 'Aarav Mehta', f);
    assert.ok(p.skills.includes('.NET') && p.skills.includes('Azure'), f);
    assert.strictEqual(p.totalYears, 8, f);
    assert.deepStrictEqual(errors, [], f);
    await ctx.close();
  }
});

test('full journey: search, approve, apply, tailor, reminders, skill gap, backup, lock', async () => {
  const { ctx, page, errors, calls, builtIn } = await freshPage();
  await uploadCv(page, 'cv.txt');

  // Settings: API key, one city
  await page.goto(`${base}#settings`);
  await page.getByLabel('RapidAPI key (JSearch)').fill('test-key-123');
  for (const c of ['Delhi', 'Greater Noida', 'Gurugram', 'Dehradun']) await page.click(`button.pick:has-text("${c}")`);
  await page.click('text=Save settings');
  assert.deepStrictEqual(await page.evaluate(() => window.__ja.state.settings.locations), ['Noida']);

  // Search (mocked API)
  await page.goto(`${base}#jobs`);
  await page.click('#btn-search');
  await page.getByText(/Found \d+ jobs, 4 new/).waitFor({ timeout: 10000 });
  // LinkedIn and Naukri are searched without any key, for every title and city
  assert.ok(builtIn.some((b) => b.source === 'linkedin') && builtIn.some((b) => b.source === 'naukri'), JSON.stringify(builtIn));
  assert.ok(builtIn.every((b) => b.q && b.l && b.age && Object.keys(b).length === 4), 'only title, city and age are sent');
  const twins = await page.evaluate(() => Object.values(window.__ja.state.jobs).filter((j) => j.company === 'Naukri Test Co'));
  assert.strictEqual(twins.length, 1, 'the same job on LinkedIn and Naukri is kept once');
  const nk = twins[0];
  assert.strictEqual(nk.publisher, 'LinkedIn');
  assert.deepStrictEqual(nk.alsoOn.map((x) => x.source), ['Naukri']);
  await page.getByText('Also on: Naukri').first().waitFor();
  // Source health after the search
  await page.locator('.source-health summary').click();
  const health = await page.locator('.source-health').innerText();
  assert.match(health, /Last search by source/);
  assert.match(health, /LinkedIn[\s\S]*Naukri/);
  // Hover on the company logo: the company profile pops up
  const logo = page.locator('.logo-pop[aria-label="About Northwind Labs"]').first();
  await logo.hover();
  await page.locator('.company-pop:visible').getByText('Northwind Labs is a software product company.').waitFor({ timeout: 10000 });
  assert.ok(nk.score > 0);
  assert.ok(calls.length >= 1 && calls.every((c) => c.key === 'test-key-123'));
  assert.match(calls[0].url, /query=.*Noida/);
  const st = await page.evaluate(() => Object.values(window.__ja.state.jobs).map((j) => [j.title, j.status, j.url]));
  assert.ok(st.find((j) => j[0] === 'Senior .NET Developer' && j[1] === 'new'));
  assert.strictEqual(st.find((j) => j[0] === 'Backend Engineer')[2], '', 'javascript: links are dropped');

  // XSS: the malicious title is shown as text
  await page.goto(`${base}#jobs/all`);
  assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
  assert.strictEqual(await page.locator('#view img').count(), 0);

  // Approve + mark applied
  await page.goto(`${base}#jobs/new`);
  const card = page.locator('.card.job', { hasText: 'Senior .NET Developer' });
  await card.locator('button:has-text("Approve")').click();
  await page.goto(`${base}#jobs/shortlisted`);
  await page.locator('.card.job', { hasText: 'Senior .NET Developer' }).locator('button:has-text("Mark applied")').click();
  await page.goto(`${base}#home`);
  await page.waitForSelector('text=Applied today');
  assert.match(await page.locator('.stat', { hasText: 'Applied today' }).innerText(), /1\/10/);

  // Job detail: tailoring + cover letter + interview reminder
  const id = await page.evaluate(() => Object.values(window.__ja.state.jobs).find((j) => j.title === 'Senior .NET Developer').id);
  await page.goto(`${base}#job/${id}`);
  await page.waitForSelector('text=Tailor your CV for this job');
  assert.match(await page.inputValue('textarea.letter'), /Senior \.NET Developer position at Northwind Labs/);
  // Company profile from the public lookup, with size, headquarters and typical pay
  const about = page.locator('.card.about-company');
  await about.getByText('Northwind Labs is a software product company.').waitFor({ timeout: 10000 });
  assert.match(await about.innerText(), /Headquarters: Noida; founded 2012; about 850 employees \(2025\)/);
  assert.match(await about.innerText(), /Typical pay/);
  const soon = new Date(Date.now() + 3600e3 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await page.fill('input[aria-label="Interview date and time"]', soon);
  await page.locator('input[aria-label="Interview date and time"]').dispatchEvent('change');
  await page.goto(`${base}#home`);
  await page.waitForSelector('.tag.interview');

  // Follow-up reminder after 7 days without reply
  await page.evaluate(() => { const j = Object.values(window.__ja.state.jobs).find((x) => x.title === 'Senior .NET Developer'); j.interviewAt = null; j.status = 'applied'; j.appliedAt = new Date(Date.now() - 8 * 864e5).toISOString(); });
  await page.goto(`${base}#jobs`); await page.goto(`${base}#home`);
  await page.waitForSelector('.tag.follow_up');

  // Auto-approve after the delay
  await page.evaluate(() => { const s = window.__ja.state; s.settings.approveMode = 'auto'; s.settings.autoApproveDelaySec = 10;
    for (const j of Object.values(s.jobs)) if (j.status === 'new') j.foundAt = new Date(Date.now() - 20000).toISOString(); window.__ja.tick(); });
  const auto = await page.evaluate(() => Object.values(window.__ja.state.jobs).filter((j) => j.approvedBy === 'auto').length);
  assert.ok(auto >= 1);

  // Skill gap report
  await page.goto(`${base}#skills`);
  await page.waitForSelector('.gap-row');
  assert.match(await page.locator('#view').innerText(), /AWS/);

  // Backup with password -> erase -> restore
  await page.goto(`${base}#data`);
  await page.fill('input[aria-label="Backup password"]', 'backup-pass-1');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download backup")')]);
  const backupPath = path.join(tmp, 'backup.json');
  await dl.saveAs(backupPath);
  const backupText = fs.readFileSync(backupPath, 'utf8');
  assert.ok(!backupText.includes('Northwind') && !backupText.includes('test-key-123'), 'backup is encrypted');
  page.on('dialog', (d) => d.accept());
  await page.click('button:has-text("Erase everything")');
  await page.waitForSelector('.hero');
  assert.strictEqual(await page.evaluate(() => Object.keys(window.__ja.state.jobs).length), 0);
  await page.goto(`${base}#data`);
  await page.setInputFiles('input[aria-label="Backup file"]', backupPath);
  await page.fill('input[aria-label="Restore password"]', 'wrong-pass');
  await page.click('button:has-text("Restore backup")');
  await page.waitForSelector('text=Wrong backup password');
  await page.fill('input[aria-label="Restore password"]', 'backup-pass-1');
  await page.click('button:has-text("Restore backup")');
  await page.waitForSelector('text=Backup restored');
  assert.strictEqual(await page.evaluate(() => Object.keys(window.__ja.state.jobs).length), 4, "3 JSearch jobs + 1 Naukri job");

  // Password lock: data encrypted at rest, wrong password refused
  await page.goto(`${base}#data`);
  await page.fill('input[aria-label="New password"]', 'my-secret-pass');
  await page.fill('input[aria-label="Repeat password"]', 'my-secret-pass');
  await page.click('button:has-text("Set password")');
  await page.waitForSelector('text=Password set');
  const raw = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('job-autopilot'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(JSON.stringify(g.result)); }; }));
  assert.ok(!raw.includes('Northwind') && !raw.includes('test-key-123'), 'state is encrypted in IndexedDB');
  await page.reload();
  await page.waitForSelector('#lock:not([hidden]) input[type=password]');
  await page.fill('#lock input', 'nope');
  await page.click('#lock button');
  await page.waitForSelector('text=Wrong password');
  await page.fill('#lock input', 'my-secret-pass');
  await page.click('#lock button');
  await page.waitForSelector('#app:not([hidden])');
  await page.click('nav a[data-route="home"]');
  await page.waitForSelector('.stats');
  assert.strictEqual(await page.evaluate(() => Object.keys(window.__ja.state.jobs).length), 4);

  assert.deepStrictEqual(errors.filter((e) => !/favicon/.test(e)), []);
  await ctx.close();
});

test('works offline after the first visit (PWA)', async () => {
  const { ctx, page } = await freshPage();
  await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('.hero', { timeout: 10000 });
  await ctx.close();
});

test('new job alerts: automatic checks find new matches and notify', async () => {
  const { ctx, page, errors, calls } = await freshPage();
  await uploadCv(page, 'cv.pdf');
  // Settings: alert interval is validated and saved
  await page.goto(`${base}#settings`);
  await page.selectOption('select[aria-label="Check for new jobs"]', '30');
  assert.match(await page.locator('#view').innerText(), /API calls per check/);
  await page.evaluate(() => {
    const s = window.__ja.state;
    s.keys.rapidApiKey = 'test-key'; s.settings.sources = { jsearch: true, adzuna: false };
    s.settings.locations = ['Noida']; s.settings.autoCheckMin = 30; s.lastSearchAt = new Date(Date.now() - 31 * 60000).toISOString();
  });
  await page.goto(`${base}#home`);
  await page.evaluate(() => window.__ja.tick());
  await page.waitForSelector('#toast:has-text("match your CV")');
  assert.ok(calls.length >= 1, 'searched automatically');
  // Not again before the interval has passed
  const n = calls.length;
  await page.evaluate(() => window.__ja.tick());
  await page.waitForTimeout(300);
  assert.strictEqual(calls.length, n);
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});
