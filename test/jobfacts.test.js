'use strict';
// Job at a glance, notice fit, form autofill, interview prep pack, layoff news and Telegram daily jobs.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const F = () => import(path.join(__dirname, '..', 'web/js/core/jobfacts.js'));
const NOW = Date.parse('2026-12-22T10:00:00Z');

const JOB = { title: 'Senior .NET Developer', location: 'Noida', experience: '5-9 Yrs', salary: '20-30 Lacs PA',
  description: 'Must have C#, .NET Core, Azure, SQL Server.\nGood to have: Kubernetes, Angular.\nHybrid, 3 days office. Immediate joiners or notice up to 30 days.\nFee required for training.' };

test('notice period and job at a glance', async () => {
  const f = await F();
  assert.strictEqual(f.noticeWanted(JOB), 30);
  assert.strictEqual(f.noticeWanted({ description: 'Only immediate joiners.' }), 0);
  assert.strictEqual(f.noticeWanted({ description: 'Candidates who can join within 2 months' }), 60);
  assert.strictEqual(f.noticeWanted({ description: 'Great team.' }), null);
  assert.strictEqual(f.noticeFit(JOB, 60).level, 'mismatch');
  assert.strictEqual(f.noticeFit(JOB, 30).level, 'fit');
  assert.strictEqual(f.noticeFit(JOB, null), null);
  const g = f.jobSummary(JOB, { years: 9, noticeDays: 60, mySkills: ['C#', '.NET', 'Azure'] });
  const by = Object.fromEntries(g.lines.map((x) => [x.k, x.v]));
  assert.match(by['Must have'], /✓ \.NET.*✓ C#.*✓ Azure/);
  assert.match(by['Must have'], /✗ SQL/);
  assert.match(by['Good to have'], /Kubernetes/);
  assert.ok(!by['Must have'].includes('Kubernetes'), 'nice-to-haves are not must-haves');
  assert.strictEqual(by.Work, 'Hybrid · Noida');
  assert.strictEqual(by.Experience, '5–9 years (fits you)');
  assert.match(by.Notice, /yours is 60 days/);
  assert.strictEqual(by.Pay, '20-30 Lacs PA');
});

test('autofill bookmark and prep pack timing', async () => {
  const f = await F();
  const v = f.autofillValues({ name: 'Vimal Kumar Singh', email: 'v@x.in', city: 'Noida', titles: ['Senior Software Engineer'] }, { phone: '+91 98765-43210', totalYears: 9, noticePeriodDays: 30, currentCtc: 1800000, expectedCtc: 2500000 });
  assert.deepStrictEqual([v.first, v.last, v.phone, v.years, v.notice], ['Vimal', 'Kumar Singh', '+919876543210', 9, 30]);
  const code = f.autofillBookmarklet(v);
  assert.ok(code.startsWith('javascript:'));
  assert.doesNotThrow(() => new Function(decodeURIComponent(code.slice(11))));
  const at = new Date(NOW + 20 * 36e5).toISOString();
  assert.strictEqual(f.prepPackDue({ interviewAt: at }, NOW), true);
  assert.strictEqual(f.prepPackDue({ interviewAt: at, prepPackSentFor: at }, NOW), false, 'once');
  assert.strictEqual(f.prepPackDue({ interviewAt: new Date(NOW + 3 * 36e5).toISOString() }, NOW), false, 'too close');
  assert.strictEqual(f.prepPackDue({ interviewAt: new Date(NOW + 50 * 36e5).toISOString() }, NOW), false, 'too early');
});

test('layoff news: only headlines naming the company and layoffs, last 6 months', async () => {
  const f = await F();
  const arts = f.parseLayoffNews({ articles: [
    { title: 'Acme Tech lays off 500 employees in India', url: 'https://news.example/a', seendate: '20261201T100000Z', domain: 'news.example' },
    { title: 'Acme Tech opens new office', url: 'https://news.example/b', seendate: '20261205T100000Z' },
    { title: 'Other Corp layoffs', url: 'https://news.example/c', seendate: '20261205T100000Z' },
    { title: 'Acme layoffs 2025', url: 'https://news.example/d', seendate: '20250101T100000Z' },
    { title: 'Acme job cuts', url: 'javascript:alert(1)', seendate: '20261205T100000Z' },
  ] }, 'Acme Tech Pvt Ltd', NOW);
  assert.deepStrictEqual(arts.map((a) => [a.title, a.when]), [['Acme Tech lays off 500 employees in India', '2026-12-01']]);
  const { makeNewsHandler } = await import(path.join(__dirname, '..', 'worker/news.js'));
  let asked = '';
  const h = makeNewsHandler({ now: () => NOW, fetchFn: async (u) => { asked = String(u); return new Response(JSON.stringify({ articles: [{ title: 'Acme Tech lays off 500 employees', url: 'https://n.example/x', seendate: '20261210T000000Z', domain: 'n.example' }] })); } });
  const r = await (await h(new Request('https://jobs.privacy360.online/api/news?company=Acme%20Tech%20Pvt%20Ltd'))).json();
  assert.strictEqual(r.articles.length, 1);
  assert.match(decodeURIComponent(asked.replace(/\+/g, ' ')), /"Acme Tech" \(layoff OR layoffs/);
  assert.strictEqual((await h(new Request('https://x.in/api/news?company=%22x%22'))).status, 400);
});

test('Telegram: subscribe, link with /start, daily send, /stop', async () => {
  const T = await import(path.join(__dirname, '..', 'worker/telegram.js'));
  // In-memory Durable Object
  const storage = (() => { const m = new Map(); return { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k), list: async ({ prefix }) => new Map([...m].filter(([k]) => k.startsWith(prefix))) }; })();
  const obj = new T.TelegramStore({ storage }, {});
  const env = { TELEGRAM_BOT_TOKEN: 'tok', TG: { idFromName: () => 'id', get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) } };
  const sent = [];
  let updates = [];
  const fetchFn = async (url, init = {}) => {
    url = String(url);
    if (url.includes('api.telegram.org')) {
      const method = url.split('/').pop();
      const body = JSON.parse(init.body || '{}');
      if (method === 'getMe') return new Response(JSON.stringify({ ok: true, result: { username: 'JobAutopilotBot' } }));
      if (method === 'getUpdates') return new Response(JSON.stringify({ ok: true, result: updates.filter((u) => u.update_id >= (body.offset || 0)) }));
      if (method === 'sendMessage') { sent.push(body); return new Response(JSON.stringify({ ok: true, result: {} })); }
    }
    if (url.includes('naukri.com/jobapi')) return new Response(JSON.stringify({ jobDetails: [{ jobId: '211224500123', title: '.NET Core Developer', companyName: 'Gamma', tagsAndSkills: 'C#,.NET Core,Azure', placeholders: [{ type: 'location', label: 'Noida' }], jdURL: '/job-listings-x-211224500123' }] }));
    if (url.includes('linkedin.com')) return new Response('<li><div data-entity-urn="urn:li:jobPosting:4100000001"><h3 class="base-search-card__title">Java Developer</h3><h4 class="base-search-card__subtitle">Beta</h4><span class="job-search-card__location">Noida</span></div></li>');
    return new Response('', { status: 404 });
  };
  const handle = T.makeTelegramHandler({ fetchFn });
  const post = (p, body) => handle(new Request(`https://jobs.privacy360.online/api/telegram/${p}`, { method: 'POST', body: JSON.stringify(body) }), env);
  assert.deepStrictEqual(await (await handle(new Request('https://jobs.privacy360.online/api/telegram/status'), env)).json(), { ready: true, bot: 'JobAutopilotBot' });
  assert.strictEqual((await handle(new Request('https://x.in/api/telegram/status'), {})).status, 200);
  assert.strictEqual((await post('subscribe', { code: 'abcdef1234567890' })).status, 400, 'titles and cities needed');
  const sub = await (await post('subscribe', { code: 'abcdef1234567890', titles: ['.NET Developer'], cities: ['Noida'], skills: ['C#', '.NET', 'Azure'] })).json();
  assert.strictEqual(sub.link, 'https://t.me/JobAutopilotBot?start=abcdef1234567890');
  updates = [{ update_id: 10, message: { chat: { id: 555 }, text: '/start abcdef1234567890' } }];
  const c = await (await handle(new Request('https://jobs.privacy360.online/api/telegram/claim?code=abcdef1234567890'), env)).json();
  assert.strictEqual(c.linked, true);
  assert.ok(c.token);
  assert.match(sent.at(-1).text, /Linked to Job Autopilot/);

  sent.length = 0;
  await T.morningRun(env, fetchFn);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].chat_id, 555);
  assert.match(sent[0].text, /\.NET Core Developer[\s\S]*skills match/);
  assert.ok(sent[0].text.indexOf('.NET Core Developer') < sent[0].text.indexOf('Java Developer'), 'best skills match first');
  sent.length = 0;
  await T.morningRun(env, fetchFn);
  assert.strictEqual(sent.length, 0, 'the same jobs are not sent twice');

  updates.push({ update_id: 11, message: { chat: { id: 555 }, text: '/stop' } });
  await T.processUpdates(env, fetchFn);
  assert.match(sent.at(-1).text, /Stopped/);
  sent.length = 0;
  await T.morningRun(env, fetchFn);
  assert.strictEqual(sent.length, 0, 'stopped chats get nothing');
  assert.strictEqual((await T.morningRun({}, fetchFn)).sent, 0, 'not set up: does nothing');
  const off = T.makeTelegramHandler({ fetchFn });
  assert.strictEqual((await off(new Request('https://x.in/api/telegram/subscribe', { method: 'POST', body: '{}' }), {})).status, 503);
});

