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

test('recruiter links, career sites, digest timing and Gemini key format', async () => {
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
  assert.ok(X.looksLikeGeminiKey('AIza' + 'a'.repeat(35)));
  assert.ok(!X.looksLikeGeminiKey('gsk_' + 'a'.repeat(40)));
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
