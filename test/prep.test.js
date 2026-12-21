'use strict';
// Company snapshot, CV-based interview questions, answer feedback and the optional AI layer.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const imp = (p) => import(path.join(__dirname, '..', 'web/js', p));

const DAY = 864e5;
const now = Date.parse('2026-12-15T10:00:00Z');
const iso = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();

const jobs = [
  { id: 'a', title: 'Senior .NET Developer', company: 'Infosys Ltd.', description: '5-8 years. C# .NET Azure SQL. Hybrid, Noida.', salary: '₹18-24 LPA', location: 'Noida, India', status: 'applied', appliedAt: iso(20), statusAt: iso(20), foundAt: iso(25), score: 80 },
  { id: 'b', title: '.NET Developer', company: 'INFOSYS LIMITED', description: 'C# .NET Angular. Work from office.', salary: '₹12-16 LPA', location: 'Pune', status: 'interview', appliedAt: iso(40), interviewAt: iso(34), foundAt: iso(45), score: 70 },
  { id: 'c', title: '.NET Developer', company: 'Acme Corp', description: 'C# .NET', salary: '₹20-26 LPA', status: 'new', foundAt: iso(3), score: 60 },
  { id: 'd', title: '.NET Developer', company: 'Beta Pvt Ltd', description: 'C# .NET', salary: '₹22-28 LPA', status: 'new', foundAt: iso(2), score: 55 },
  { id: 'e', title: 'Data Entry', company: 'QuickHire Placement Consultants', description: 'Registration fee of Rs 2000 refundable. Contact on WhatsApp only. No interview, direct joining.', status: 'new', foundAt: iso(1), score: 5 },
];

test('company key, snapshot, pay vs market and replies', async () => {
  const c = await imp('core/company.js');
  assert.strictEqual(c.companyKey('Infosys Ltd.'), c.companyKey('INFOSYS LIMITED'));
  const s = c.companySnapshot(jobs[0], jobs, { profileSkills: ['C#', '.NET'], now, interview: { '.NET': [['Q1', 'a, b']] }, general: [['G1', 'x']] });
  assert.strictEqual(s.openings, 2);
  assert.strictEqual(s.type, 'IT services');
  assert.deepStrictEqual(s.experience, { min: 5, max: 8 });
  assert.ok(s.pay && s.pay.min === 1200000 && s.pay.max === 2400000);
  assert.strictEqual(s.payVerdict, 'below'); // Acme and Beta pay more for the same role
  assert.strictEqual(s.reply.applied, 2);
  assert.strictEqual(s.reply.replied, 1);
  assert.strictEqual(s.reply.avgDays, 6);
  assert.ok(s.skills.some((x) => x.skill === '.NET' && x.have));
  assert.ok(s.links.some((l) => l.group === 'Interview'));
  assert.ok(s.links.every((l) => l.url.startsWith('https://')));
});

test('scam signs and recruitment agencies are flagged', async () => {
  const c = await imp('core/company.js');
  const f = c.redFlags(jobs[4]);
  assert.ok(f.filter((x) => x.level === 'danger').length >= 3);
  assert.deepStrictEqual(c.redFlags(jobs[2]), []);
  assert.ok(c.postedByAgency(jobs[4]));
  assert.ok(c.postedByAgency({ company: 'X', description: 'Hiring for our client, a leading MNC' }));
  assert.strictEqual(c.postedByAgency(jobs[2]), null);
  assert.ok(c.redFlags({ description: '2 years bond, original certificates will be retained' }).every((x) => x.level === 'warn'));
});

test('company directory sorts and marks danger', async () => {
  const c = await imp('core/company.js');
  const d = c.companyDirectory(jobs, { profileSkills: ['C#'], now });
  assert.strictEqual(d.length, 4);
  assert.ok(d.find((x) => x.name.startsWith('QuickHire')).danger);
  assert.strictEqual(c.sortCompanies(d, 'pay')[0].name, 'Beta Pvt Ltd');
  assert.strictEqual(c.sortCompanies(d, 'open')[0].open, 2);
});

