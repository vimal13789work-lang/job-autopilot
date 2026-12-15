'use strict';
// Job insights read from listings, and the new message templates.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const imp = (p) => import(path.join(__dirname, '..', 'web/js', p));

test('work mode, experience asked and fit, immediate joiner, salary', async () => {
  const m = await imp('core/jobplus.js');
  assert.strictEqual(m.workMode({ description: 'Hybrid: 3 days in office' }), 'Hybrid');
  assert.strictEqual(m.workMode({ location: 'Remote, India' }), 'Remote');
  assert.strictEqual(m.workMode({ description: 'Work from office, Noida' }), 'On-site');
  assert.deepStrictEqual(m.experienceAsked('3-5 years of experience'), { min: 3, max: 5 });
  assert.deepStrictEqual(m.experienceAsked('Minimum 4 years'), { min: 4, max: null });
  assert.strictEqual(m.experienceFit({ min: 6, max: 8 }, 3).level, 'under');
  assert.strictEqual(m.experienceFit({ min: 1, max: 3 }, 10).level, 'over');
  assert.strictEqual(m.experienceFit({ min: 3, max: 5 }, 4).level, 'fit');
  assert.ok(m.wantsImmediate({ description: 'Immediate joiners preferred' }));
  assert.deepStrictEqual(m.salaryRange('₹12-18 LPA'), { min: 1200000, max: 1800000 });
  assert.deepStrictEqual(m.salaryRange('Rs 80,000 - 1,00,000 per month'), { min: 960000, max: 1200000 });
  assert.strictEqual(m.salaryRange('Competitive'), null);
});

test('duplicates, similar jobs, week report and highlighting', async () => {
  const m = await imp('core/jobplus.js');
  const now = Date.parse('2026-12-15T10:00:00Z');
  const d = (n) => new Date(now - n * 864e5).toISOString();
  const list = [
    { id: 'a', title: 'Senior .NET Developer', company: 'Acme', matched: ['C#', '.NET'], score: 80, foundAt: d(1), status: 'new' },
    { id: 'b', title: '.NET Developer', company: 'ACME', matched: ['C#'], score: 70, foundAt: d(0), status: 'new' },
    { id: 'c', title: 'Java Developer', company: 'Beta', matched: [], score: 40, foundAt: d(9), appliedAt: d(8), status: 'applied' },
  ];
  assert.deepStrictEqual([...m.duplicateIds(list)], ['b']);
  assert.deepStrictEqual(m.similarJobs(list[0], list).map((j) => j.id), ['b']);
  const r = m.weekReport(list, now);
  assert.deepStrictEqual(r.find((x) => x.field === 'foundAt'), { field: 'foundAt', now: 2, before: 1 });
  const parts = m.highlightParts('We use C# and .NET, not C.', ['C#', '.NET']);
  assert.deepStrictEqual(parts.filter((p) => p.hit).map((p) => p.text), ['C#', '.NET']);
  assert.strictEqual(m.postedAgo({ foundAt: d(2) }, now), 2);
});

test('new message templates use only real data', async () => {
  const { draftMessage, MESSAGE_KINDS } = await imp('core/messages.js');
  const job = { title: 'Backend Engineer', company: 'Tailspin', matched: ['Node.js', 'SQL'], offer: { joinBy: '2027-01-15' } };
  const p = { name: 'Aarav Mehta', totalYears: 8 };
  for (const k of ['recruiter', 'negotiate', 'accept']) assert.ok(MESSAGE_KINDS[k]);
  assert.match(draftMessage('recruiter', job, p).body, /8 years of experience with Node\.js, SQL/);
  assert.match(draftMessage('negotiate', job, p).body, /\[your number\]/);
  assert.match(draftMessage('accept', job, p).body, /15 January 2027/);
});
