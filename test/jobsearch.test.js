'use strict';
// Built-in LinkedIn and Naukri search (Cloudflare Worker /api/jobs): parsing, input checks, caching,
// rate limit, origin check and error handling, with a fake fetch (no real site is called).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const imp = () => import(path.join(__dirname, '..', 'worker/jobs.js'));
function fakeCache() { const m = new Map(); return { m, match: async (k) => m.get(k.url)?.clone(), put: async (k, v) => { m.set(k.url, v); } }; }

const LI_SEARCH = `
<li><div class="base-card job-search-card" data-entity-urn="urn:li:jobPosting:4100000001">
  <a class="base-card__full-link" href="https://in.linkedin.com/jobs/view/senior-net-developer-at-acme-4100000001?refId=x"></a>
  <h3 class="base-search-card__title"> Senior .NET Developer </h3>
  <h4 class="base-search-card__subtitle"><a href="#">Acme &amp; Co</a></h4>
  <span class="job-search-card__location"> Noida, Uttar Pradesh, India </span>
  <time class="job-search-card__listdate" datetime="2026-12-19">2 days ago</time></div></li>
<li><div data-entity-urn="urn:li:jobPosting:4100000002"><h3 class="base-search-card__title">Angular Developer</h3>
  <h4 class="base-search-card__subtitle"><a>Beta</a></h4><span class="job-search-card__location">Gurugram</span></div></li>
<li>junk without id</li>`;
const LI_DETAIL = `<section><div class="show-more-less-html__markup">We need <strong>C#</strong>, ASP.NET Core and Azure.<br>SQL Server a plus.<script>alert(1)</script></div>
<button class="show-more-less-html__button">Show more</button><ul class="description__job-criteria-list">
<span class="description__job-criteria-text">Mid-Senior level</span><span class="description__job-criteria-text">Full-time</span></ul></section>`;
const NK = { noOfJobs: 2, jobDetails: [
  { jobId: '211224500123', title: '.NET Core Developer', companyName: 'Gamma Tech', tagsAndSkills: 'C#,.NET Core,Azure,SQL Server',
    placeholders: [{ type: 'experience', label: '5-9 Yrs' }, { type: 'salary', label: '12-20 Lacs PA' }, { type: 'location', label: 'Noida, Delhi / NCR' }],
    jdURL: '/job-listings-net-core-developer-gamma-tech-noida-5-to-9-years-211224500123', jobDescription: '<p>Build APIs with <b>.NET</b></p>', createdDate: Date.parse('2026-12-20') },
  { jobId: '211224500124', title: 'Java Developer', companyName: 'Delta', placeholders: [{ type: 'salary', label: 'Not disclosed' }], jdURL: 'javascript:alert(1)' },
  { jobId: 'bad', title: 'No id' },
] };