const CV = `Vimal Kumar
vimal@example.com | +91 98765 43210 | linkedin.com/in/vimal
Senior Software Engineer at Contoso
- Migrated 40 microservices from .NET Framework to .NET 8 on AKS, reducing hosting cost by 30%
- Built a BizTalk to Azure Logic Apps integration handling 2 lakh messages a day
- Attended meetings`;

test('questions come from the CV and the job, by round', async () => {
  const p = await imp('core/prep.js');
  const hl = p.cvHighlights(CV);
  assert.ok(hl[0].includes('40 microservices'));
  assert.ok(!hl.some((l) => l.includes('Attended')));
  const profile = { skills: ['.NET', 'Azure'], totalYears: 8, companies: ['Contoso'], certifications: ['AZ-204'] };
  const job = { company: 'Infosys', matched: ['.NET'], missing: ['Kubernetes'] };
  const interview = { '.NET': [['What is DI?', 'container, lifetimes']], Azure: [['What is AKS?', 'managed k8s']] };
  const qs = p.cvQuestions(profile, CV, { job, interview, general: [['Tell me about yourself.', 'role, strengths']], hr: [['Notice period?', 'days']], rnd: () => 0.5 });
  assert.ok(qs.some((q) => q.kind === 'cv' && q.q.includes('microservices')));
  assert.ok(qs.some((q) => q.kind === 'gap' && q.skill === 'Kubernetes'));
  assert.ok(qs.length <= 8);
  const hr = p.cvQuestions(profile, CV, { job, interview, general: [['Tell me about yourself.', 'role']], hr: [], round: 'hr' });
  assert.ok(hr.every((q) => q.kind === 'hr'));
  assert.ok(hr.some((q) => q.q.includes('Infosys')));
  const tech = p.cvQuestions(profile, CV, { job, interview, round: 'technical' });
  assert.ok(tech.every((q) => q.kind !== 'hr'));
});

test('answer feedback: strengths, fixes and expected answer', async () => {
  const p = await imp('core/prep.js');
  const cover = 'the built-in container, registering services, transient vs scoped vs singleton lifetimes';
  const good = p.scoreAnswer('In my last project I used the built-in container in ASP.NET Core. I register services in Program.cs and choose the lifetime: transient for light stateless services, scoped for one per request like the DbContext, and singleton for caches. This cut startup bugs by 20% because lifetimes were explicit and every developer on my team of 6 followed one pattern for registering services.', cover);
  const weak = p.scoreAnswer('It injects things.', cover);
  assert.ok(good.score > weak.score);
  assert.ok(good.score >= 7);
  assert.ok(good.strengths.length >= 3);
  assert.ok(weak.improve.some((x) => /short/i.test(x.issue)));
  assert.ok(weak.improve.every((x) => x.fix));
  assert.strictEqual(good.expected.length, 3);
  assert.strictEqual(p.scoreAnswer('', cover).score, 0);
});

test('session summary and personal details removed before AI', async () => {
  const p = await imp('core/prep.js');
  const s = p.sessionSummary([{ skill: '.NET', score: 8 }, { skill: 'SQL', score: 3 }, { skill: 'SQL', score: 5 }]);
  assert.strictEqual(s.answered, 3);
  assert.deepStrictEqual(s.weakest, ['SQL']);
  const r = p.redact(CV);
  assert.ok(!r.includes('vimal@example.com') && !r.includes('98765') && !r.includes('linkedin.com'));
  assert.ok(r.includes('microservices'));
});