test('browser: job at a glance, notice chip, autofill on a form, prep pack page', async () => {
  const { chromium } = require('playwright');
  const { createServer } = require('../scripts/serve-web');
  const srv = createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ found: false, profile: null, articles: [{ title: 'Acme Ltd lays off 200', url: 'https://n.example/a', when: '2026-12-01', source: 'n.example' }], jobs: [] }) }));
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('#view');
    const id = await page.evaluate((job) => {
      const s = window.__ja.state;
      s.profile = { name: 'Vimal Kumar', email: 'vimal@example.com', skills: ['C#', '.NET', 'Azure'], titles: ['Senior Engineer'], totalYears: 9, city: 'Noida' };
      s.cvText = 'C# .NET Azure';
      Object.assign(s.answers, { noticePeriodDays: 60, phone: '9876543210', totalYears: 9 });
      s.jobs.jx = { id: 'jx', key: 'k', ...job, company: 'Acme Ltd', status: 'interview', score: 80, matched: ['C#'], missing: [], foundAt: new Date().toISOString(), interviewAt: new Date(Date.now() + 20 * 36e5).toISOString() };
      return 'jx';
    }, JOB);
    await page.goto(`${base}#job/${id}`);
    await page.locator('.glance').waitFor();
    const g = await page.locator('.glance').innerText();
    assert.match(g, /Must have[\s\S]*Good to have[\s\S]*Hybrid · Noida[\s\S]*5–9 years \(fits you\)[\s\S]*yours is 60 days/);
    await page.getByText(/Layoff news about Acme Ltd/).waitFor();
    await page.click('a:has-text("Open interview prep pack")');
    await page.getByText('Interview prep: Senior .NET Developer').waitFor();
    assert.match(await page.locator('#view').innerText(), /The job at a glance[\s\S]*Likely questions[\s\S]*Questions to ask them/);

    // Autofill bookmark on an application form
    await page.goto(`${base}#jobs`);
    const href = await page.locator('a.bookmarklet:has-text("Fill application form")').getAttribute('href');
    const form = await browser.newPage();
    await form.setContent('<form><label for="fn">First Name</label><input id="fn"><label>Last name <input name="lname"></label><input placeholder="Email address" id="em"><input aria-label="Mobile number" id="ph"><input name="totalExperience" id="ex"><input name="noticePeriod" id="np"><input id="keep" name="email2" value="keep@me.in"></form>');
    form.on('dialog', (d) => d.accept());
    await form.evaluate((code) => { new Function(decodeURIComponent(code.slice(11)))(); }, href);
    const vals = await form.evaluate(() => ['fn', 'em', 'ph', 'ex', 'np', 'keep'].map((i) => document.getElementById(i).value).concat(document.querySelector('[name=lname]').value));
    assert.deepStrictEqual(vals, ['Vimal', 'vimal@example.com', '9876543210', '9', '60', 'keep@me.in', 'Kumar']);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
