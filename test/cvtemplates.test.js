'use strict';
// CV templates: reading sections from a CV, the details that are missing, and the page in a browser
// (field filter, every template renders, View, Download, editing details).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const CV = `Vimal Kumar
vimal@example.com | +91 98765 43210 | Noida
PROFESSIONAL SUMMARY
Senior .NET developer with 9 years building APIs and cloud apps. Led migrations to Azure.
TECHNICAL SKILLS
Languages: C#, TypeScript, SQL
Frameworks: ASP.NET Core, Angular
Cloud: Azure, AKS
EXPERIENCE
Senior Software Engineer | Contoso
Jan 2020 - Present
• Migrated 40 microservices from .NET Framework to .NET 8 on AKS, cutting hosting cost by 30%
• Led a team of 5
Software Engineer, Fabrikam  (Jun 2016 – Dec 2019)
- Built REST APIs in ASP.NET Web API
EDUCATION
B.Tech, Computer Science, AKTU, 2016
CERTIFICATIONS
AZ-204
Languages: English, Hindi`;

test('CV sections, experience entries and missing details', async () => {
  const C = await import(path.join(__dirname, '..', 'web/js/core/cvdoc.js'));
  const d = C.cvDocument({ name: 'Vimal Kumar', email: 'vimal@example.com', phone: '+91 98765 43210', city: 'Noida', titles: ['Senior Software Engineer'], totalYears: 9, skills: ['C#', '.NET', 'Azure', 'Angular', 'SQL', 'AKS'], languages: ['English', 'Hindi'] }, CV);
  assert.strictEqual(d.summary, 'Senior .NET developer with 9 years building APIs and cloud apps. Led migrations to Azure.');
  assert.deepStrictEqual(d.skillGroups.map((g) => g.label), ['Languages', 'Frameworks', 'Cloud'], '"Languages:" inside Skills is a skill group');
  assert.deepStrictEqual(d.experience.map((e) => [e.heading, e.period, e.lines.length]), [
    ['Senior Software Engineer | Contoso', 'Jan 2020 - Present', 2], ['Software Engineer, Fabrikam', 'Jun 2016 – Dec 2019', 1]]);
  assert.deepStrictEqual(d.education, ['B.Tech, Computer Science, AKTU, 2016']);
  assert.deepStrictEqual(d.languages, ['English', 'Hindi']);
  const gaps = C.cvGaps(d).map((g) => g.field);
  assert.ok(gaps.includes('linkedin'), 'LinkedIn missing');
  assert.ok(gaps.includes('experience.1'), 'second job needs more bullets');
  assert.ok(!gaps.includes('summary') && !gaps.includes('phone') && !gaps.includes('numbers'));
  const empty = C.cvGaps(C.cvDocument({}, ''));
  assert.ok(['name', 'email', 'phone', 'summary', 'experience', 'education'].every((f) => empty.some((g) => g.field === f)));
  assert.strictEqual(C.CV_TEMPLATES.filter((t) => t.field === 'it').length, 20, '20 IT templates');
  for (const f of ['ops', 'sales', 'finance', 'hr', 'fresher']) assert.ok(C.CV_TEMPLATES.filter((t) => t.field === f).length >= 2, f);
  assert.strictEqual(new Set(C.CV_TEMPLATES.map((t) => t.id)).size, C.CV_TEMPLATES.length);
  assert.ok(C.CV_TEMPLATES.filter((t) => !t.ats).every((t) => t.style === 'sidebar'));
  const it = C.CV_TEMPLATES.filter((t) => t.field === 'it');
  assert.strictEqual(it.filter((t) => t.pages === 1).length, 10, '10 single-page IT templates');
  assert.strictEqual(it.filter((t) => t.pages === 2).length, 10, '10 multi-page IT templates');
  const many = { ...d, experience: Array.from({ length: 6 }, (_, i) => ({ heading: `Job ${i}`, period: `${2020 - i} - ${2021 - i}`, lines: ['a', 'b', 'c', 'd', 'e'] })) };
  const one = C.fitOnePage(many);
  assert.strictEqual(one.experience.length, 4);
  assert.ok(one.experience.every((e) => e.lines.length === 4));
  assert.deepStrictEqual(one.earlier, ['Job 4 (2016 - 2017)', 'Job 5 (2015 - 2016)']);
  assert.strictEqual(many.experience[0].lines.length, 5, 'the original is not changed');
  assert.deepStrictEqual(C.sectionOrder('fresher').slice(0, 3), ['summary', 'education', 'projects']);
  assert.strictEqual(C.sectionTitle('ops-results', 'skills'), 'Core competencies');
  assert.strictEqual(C.sectionTitle('it-cloud', 'skills'), 'Cloud and DevOps toolkit');
  assert.strictEqual(C.sectionTitle('classic', 'skills'), 'Skills');
});

test('CV templates page in the browser', async () => {
  const { chromium } = require('playwright');
  const { createServer } = require('../scripts/serve-web');
  const srv = createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('#view .card, #view .welcome');
    await page.evaluate((cv) => {
      const s = window.__ja.state;
      s.cvText = cv;
      s.profile = { name: 'Vimal Kumar', email: 'vimal@example.com', phone: '+91 98765 43210', city: 'Noida', titles: ['Senior Software Engineer'], totalYears: 9, skills: ['C#', '.NET', 'Azure', 'Angular', 'SQL', 'AKS'], education: ['B.Tech'] };
    }, CV);
    await page.goto(`${base}#cvt`);
    await page.waitForSelector('.tpl-grid .tpl');
    assert.ok(await page.locator('.tpl').count() >= 20, 'IT is the default filter: 20 IT + general templates');
    assert.match(await page.locator('.tpl').first().innerText(), /Vimal Kumar[\s\S]*Senior Software Engineer \| Contoso[\s\S]*Migrated 40 microservices/);
    assert.strictEqual(await page.locator('#view > .card .cv-paper').count(), 0, 'no separate preview section');

    // Field filter
    await page.click('.pill:has-text("Freshers")');
    const names = await page.locator('.tpl-name').allInnerTexts();
    assert.ok(names.some((n) => /Fresher/.test(n)) && !names.some((n) => /Supply chain|Back-end/.test(n)));
    assert.match(await page.locator('.tpl:has-text("Fresher: education first") .tpl-thumb').innerText(), /Career objective[\s\S]*Education[\s\S]*Internships and experience/i);

    // Length filter
    await page.click('.pill:has-text("All fields")');
    await page.click('.pill:has-text("Single page")');
    assert.ok((await page.locator('.tpl-name').allInnerTexts()).every((n) => /Single page/.test(n)));
    await page.click('.pill:has-text("Any length")');
    await page.click('.pill:has-text("Freshers")');

    // View opens a full preview; Close returns
    await page.locator('.tpl:has-text("Fresher: education first")').getByRole('button', { name: 'View' }).click();
    await page.waitForSelector('.cv-viewer .cv-paper.big');
    assert.match(await page.locator('.cv-viewer .cv-paper.big').innerText(), /Career objective/i);
    await page.click('.cv-viewer button:has-text("Close")');
    assert.strictEqual(await page.locator('.cv-viewer').count(), 0);

    // Download: the print copy holds only the CV
    await page.evaluate(() => { window.print = () => { window.__printed = document.getElementById('print-cvdoc')?.innerText || ''; }; });
    await page.locator('.tpl:has-text("Fresher: education first")').getByRole('button', { name: 'PDF', exact: true }).click();
    await page.waitForFunction(() => window.__printed);
    assert.match(await page.evaluate(() => window.__printed), /Vimal Kumar/);

    // Word: an editable .docx file
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.tpl:has-text("Fresher: education first")').getByRole('button', { name: 'Word', exact: true }).click()]);
    assert.match(dl.suggestedFilename(), /^Vimal_Kumar_Fresher_education_first\.docx$/);
    const bytes = require('node:fs').readFileSync(await dl.path());
    assert.strictEqual(bytes.subarray(0, 2).toString(), 'PK', 'a ZIP (docx) file');
    assert.ok(bytes.includes(Buffer.from('word/document.xml')));

    // Details: LinkedIn is asked for; adding it fills every template and is saved
    assert.match(await page.locator('.cv-details').innerText(), /LinkedIn profile link/);
    await page.fill('input[aria-label="LinkedIn link"]', 'linkedin.com/in/vimal-kumar');
    await page.locator('input[aria-label="LinkedIn link"]').dispatchEvent('change');
    await page.waitForFunction(() => /linkedin\.com\/in\/vimal-kumar/.test(document.querySelector('.tpl-thumb').innerText));
    assert.ok(await page.evaluate(() => window.__ja.state.cvEdits.contact.includes('linkedin.com/in/vimal-kumar')));
    assert.ok(!/LinkedIn profile link/.test(await page.locator('.cv-details').innerText()));
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

test('Word file: valid package with the CV text in order', async () => {
  const D = await import(path.join(__dirname, '..', 'web/js/core/docx.js'));
  const C = await import(path.join(__dirname, '..', 'web/js/core/cvdoc.js'));
  assert.strictEqual(D.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const d = C.cvDocument({ name: 'A & B <Test>', email: 'a@b.in', skills: ['C#'] }, CV);
  const xml = D.cvDocumentXml(d, { order: C.sectionOrder('it-fullstack'), titles: { skills: 'Tech stack' }, accent: '#0f766e' });
  assert.ok(xml.includes('A &amp; B &lt;Test&gt;'), 'text is escaped');
  assert.ok(xml.indexOf('Tech stack') < xml.indexOf('>Experience<') && xml.indexOf('>Experience<') < xml.indexOf('>Education<'), 'template order kept');
  assert.ok(xml.includes('w:color="0F766E"'));
  const zip = D.buildDocx(d, {});
  const buf = Buffer.from(zip);
  assert.strictEqual(buf.readUInt32LE(buf.length - 22), 0x06054b50, 'end of central directory');
  assert.strictEqual(buf.readUInt16LE(buf.length - 12), 6, 'six parts');
});
