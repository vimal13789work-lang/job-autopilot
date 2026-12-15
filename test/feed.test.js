'use strict';
// Course feed: validation of courses-feed.json and the New badge.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const imp = (p) => import(path.join(ROOT, 'web/js', p));

test('the shipped feed is valid and adds only new course ids', async () => {
  const { parseFeed } = await imp('core/feed.js');
  const { COURSES } = await imp('data/courses.js');
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/courses-feed.json'), 'utf8'));
  const { courses, updated } = parseFeed(raw, { knownIds: COURSES.map((c) => c.id) });
  assert.match(updated, /^\d{4}-\d{2}-\d{2}$/);
  assert.strictEqual(courses.length, raw.courses.length, 'every shipped course passes validation');
  assert.ok(courses.some((c) => c.provider === 'Anthropic Academy') && courses.some((c) => c.provider === 'OpenAI Academy'));
});

test('bad feed entries are dropped', async () => {
  const { parseFeed, isNewCourse } = await imp('core/feed.js');
  const ok = { id: 'x-1', title: 'T', provider: 'P', url: 'https://example.com/', skills: ['Python'] };
  const { courses } = parseFeed({ courses: [
    ok, { ...ok }, { ...ok, id: 'x-2', url: 'javascript:alert(1)' }, { ...ok, id: 'x-3', skills: ['NotASkill'] },
    { ...ok, id: 'Bad Id' }, { ...ok, id: 'known' }, null, { ...ok, id: 'x-4', level: 'guru', credential: 'phd', hours: -1 },
  ] }, { knownIds: ['known'] });
  assert.deepStrictEqual(courses.map((c) => c.id), ['x-1', 'x-4']);
  assert.strictEqual(courses[1].level, 'beginner');
  assert.strictEqual(courses[1].credential, 'none');
  assert.strictEqual(courses[1].hours, undefined);
  assert.deepStrictEqual(parseFeed('nonsense').courses, []);
  const now = Date.parse('2026-12-15T00:00:00Z');
  assert.ok(isNewCourse({ addedAt: '2026-11-01' }, now));
  assert.ok(!isNewCourse({ addedAt: '2026-09-01' }, now));
  assert.ok(!isNewCourse({}, now));
});