test('parsers turn LinkedIn and Naukri pages into clean jobs', async () => {
  const W = await imp();
  const li = W.parseLinkedin(LI_SEARCH);
  assert.strictEqual(li.length, 2);
  assert.deepStrictEqual(li[0], { sourceId: 'linkedin:4100000001', title: 'Senior .NET Developer', company: 'Acme & Co', location: 'Noida, Uttar Pradesh, India',
    postedAt: '2026-12-19', url: 'https://www.linkedin.com/jobs/view/4100000001/', publisher: 'LinkedIn', description: '', salary: null });
  const d = W.parseLinkedinDetail(LI_DETAIL);
  assert.match(d.description, /C# , ASP\.NET Core and Azure\.\nSQL Server a plus\./);
  assert.ok(!/alert|Show more|<|Mid-Senior/.test(d.description), d.description);
  assert.strictEqual(d.seniority, 'Mid-Senior level');

  const nk = W.parseNaukri(NK);
  assert.strictEqual(nk.length, 2);
  assert.strictEqual(nk[0].url, 'https://www.naukri.com/job-listings-net-core-developer-gamma-tech-noida-5-to-9-years-211224500123');
  assert.strictEqual(nk[0].location, 'Noida, Delhi / NCR');
  assert.strictEqual(nk[0].salary, '12-20 Lacs PA');
  assert.strictEqual(nk[0].experience, '5-9 Yrs');
  assert.match(nk[0].description, /Build APIs with \.NET\nSkills: C#, \.NET Core, Azure, SQL Server/);
  assert.strictEqual(nk[1].url, 'https://www.naukri.com/job-listings-211224500124', 'unsafe link replaced');
  assert.strictEqual(nk[1].salary, null);
  assert.deepStrictEqual(W.parseNaukri(null), []);
});

test('search URLs and input checks', async () => {
  const W = await imp();
  const q = W.parseQuery(new URL('https://x.in/api/jobs?source=naukri&q=.NET%20Developer&l=Greater%20Noida&age=day&page=9'));
  assert.deepStrictEqual(q, { source: 'naukri', q: '.NET Developer', l: 'Greater Noida', age: 'day', page: 4 });
  const nu = new URL(W.naukriSearchUrl(q));
  assert.strictEqual(nu.searchParams.get('seoKey'), 'net-developer-jobs-in-greater-noida');
  assert.strictEqual(nu.searchParams.get('jobAge'), '1');
  assert.strictEqual(nu.searchParams.get('pageNo'), '5');
  const lu = new URL(W.linkedinSearchUrl({ q: 'Angular', l: 'Remote', age: 'week', page: 1 }));
  assert.strictEqual(lu.searchParams.get('f_WT'), '2');
  assert.strictEqual(lu.searchParams.get('start'), '10');
  assert.strictEqual(new URL(W.linkedinSearchUrl({ q: 'Angular', l: 'Noida', age: 'week', page: 0 })).searchParams.get('location'), 'Noida, India');
  for (const bad of ['source=indeed&q=ab&l=Delhi', 'source=naukri&q=a&l=Delhi', 'source=naukri&q=ab&l=<x>', `source=linkedin&q=${'a'.repeat(81)}&l=Delhi`]) {
    assert.throws(() => W.parseQuery(new URL(`https://x.in/api/jobs?${bad}`)));
  }
});

test('handler: fetches, caches, rate limits and refuses other sites', async () => {
  const W = await imp();
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url: String(url), headers: opts.headers });
    if (/jobPosting\/4100000001/.test(url)) return new Response(LI_DETAIL);
    if (/jobPosting\//.test(url)) return new Response('', { status: 429 });
    if (/linkedin/.test(url)) return new Response(LI_SEARCH);
    if (/naukri/.test(url)) return new Response(JSON.stringify(NK));
    return new Response('', { status: 404 });
  };
  const cache = fakeCache();
  let clock = Date.parse('2026-12-21T10:00:00Z');
  const handle = W.makeJobsHandler({ cache, fetchFn, now: () => clock });
  const get = (qs, headers = {}) => handle(new Request(`https://jobs.privacy360.online/api/jobs?${qs}`, { headers: { 'CF-Connecting-IP': '1.2.3.4', ...headers } }));

  let r = await get('source=linkedin&q=.NET Developer&l=Noida');
  assert.strictEqual(r.status, 200);
  let body = await r.json();
  assert.strictEqual(body.jobs.length, 2);
  assert.match(body.jobs[0].description, /ASP\.NET Core/);
  assert.strictEqual(body.jobs[1].description, '', 'a failed detail fetch keeps the job');
  const n = calls.length;
  r = await get('source=linkedin&q=.net developer&l=noida');
  assert.strictEqual((await r.json()).jobs.length, 2);
  assert.strictEqual(calls.length, n, 'second identical search served from cache');

  r = await get('source=naukri&q=.NET Developer&l=Noida');
  body = await r.json();
  assert.strictEqual(body.jobs[0].publisher, 'Naukri');
  assert.strictEqual(calls.at(-1).headers.appid, '109');

  assert.strictEqual((await get('source=naukri&q=x&l=Noida')).status, 400);
  assert.strictEqual((await get('source=naukri&q=Java&l=Noida', { Origin: 'https://evil.example' })).status, 403);
  assert.strictEqual((await get('source=naukri&q=Java&l=Noida', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.strictEqual((await handle(new Request('https://jobs.privacy360.online/api/jobs?source=naukri&q=Java&l=Noida', { method: 'POST' }))).status, 405);

  // Rate limit: 40 new searches a minute per IP
  let last;
  for (let i = 0; i < 45; i++) last = await get(`source=naukri&q=Role ${i}&l=Delhi`, { 'CF-Connecting-IP': '9.9.9.9' });
  assert.strictEqual(last.status, 429);
  clock += 61000;
  assert.strictEqual((await get('source=naukri&q=Role new&l=Delhi', { 'CF-Connecting-IP': '9.9.9.9' })).status, 200);

  // Blocked upstream: a clear message, nothing cached
  const blocked = W.makeJobsHandler({ cache: fakeCache(), fetchFn: async () => new Response('<html>captcha</html>', { status: 406 }) });
  r = await blocked(new Request('https://jobs.privacy360.online/api/jobs?source=naukri&q=Java&l=Noida'));
  assert.strictEqual(r.status, 502);
  assert.match((await r.json()).message, /Naukri did not allow/);
  const notJson = W.makeJobsHandler({ fetchFn: async () => new Response('<html>login</html>') });
  assert.strictEqual((await notJson(new Request('https://x.in/api/jobs?source=naukri&q=Java&l=Noida'))).status, 502);
});

test('web app: built-in sources call /api/jobs and keep only safe fields', async () => {
  const S = await import(path.join(__dirname, '..', 'web/js/search.js'));
  assert.ok(S.PROVIDERS.linkedin.ready({}) && S.PROVIDERS.naukri.ready({}));
  const orig = global.fetch;
  let seen;
  global.fetch = async (u) => { seen = new URL(u); return new Response(JSON.stringify({ jobs: [
    { sourceId: 'naukri:211224500123', title: '<b>.NET</b> Dev', company: 'Gamma', location: '', url: 'javascript:alert(1)' },
    { sourceId: 'naukri:211224500125', title: 'API Dev', company: 'Gamma', location: 'Noida', url: 'https://www.naukri.com/job-listings-211224500125', salary: '10 Lacs' },
  ] })); };
  try {
    const list = await S.PROVIDERS.naukri.search({ keyword: '.NET Developer', location: 'Noida', datePosted: 'day' });
    assert.strictEqual(seen.pathname, '/api/jobs');
    assert.strictEqual(seen.searchParams.get('source'), 'naukri');
    assert.strictEqual(seen.searchParams.get('age'), 'day');
    assert.strictEqual(list.length, 1, 'job with an unsafe link is dropped');
    assert.strictEqual(list[0].publisher, 'Naukri');
    global.fetch = async () => new Response(JSON.stringify({ error: 'blocked', message: 'Naukri did not allow the search right now. Try again later.' }), { status: 502 });
    await assert.rejects(S.PROVIDERS.naukri.search({ keyword: 'x', location: 'y' }), /Naukri did not allow/);
  } finally { global.fetch = orig; }
});
