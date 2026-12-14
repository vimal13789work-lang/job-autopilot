'use strict';
// Message drafts, offer comparison, no-reply applications, answer bank, theme and backup reminder.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { createServer } = require('../scripts/serve-web');

const imp = (p) => import(path.join(__dirname, '..', 'web/js', p));
const NOW = Date.parse('2026-12-14T12:00:00Z');

test('message drafts use only real data and build safe mailto links', async () => {
  const M = await imp('core/messages.js');
  const job = { title: '.NET Developer', company: 'Acme', matched: ['C#', 'Azure', 'SQL', 'Docker'], appliedAt: '2026-12-01T10:00:00Z' };
  const profile = { name: 'Asha Rao', phone: '+91 98765 43210', totalYears: 6 };
  const f = M.draftMessage('followUp', job, profile, { contact: 'Priya Sharma' });
  assert.match(f.subject, /\.NET Developer/);
  assert.match(f.body, /^Hi Priya,/);
  assert.match(f.body, /\.NET Developer at Acme on 1 Dec/);
  assert.match(f.body, /C#, Azure, SQL/);
  assert.doesNotMatch(f.body, /Docker/, 'at most three skills');
  assert.match(f.body, /Regards,\nAsha Rao\n\+91 98765 43210$/);
  assert.match(M.draftMessage('referral', job, profile).body, /^Hello, [\s\S]*6 years of experience/);
  assert.match(M.draftMessage('thankYou', job, {}).body, /Regards$/);
  assert.match(M.draftMessage('withdraw', job, profile).body, /withdraw my application/);
  assert.throws(() => M.draftMessage('nope', job, profile));
  for (const k of Object.keys(M.MESSAGE_KINDS)) assert.ok(M.draftMessage(k, {}, {}).body.length > 40);

  const link = M.mailtoLink('hr@acme.com', { subject: 'Hi & bye', body: 'Line 1\nLine 2' });
  assert.strictEqual(link, 'mailto:hr@acme.com?subject=Hi%20%26%20bye&body=Line%201%0ALine%202');
  assert.ok(M.mailtoLink('bad"addr?x=1', { subject: 's', body: 'b' }).startsWith('mailto:?subject='), 'an invalid address is dropped');
});

test('offers, no-reply applications and the answer bank', async () => {
  const M = await imp('core/messages.js');
  const jobs = [
    { id: 'a', status: 'offer', offer: { fixed: 1200000, variable: 100000, joiningBonus: 50000 } },
    { id: 'b', status: 'offer', offer: { fixed: 1400000 } },
    { id: 'c', status: 'offer' },
    { id: 'd', status: 'applied', offer: { fixed: 9999999 } },
  ];
  const cmp = M.compareOffers(jobs, 1000000);
  assert.deepStrictEqual(cmp.map((o) => [o.job.id, o.total, o.hike, o.best]), [['b', 1400000, 40, true], ['a', 1300000, 30, false]]);
  assert.strictEqual(cmp[1].firstYear, 1350000);
  assert.strictEqual(M.compareOffers(jobs)[0].hike, null);
  assert.strictEqual(M.inr(1350000), '₹13,50,000');
  assert.strictEqual(M.lakh(1400000), '14 LPA');
  assert.strictEqual(M.lakh(1350000), '13.50 LPA');
  assert.deepStrictEqual(M.sanitizeOffer({ fixed: '1500000.4', variable: '-5', officeDays: '9', joinBy: '2027-01-15', deadline: 'soon', extra: 'x' }), { fixed: 1500000, officeDays: 7, joinBy: '2027-01-15' });

  assert.strictEqual(M.noReply({ status: 'applied', appliedAt: '2026-11-20T12:00:00Z' }, 21, NOW), 24);
  assert.strictEqual(M.noReply({ status: 'applied', appliedAt: '2026-12-01T12:00:00Z' }, 21, NOW), 0);
  assert.strictEqual(M.noReply({ status: 'interview', appliedAt: '2026-10-01T12:00:00Z' }, 21, NOW), 0);

  assert.strictEqual(M.answerBankText({ expectedCtc: 1800000, relocate: 'Yes, within NCR', whyChange: ' ' }), 'Expected CTC: ₹18,00,000 (18 LPA)\nOpen to relocation?: Yes, within NCR');
});

test('messages, offers, answer bank, theme and backup reminder in the browser', async () => {
  const srv = createServer({ licensing: false }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const browser = await require('playwright').chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    const base = `http://127.0.0.1:${srv.address().port}/`;
    await page.goto(base);
    await page.waitForSelector('#view .card');
    await page.evaluate(() => {
      const s = window.__ja.state;
      const old = new Date(Date.now() - 40 * 86400000).toISOString();
      s.profile = { name: 'Asha Rao', skills: ['C#', 'Azure'], titles: [], suggestedKeywords: [] };
      s.jobs = {
        a: { id: 'a', title: '.NET Developer', company: 'Acme', score: 80, status: 'applied', appliedAt: old, foundAt: old, matched: ['C#'], missing: [] },
        o1: { id: 'o1', title: 'Azure Dev', company: 'Beta', score: 70, status: 'offer', foundAt: old, matched: ['Azure'], missing: [] },
        o2: { id: 'o2', title: 'Backend Dev', company: 'Gamma', score: 60, status: 'offer', foundAt: old, matched: [], missing: [], offer: { fixed: 1500000 } },
      };
    });

    // Home: backup reminder until a backup is made
    await page.goto(`${base}#jobs`); await page.goto(`${base}#home`);
    assert.match(await page.locator('#view').innerText(), /You have not made a backup yet/);

    // Applied: no-reply chip and closing old applications
    await page.goto(`${base}#jobs/applied`);
    assert.match(await page.locator('.job').innerText(), /No reply in 40 days/);
    await page.click('button:has-text("Close applications with no reply")');
    assert.strictEqual(await page.evaluate(() => window.__ja.state.jobs.a.status), 'rejected');

    // Messages on the job page
    await page.goto(`${base}#job/a`);
    await page.click('summary:has-text("Messages")');
    await page.fill('input[aria-label="Contact name"]', 'Priya Sharma');
    await page.locator('input[aria-label="Contact name"]').dispatchEvent('change');
    await page.fill('input[aria-label="Contact email"]', 'priya@acme.com');
    await page.locator('input[aria-label="Contact email"]').dispatchEvent('change');
    assert.match(await page.inputValue('textarea[aria-label="Message text"]'), /^Hi Priya,[\s\S]*Asha Rao/);
    assert.match(await page.getAttribute('a:has-text("Open in email")', 'href'), /^mailto:priya@acme\.com\?subject=/);
    await page.selectOption('select[aria-label="Message type"]', 'thankYou');
    assert.match(await page.inputValue('input[aria-label="Message subject"]'), /^Thank you/);

    // Offer details and comparison
    await page.goto(`${base}#job/o1`);
    await page.fill('input[aria-label="Fixed pay (₹ per year)"]', '1300000');
    await page.locator('input[aria-label="Fixed pay (₹ per year)"]').dispatchEvent('change');
    await page.fill('input[aria-label="Variable / bonus (₹ per year)"]', '300000');
    await page.locator('input[aria-label="Variable / bonus (₹ per year)"]').dispatchEvent('change');
    await page.click('button:has-text("Save offer")');
    assert.match(await page.locator('#view').innerText(), /Yearly CTC ₹16,00,000 \(16 LPA\)/);
    await page.goto(`${base}#cv`);
    await page.fill('input[aria-label="Current CTC (₹ per year)"]', '1000000');
    await page.locator('input[aria-label="Current CTC (₹ per year)"]').dispatchEvent('change');
    await page.goto(`${base}#jobs/offer`);
    const table = await page.locator('table.compare').innerText();
    assert.match(table, /Beta ★[\s\S]*Gamma/);
    assert.match(table, /Hike on current CTC\s+60%\s+50%/);

    // Theme
    await page.goto(`${base}#settings`);
    await page.selectOption('select[aria-label="Theme"]', 'dark');
    assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(15, 18, 22)');
    await page.waitForTimeout(300);
    await page.reload(); await page.waitForSelector('#view .card');
    assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');

    // Backup clears the reminder
    await page.goto(`${base}#data`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download backup")')]);
    assert.ok(dl);
    await page.goto(`${base}#home`);
    assert.doesNotMatch(await page.locator('#view').innerText(), /backup yet/);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
