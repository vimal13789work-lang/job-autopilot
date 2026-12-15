'use strict';
// CV reading upgrades, CV health check and portal search links.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const imp = (p) => import(path.join(__dirname, '..', 'web/js', p));
const CV = `Aarav Mehta
aarav@example.com | +91 98100 00000 | Noida | linkedin.com/in/aarav-mehta | github.com/aarav
Professional Summary
Senior .NET Developer building cloud apps.
Experience
Senior Software Engineer | Northwind Labs | Jan 2020 - Present
Software Developer | Contoso Systems | Jun 2016 - Dec 2019
Education
B.Tech in Computer Science, 2016
Certifications
Microsoft Certified: Azure Developer Associate (AZ-204), CKA
Notice period: 30 days
Languages: English, Hindi`;

test('CV details: links, city, education, certifications, companies, notice, languages, years from dates', async () => {
  const { parseCv, workPeriods } = await imp('core/profile.js');
  const p = parseCv(CV);
  assert.strictEqual(p.linkedin, 'linkedin.com/in/aarav-mehta');
  assert.strictEqual(p.github, 'github.com/aarav');
  assert.strictEqual(p.city, 'Noida');
  assert.deepStrictEqual(p.education, ['B.Tech']);
  assert.ok(p.certifications.includes('AZ-204') && p.certifications.includes('CKA'));
  assert.deepStrictEqual(p.companies, ['Northwind Labs', 'Contoso Systems']);
  assert.strictEqual(p.noticePeriodDays, 30);
  assert.deepStrictEqual(p.languages, ['English', 'Hindi']);
  assert.ok(p.totalYears >= 10 && p.currentlyEmployed);
  assert.ok(!p.titles.some((t) => /building|Certified/.test(t)), 'summary sentences and certificates are not job titles');
  // overlapping jobs are not double counted
  const now = new Date('2026-12-15');
  const per = workPeriods('A 2018 - 2020\nB 2019 - 2020', now);
  assert.strictEqual(per.length, 2);
  assert.strictEqual(parseCv('X\nDev | A | 2018 - 2020\nDev | B | 2019 - 2020').totalYears, 3);
  assert.strictEqual(parseCv('Immediate joiner').noticePeriodDays, 0);
});

test('CV health check rewards structure and numbers, flags weak phrases', async () => {
  const { parseCv } = await imp('core/profile.js');
  const { cvHealth, linkedinHeadline, linkedinAbout } = await imp('core/cvcheck.js');
  const weak = 'Asha\nasha@x.com 9810000000\nResponsible for reports etc.';
  const a = cvHealth(weak, parseCv(weak));
  const strong = `${CV}\nSkills\nC#, ASP.NET Core, Azure, SQL Server, Docker, Kubernetes, Angular, TypeScript\nCut API latency by 40% for 2 lakh users; saved 30 hours a month; grew test coverage to 85%\n${'Built and shipped features for enterprise clients. '.repeat(40)}`;
  const b = cvHealth(strong, parseCv(strong));
  assert.ok(b.score > a.score + 30, `${a.score} vs ${b.score}`);
  assert.deepStrictEqual(a.weak.map((w) => w.label), ['Responsible for', 'etc.']);
  const p = parseCv(CV);
  assert.match(linkedinHeadline(p), /Senior Software Engineer · 10\+ yrs/);
  assert.match(linkedinAbout(p), /most recently at Northwind Labs/);
});

test('portal search links for Naukri, LinkedIn and Indeed', async () => {
  const { portalSearchLinks, jobSource } = await imp('core/extras.js');
  const l = portalSearchLinks('.NET Developer', 'Noida', { years: 8 });
  assert.deepStrictEqual(l.map((x) => x.portal), ['Naukri', 'LinkedIn', 'Indeed']);
  assert.match(l[0].url, /^https:\/\/www\.naukri\.com\/dot-net-developer-jobs-in-noida\?k=\.NET\+Developer&l=Noida&experience=8$/);
  assert.ok(l.every((x) => x.url.startsWith('https://')));
  assert.deepStrictEqual(portalSearchLinks(''), []);
  assert.strictEqual(jobSource({ publisher: 'Naukri.com' }), 'Naukri');
  assert.strictEqual(jobSource({ publisher: 'Manual' }), 'Manual');
});
