'use strict';
// In-hand salary, auto-archive, saved searches and today's practice questions.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const imp = (p) => import(path.join(__dirname, '..', 'web/js', p));
const NOW = Date.parse('2026-12-15T06:00:00Z');
const ago = (d) => new Date(NOW - d * 86400000).toISOString();

test('income tax, new regime', async () => {
  const A = await imp('core/autoplus.js');
  assert.strictEqual(A.incomeTax(1200000), 0); // rebate up to 12 lakh
  assert.strictEqual(A.incomeTax(1210000), Math.round(10000 * 1.04)); // marginal relief
  assert.strictEqual(A.incomeTax(1600000), Math.round(120000 * 1.04)); // 20k + 40k + 60k
  assert.strictEqual(A.incomeTax(2500000), Math.round(330000 * 1.04));
  assert.strictEqual(A.incomeTax(-5), 0);
});

test('in-hand salary from fixed CTC', async () => {
  const A = await imp('core/autoplus.js');
  assert.strictEqual(A.inHand(0), null);
  const x = A.inHand(1200000);
  assert.strictEqual(x.pf, 72000);
  assert.strictEqual(x.gross, 1128000);
  assert.strictEqual(x.tax, 0);
  assert.strictEqual(x.monthly, Math.round((1128000 - 72000) / 12));
  const y = A.inHand(2000000);
  assert.ok(y.tax > 0 && y.monthly < 2000000 / 12);
});

test('auto-archive rules', async () => {
  const A = await imp('core/autoplus.js');
  assert.strictEqual(A.archiveDue({ status: 'dismissed', statusAt: ago(31) }, 30, NOW), true);
  assert.strictEqual(A.archiveDue({ status: 'rejected', statusAt: ago(5), foundAt: ago(90) }, 30, NOW), false);
  assert.strictEqual(A.archiveDue({ status: 'low_match', foundAt: ago(40) }, 30, NOW), true);
  assert.strictEqual(A.archiveDue({ status: 'new', foundAt: ago(40) }, 30, NOW), false);
  assert.strictEqual(A.archiveDue({ status: 'new', foundAt: ago(46) }, 30, NOW), true);
  assert.strictEqual(A.archiveDue({ status: 'applied', foundAt: ago(400) }, 30, NOW), false);
  assert.strictEqual(A.archiveDue({ status: 'dismissed', foundAt: ago(400), archived: true }, 30, NOW), false);
  assert.strictEqual(A.archiveDue({ status: 'dismissed', foundAt: ago(400) }, 0, NOW), false);
});

test('saved searches count only newer jobs', async () => {
  const A = await imp('core/autoplus.js');
  const { searchJobs } = await imp('core/tracker.js');
  assert.strictEqual(A.savedSearch('   '), null);
  const s = A.savedSearch('  .net   noida ', new Date(NOW));
  assert.strictEqual(s.q, '.net noida');
  const list = [
    { title: '.NET Developer', location: 'Noida', foundAt: ago(-1) },
    { title: '.NET Developer', location: 'Noida', foundAt: ago(2) },
    { title: '.NET Lead', location: 'Noida', foundAt: ago(-1), archived: true },
    { title: 'Java Developer', location: 'Noida', foundAt: ago(-1) },
  ];
  assert.strictEqual(A.savedHits(s, list, searchJobs), 1);
});

test('daily questions are stable for a day and use CV skills', async () => {
  const A = await imp('core/autoplus.js');
  const groups = { SQL: [['q1', 'h'], ['q2', 'h'], ['q3', 'h']], Angular: [['a1', 'h'], ['a2', 'h'], ['a3', 'h'], ['a4', 'h']], Java: [['j1', 'h']] };
  const a = A.dailyQuestions(groups, ['SQL', 'Angular', 'Cobol'], {}, '2026-12-15');
  const b = A.dailyQuestions(groups, ['SQL', 'Angular', 'Cobol'], {}, '2026-12-15');
  assert.deepStrictEqual(a, b);
  assert.strictEqual(a.length, 5);
  assert.ok(a.every((x) => x.skill !== 'Java'));
  const done = Object.fromEntries(['q1', 'q2', 'q3'].map((q) => [`SQL::${q}`, '2026-12-14']));
  const c = A.dailyQuestions(groups, ['SQL', 'Angular'], done, '2026-12-16');
  assert.deepStrictEqual(c.slice(0, 4).map((x) => x.skill), ['Angular', 'Angular', 'Angular', 'Angular']);
  assert.strictEqual(A.dailyQuestions(groups, [], {}, 'x').length, 5); // falls back to all skills
});
