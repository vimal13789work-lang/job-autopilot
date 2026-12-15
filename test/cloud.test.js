'use strict';
// Online mode: only the skills summary may leave the device; sign-in fragment parsing.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const imp = (p) => import(path.join(__dirname, '..', 'web/js', p));

test('summary holds skills, titles, cities, keywords and years only', async () => {
  const { primaryData, toCloudFields, fromCloudDoc } = await imp('core/cloud.js');
  const state = {
    profile: { name: 'Aarav', email: 'a@x.com', phone: '+91', skills: ['C#', 'C#', ' Azure ', 5], titles: ['Senior Engineer'], totalYears: 8, rawText: 'secret CV text' },
    settings: { locations: ['Noida'], keywords: ['.NET developer'] }, keys: { jsearch: 'k' }, jobs: { a: {} },
  };
  const p = primaryData(state);
  assert.deepStrictEqual(p, { skills: ['C#', 'Azure'], titles: ['Senior Engineer'], locations: ['Noida'], keywords: ['.NET developer'], totalYears: 8 });
  const wire = JSON.stringify(toCloudFields(p));
  for (const secret of ['Aarav', 'a@x.com', '+91', 'secret CV text', '"k"']) assert.ok(!wire.includes(secret), secret);
  const back = fromCloudDoc({ fields: toCloudFields(p) });
  assert.deepStrictEqual({ ...back, updatedAt: undefined }, { ...p, updatedAt: undefined });
  assert.strictEqual(primaryData({ profile: { skills: Array.from({ length: 200 }, (_, i) => `s${i}`) } }).skills.length, 60);
});

test('Google return fragment is recognised and the auth URL is well formed', async () => {
  const { parseAuthFragment, googleAuthUrl } = await imp('core/cloud.js');
  assert.strictEqual(parseAuthFragment('#jobs/new'), null);
  assert.deepStrictEqual(parseAuthFragment('#state=abc&id_token=t.o.k&authuser=0'), { idToken: 't.o.k', state: 'abc', error: '' });
  assert.strictEqual(parseAuthFragment('#error=access_denied&state=s').error, 'access_denied');
  const u = new URL(googleAuthUrl({ clientId: 'cid', redirectUri: 'https://jobs.privacy360.online/', nonce: 'n', state: 's' }));
  assert.strictEqual(u.origin, 'https://accounts.google.com');
  assert.strictEqual(u.searchParams.get('response_type'), 'id_token');
  assert.strictEqual(u.searchParams.get('nonce'), 'n');
});