test('AI requests: Gemini and Groq shapes, JSON parsing, errors, cleaning', async () => {
  const a = await imp('core/ai.js');
  const gem = { provider: 'gemini', key: 'AIzaSyD-test_key_1234567890abcd', model: '' };
  const groq = { provider: 'groq', key: 'gsk_test1234567890abcdefghij', model: 'llama-3.3-70b-versatile' };
  assert.ok(a.aiReady(gem) && a.aiReady(groq));
  assert.ok(!a.aiReady({ provider: 'gemini', key: 'short' }));
  assert.ok(!a.aiReady({ provider: 'evil', key: 'x'.repeat(30) }));
  const g = a.buildRequest(gem, 'sys', 'hi');
  assert.ok(g.url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent'));
  assert.strictEqual(g.init.headers['x-goog-api-key'], gem.key);
  assert.ok(!g.url.includes(gem.key), 'key must not be in the URL');
  const q = a.buildRequest(groq, 'sys', 'hi');
  assert.strictEqual(q.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.strictEqual(JSON.parse(q.init.body).model, 'llama-3.3-70b-versatile');
  assert.deepStrictEqual(a.parseJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepStrictEqual(a.parseJson('Sure! {"a":2} hope it helps'), { a: 2 });
  assert.throws(() => a.parseJson('nope'));

  const ok = await a.askAI(groq, 's', 'u', { fetchImpl: async (url, init) => {
    assert.strictEqual(init.credentials, 'omit');
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"score":7}' } }] }) };
  } });
  assert.strictEqual(ok.score, 7);
  await assert.rejects(a.askAI(gem, 's', 'u', { fetchImpl: async () => ({ ok: false, status: 429 }) }), /limit/);
  await assert.rejects(a.askAI(gem, 's', 'u', { fetchImpl: async () => { throw new TypeError('x'); } }), /internet/);
  await assert.rejects(a.askAI({ provider: 'gemini', key: '' }, 's', 'u'), /Settings/);

  const gr = a.cleanGrade({ score: 14, strengths: ['a', 5], improve: ['plain', { issue: 'x', fix: 'y' }], expected: 'E', followUp: 'F' });
  assert.strictEqual(gr.score, 10);
  assert.deepStrictEqual(gr.improve, [{ issue: 'plain', fix: '' }, { issue: 'x', fix: 'y' }]);
  const qs = a.cleanQuestions({ questions: [{ q: 'Explain the GC in .NET?', skill: '.NET' }, { q: 'x' }, 'bad'] });
  assert.strictEqual(qs.length, 1);
  assert.ok(qs[0].id.startsWith('ai:'));
  const [, user] = a.questionsPrompt({ cvText: CV, profile: { name: 'Vimal Kumar', skills: ['.NET', 'Azure'], totalYears: 9, companies: ['Contoso'], titles: ['Senior Software Engineer'] } });
  assert.match(user, /9 years of experience; tech stack: \.NET, Azure\./);
  assert.ok(!/vimal|contoso|microservices|Senior Software Engineer/i.test(user), 'only the tech stack and experience go to the AI');
  assert.strictEqual(a.cleanCompany({ known: false, culture: ['a', '', 'b'] }).culture.length, 2);
});

test('Interview page in the browser: company, CV questions, mock with feedback, AI and scam warning', async () => {
  const { createServer } = require('../scripts/serve-web');
  const srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const browser = await require('playwright').chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 860 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    // Fake AI service: no real network, checks what is sent
    let sent = '';
    await ctx.route('https://api.groq.com/**', async (route) => {
      sent = route.request().postData();
      const body = JSON.parse(sent);
      const user = body.messages[1].content;
      const content = /briefing on the employer/.test(user)
        ? { known: true, about: 'Contoso builds cloud software.', culture: ['Supportive teams'], process: ['Two technical rounds'], tips: ['Know Azure well'] }
        : /Evaluate the candidate answer/.test(user)
        ? { score: 6, verdict: 'Decent start', strengths: ['Clear structure'], improve: [{ issue: 'No numbers', fix: 'Add the cost saved' }], expected: 'I migrated 40 services…', followUp: 'How did you test it?' }
        : { questions: [{ q: 'How did you plan the AKS migration?', skill: 'Azure', why: 'From your CV', cover: 'plan, risks, rollback' }] };
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }) });
    });
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('#view .card');
    await page.evaluate(([cv, list]) => {
      const s = window.__ja.state;
      s.profile = { name: 'V', skills: ['.NET', 'C#', 'Azure'], titles: ['Senior Software Engineer'], suggestedKeywords: [], totalYears: 8, companies: ['Contoso'] };
      s.cvText = cv;
      s.jobs = Object.fromEntries(list.map((j) => [j.id, { ...j, matched: ['.NET'], missing: ['Kubernetes'] }]));
    }, [CV, jobs]);

    await page.goto(`${base}#prep/a`);
    await page.waitForSelector('.company-card');
    const card = await page.locator('.company-card').innerText();
    assert.match(card, /IT services/);
    assert.match(card, /Pays below market/);
    assert.match(card, /Replied to you/);
    const qs = await page.locator('.qa').innerText();
    assert.match(qs, /40 microservices/, 'question from a CV line');
    assert.match(qs, /Kubernetes/, 'question about the gap');

    // Mock interview with the offline check
    await page.click('button:has-text("Start mock interview")');
    await page.waitForSelector('#mock-answer');
    await page.fill('#mock-answer', 'I led the migration of 40 services to .NET 8 on AKS. I planned it in waves, my part was the design and the pipelines, and we cut hosting cost by 30%.');
    await page.click('button:has-text("Check my answer")');
    const fb = await page.locator('.feedback').innerText();
    assert.match(fb, /Score: \d+\/10/);
    assert.match(fb, /What you did well/);
    assert.match(fb, /strong answer/);
    await page.click('button:has-text("Next question")');
    await page.click('.mock button:has-text("End")');
    assert.match(await page.locator('.mock').innerText(), /Mock interview finished[\s\S]*Average score/);
    assert.strictEqual(await page.evaluate(() => window.__ja.state.prep.history.length), 1);
    await page.click('.mock button:has-text("Close")');
    assert.match(await page.locator('#view').innerText(), /Your mock interview progress/);

    // "Prepare interview using AI": offline users are asked to sign in with Google first
    const aiPrep = page.locator('.card.ai-prep');
    assert.match(await aiPrep.innerText(), /sign in with your Google account first/i);
    assert.match(await aiPrep.innerText(), /only your tech stack and years of experience[\s\S]*Never sent: your CV, name, phone number, email/);
    assert.ok(await aiPrep.getByRole('button', { name: 'Sign in with Google' }).isVisible());

    // Turn on AI (Groq) in Settings
    await page.goto(`${base}#settings`);
    await page.selectOption('select[aria-label="AI service"]', 'groq');
    await page.fill('input[aria-label="AI key"]', 'gsk_test1234567890abcdefghij');
    await page.click('button:has-text("Save settings")');
    assert.strictEqual(await page.evaluate(() => window.__ja.state.settings.aiProvider), 'groq');

    // Signed in (Online mode) with a key: one button prepares questions and the company briefing
    await page.evaluate(() => { const s = window.__ja.state; s.mode = 'online'; s.cloud = { email: 'vimal@example.com', name: 'Vimal Kumar' }; s.profile.name = 'Vimal Kumar'; });
    await page.goto(`${base}#prep/a`);
    await page.click('button:has-text("Prepare interview using AI")');
    await page.waitForSelector('.qa:has-text("AKS migration")');
    await page.waitForSelector('.company-card:has-text("Contoso builds cloud software.")');
    await page.evaluate(() => { const s = window.__ja.state; s.mode = 'offline'; s.cloud = null; });

    await page.goto(`${base}#prep/a`);
    await page.click('button:has-text("AI questions for my tech stack")');
    await page.waitForSelector('.qa:has-text("AKS migration")');
    assert.ok(!sent.includes('vimal@example.com') && !sent.includes('98765') && !/Vimal/i.test(sent), 'name, email and phone never leave the device');
    assert.ok(!/Contoso|microservices|hosting cost/i.test(JSON.parse(sent).messages[1].content), 'no CV text, employer or project is sent: only tech stack and experience');
    assert.match(JSON.parse(sent).messages[1].content, /8 years of experience; tech stack: \.NET, C#, Azure/);
    await page.click('button:has-text("Start mock interview")');
    await page.fill('#mock-answer', 'I planned it in waves with a rollback for each.');
    await page.click('button:has-text("Check my answer")');
    await page.waitForSelector('.feedback:has-text("AI feedback")');
    const aiFb = await page.locator('.feedback').innerText();
    assert.match(aiFb, /Score: 6\/10[\s\S]*Clear structure[\s\S]*No numbers[\s\S]*Add the cost saved[\s\S]*I migrated 40 services[\s\S]*How did you test it/);

    // Scam listing: warning on the job page
    await page.goto(`${base}#job/e`);
    assert.match(await page.locator('.card', { hasText: 'About QuickHire' }).innerText(), /possible scam signs/);
    // Phone width: no sideways scrolling
    await page.goto(`${base}#prep/a`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
