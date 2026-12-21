'use strict';
// Best jobs, not just more jobs: company type, overall rank, best picks, typical pay at the user's level,
// the company profile (Worker /api/company) and the extra job sources (Remotive, Greenhouse, Lever, Jooble, Careerjet).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const R = () => import(path.join(__dirname, '..', 'web/js/core/rank.js'));
const J = () => import(path.join(__dirname, '..', 'worker/jobs.js'));
const C = () => import(path.join(__dirname, '..', 'worker/company.js'));
function fakeCache() { const m = new Map(); return { match: async (k) => m.get(k.url)?.clone(), put: async (k, v) => { m.set(k.url, v); } }; }

test('company type: product, client/service, startup, agency, user override', async () => {
  const { companyKind } = await R();
  assert.strictEqual(companyKind({ company: 'Microsoft India (R&D) Pvt Ltd' }), 'product');
  assert.strictEqual(companyKind({ company: 'Infosys Limited' }), 'service');
  assert.strictEqual(companyKind({ company: 'Acme Labs', description: 'We are a Series B funded startup backed by Accel.' }), 'startup');
  assert.strictEqual(companyKind({ company: 'Nimbus', description: 'Work on our own SaaS platform used by 2,000 businesses.' }), 'product');
  assert.strictEqual(companyKind({ company: 'Orbit Tech', description: 'Deliver client projects for our clients in the US.' }), 'service');
  assert.strictEqual(companyKind({ company: 'TalentBridge Staffing' }), 'agency');
  assert.strictEqual(companyKind({ company: 'Quiet Co', description: 'Build APIs.' }), 'unknown');
  assert.strictEqual(companyKind({ company: 'Quiet Co Pvt Ltd' }, { quiet: 'product' }), 'product');
  assert.strictEqual(companyKind({ company: '' }), 'unknown');
});

test('rank and best picks: match first, preferred type and pay next, daily limit respected', async () => {
  const { bestRank, bestPicks, experienceRange, typicalPay, companyParagraph } = await R();
  const now = Date.parse('2026-12-21T10:00:00Z');
  const jobs = [
    { id: 'a', title: '.NET Developer', company: 'Microsoft', score: 80, salary: '25-40 Lacs PA', experience: '8-12 Yrs', foundAt: '2026-12-21' },
    { id: 'b', title: '.NET Developer', company: 'Infosys', score: 82, salary: '10-14 Lacs PA', experience: '6-10 Yrs', foundAt: '2026-12-21' },
    { id: 'c', title: '.NET Developer', company: 'Small Co', score: 65, salary: '30-35 Lacs PA', foundAt: '2026-12-21' },
    { id: 'd', title: 'Angular Developer', company: 'Microsoft', score: 75, salary: '18-22 Lacs PA', experience: '2-4 Yrs', foundAt: '2026-12-01' },
  ];
  const opts = { preferKinds: ['product'], all: jobs, now };
  assert.ok(bestRank(jobs[0], opts) > bestRank(jobs[1], opts), 'product company with higher pay ranks above a slightly better match at a service company');
  const picks = bestPicks(jobs, { minScore: 70, limit: 2, ...opts });
  assert.strictEqual(picks.length, 2);
  assert.ok(!picks.some((p) => p.job.id === 'c'), 'below 70% is never picked');
  assert.strictEqual(picks[0].job.id, 'a');
  assert.deepStrictEqual(experienceRange('5-9 Yrs'), { min: 5, max: 9 });
  assert.deepStrictEqual(experienceRange('3 to 6 years'), { min: 3, max: 6 });
  assert.deepStrictEqual(experienceRange('5+ years'), { min: 5, max: 10 });
  assert.strictEqual(experienceRange('freshers'), null);

  const pay = typicalPay(jobs[0], jobs, 9);
  assert.deepStrictEqual([pay.company.min, pay.company.max, pay.companyAtLevel], [2500000, 4000000, true], 'only the 8-12 year listing fits 9 years');
  assert.strictEqual(pay.market.n, 2, 'Infosys 6-10 and Small Co (no range) fit; the 2-4 year job does not');
  const none = typicalPay({ company: 'Nobody' }, jobs, 9);
  assert.strictEqual(none.company, null);

  const para = companyParagraph({ summary: 'Acme is an Indian software company.', hq: 'Noida', founded: 2010, employees: 12000, employeesYear: 2024, industry: ['software'] }, 'Product-based');
  assert.match(para, /^Acme is an Indian software company\. Headquarters: Noida; founded 2010; about 12,000 employees \(2024\); industry: software; type: Product-based\.$/);
  assert.strictEqual(companyParagraph(null), '');
});

test('extra job sources parse and filter by keyword and city', async () => {
  const W = await J();
  assert.ok(W.titleMatches('Senior Dot Net Developer', '.NET Developer'));
  assert.ok(W.titleMatches('Software Engineer - C#/.NET', '.NET Developer'));
  assert.ok(!W.titleMatches('Java Developer', '.NET Developer'));
  assert.ok(W.placeMatches('Gurgaon, Haryana', ['Gurugram']));
  assert.ok(W.placeMatches('Remote - India', ['Noida']));
  assert.ok(!W.placeMatches('Berlin, Germany', ['Noida', 'Delhi']));

  const rem = W.parseRemotive({ jobs: [
    { id: 1, url: 'https://remotive.com/1', title: 'Senior .NET Engineer', company_name: 'Far', candidate_required_location: 'Worldwide', publication_date: '2026-12-20T10:00:00', description: '<p>C# and Azure</p>' },
    { id: 2, url: 'https://remotive.com/2', title: '.NET Developer', company_name: 'US only', candidate_required_location: 'USA' },
  ] }, { q: '.NET Developer' });
  assert.deepStrictEqual(rem.map((j) => [j.sourceId, j.location, j.description]), [['remotive:1', 'Remote (Worldwide)', 'C# and Azure']]);

  const gh = W.parseGreenhouse({ jobs: [
    { id: 11, title: 'Backend Engineer (.NET)', absolute_url: 'https://boards.greenhouse.io/acme/jobs/11', location: { name: 'Bengaluru, India' }, updated_at: '2026-12-19T00:00:00Z', content: '&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;' },
    { id: 12, title: '.NET Engineer', absolute_url: 'https://boards.greenhouse.io/acme/jobs/12', location: { name: 'London' } },
    { id: 13, title: 'Designer', absolute_url: 'https://x/13', location: { name: 'Noida' } },
  ] }, { q: '.NET Developer', l: 'Noida, Delhi', board: 'acme' });
  assert.deepStrictEqual(gh.map((j) => j.sourceId), ['greenhouse:acme:11'], 'India allowed, London and other titles dropped');
  assert.strictEqual(gh[0].description, 'Build & ship');

  const lv = W.parseLever([{ id: 'x1', text: '.NET Developer', hostedUrl: 'https://jobs.lever.co/zz/x1', categories: { location: 'Noida' }, createdAt: Date.parse('2026-12-18'), descriptionPlain: 'Plain text' },
    { id: 'x2', text: '.NET Developer', hostedUrl: 'javascript:alert(1)', categories: { location: 'Noida' } }], { q: '.NET Developer', l: 'Noida', board: 'zz' });
  assert.deepStrictEqual(lv.map((j) => [j.sourceId, j.postedAt]), [['lever:zz:x1', '2026-12-18']]);

  const jb = W.parseJooble({ jobs: [{ id: 987654321, title: '.NET Developer', company: 'Co', location: 'Noida', snippet: '<b>C#</b> role', link: 'https://jooble.org/desc/987654321', salary: '₹12 lakh', updated: '2026-12-20T00:00:00' }] });
  assert.deepStrictEqual([jb[0].sourceId, jb[0].publisher, jb[0].description], ['jooble:987654321', 'Jooble', 'C# role']);
  const cj = W.parseCareerjet({ type: 'JOBS', jobs: [{ title: 'Dot Net Developer', company: 'Co', locations: 'Delhi', url: 'https://www.careerjet.co.in/jobad/abc', description: 'x', date: 'Sat, 20 Dec 2026 10:00:00 GMT' }] });
  assert.match(cj[0].sourceId, /^careerjet:\d+$/);
  assert.strictEqual(cj[0].postedAt, '2026-12-20');
});

test('extra sources through the handler: boards, keys in a header, clear errors', async () => {
  const W = await J();
  const seen = [];
  const fetchFn = async (url, opts = {}) => {
    seen.push({ url: String(url), opts });
    if (/greenhouse\.io\/v1\/boards\/acme\//.test(url)) return new Response(JSON.stringify({ jobs: [{ id: 1, title: '.NET Engineer', absolute_url: 'https://boards.greenhouse.io/acme/jobs/1', location: { name: 'Noida' } }] }));
    if (/greenhouse/.test(url)) return new Response('{"status":404}', { status: 404 });
    if (/jooble\.org\/api\/good-key-123/.test(url)) return new Response(JSON.stringify({ jobs: [{ id: 5, title: '.NET Dev', link: 'https://jooble.org/desc/5' }] }));
    if (/jooble/.test(url)) return new Response('', { status: 403 });
    return new Response('{}');
  };
  const handle = W.makeJobsHandler({ cache: fakeCache(), fetchFn });
  const get = (qs, headers = {}) => handle(new Request(`https://jobs.privacy360.online/api/jobs?${qs}`, { headers }));
  let r = await get('source=greenhouse&board=acme&q=.NET Developer&l=Noida, Delhi, Gurugram');
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await r.json()).jobs[0].sourceId, 'greenhouse:acme:1');
  r = await get('source=greenhouse&board=nobody&q=.NET Developer&l=Noida');
  assert.strictEqual(r.status, 502);
  assert.match((await r.json()).message, /board "nobody" was not found/);
  assert.strictEqual((await get('source=greenhouse&board=../etc&q=.NET&l=Noida')).status, 400);
  assert.strictEqual((await get('source=jooble&q=.NET Developer&l=Noida')).status, 400, 'key required');
  r = await get('source=jooble&q=.NET Developer&l=Noida', { 'X-Source-Key': 'good-key-123' });
  assert.strictEqual((await r.json()).jobs.length, 1);
  assert.strictEqual(seen.at(-1).opts.method, 'POST');
  assert.ok(!seen.at(-1).url.includes('q='), 'keyword goes in the body, not the URL');
  r = await get('source=jooble&q=Java Developer&l=Noida', { 'X-Source-Key': 'bad-key-0000' });
  assert.match((await r.json()).message, /did not accept your key/);
});

test('company profile: Wikipedia and Wikidata, wrong matches refused, cached', async () => {
  const C1 = await C();
  assert.ok(C1.sameCompany('Infosys Limited', 'Infosys', 'Indian multinational IT company'));
  assert.ok(!C1.sameCompany('Apple Software Pvt Ltd', 'Apple', 'Fruit of the apple tree'), 'not a business');
  assert.ok(C1.sameCompany('Zoho Corporation Pvt Ltd', 'Zoho Corporation', 'Indian software company'));
  assert.ok(!C1.sameCompany('Nova Systems', 'Supernova', 'Astronomical event'));
  assert.throws(() => C1.cleanName('<script>'));

  const calls = [];
  const fetchFn = async (url) => {
    calls.push(String(url));
    if (/list=search/.test(url)) return new Response(JSON.stringify({ query: { search: [{ title: 'Infosys' }] } }));
    if (/page\/summary\/Infosys/.test(url)) return new Response(JSON.stringify({ title: 'Infosys', type: 'standard', description: 'Indian multinational IT company', extract: 'Infosys Limited is an Indian multinational information technology company.', wikibase_item: 'Q26463', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Infosys' } } }));
    if (/EntityData\/Q26463/.test(url)) return new Response(JSON.stringify({ entities: { Q26463: { claims: {
      P1128: [{ rank: 'normal', mainsnak: { datavalue: { value: { amount: '+300000' } } }, qualifiers: { P585: [{ datavalue: { value: { time: '+2020-01-01T00:00:00Z' } } }] } },
        { rank: 'normal', mainsnak: { datavalue: { value: { amount: '+317240' } } }, qualifiers: { P585: [{ datavalue: { value: { time: '+2024-03-31T00:00:00Z' } } }] } }],
      P571: [{ rank: 'normal', mainsnak: { datavalue: { value: { time: '+1981-07-02T00:00:00Z' } } } }],
      P159: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q1355' } } } }],
      P452: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q11661' } } } }],
      P856: [{ rank: 'normal', mainsnak: { datavalue: { value: 'https://www.infosys.com' } } }],
    } } } }));
    if (/wbgetentities/.test(url)) return new Response(JSON.stringify({ entities: { Q1355: { labels: { en: { value: 'Bengaluru' } } }, Q11661: { labels: { en: { value: 'information technology' } } } } }));
    return new Response('{}', { status: 404 });
  };
  const handle = C1.makeCompanyHandler({ cache: fakeCache(), fetchFn });
  let r = await handle(new Request('https://jobs.privacy360.online/api/company?name=Infosys%20Ltd'));
  const b = await r.json();
  assert.strictEqual(b.found, true);
  assert.deepStrictEqual({ e: b.profile.employees, y: b.profile.employeesYear, f: b.profile.founded, hq: b.profile.hq, ind: b.profile.industry, w: b.profile.website },
    { e: 317240, y: 2024, f: 1981, hq: 'Bengaluru', ind: ['information technology'], w: 'https://www.infosys.com' });
  const n = calls.length;
  r = await handle(new Request('https://jobs.privacy360.online/api/company?name=INFOSYS%20LIMITED'));
  assert.strictEqual(calls.length, n, 'same company served from cache');
  assert.strictEqual((await handle(new Request('https://jobs.privacy360.online/api/company?name=Infosys', { headers: { Origin: 'https://evil.example' } }))).status, 403);

  const nothing = C1.makeCompanyHandler({ fetchFn: async (url) => new Response(JSON.stringify(/list=search/.test(url) ? { query: { search: [{ title: 'Moon' }] } } : { title: 'Moon', description: 'Natural satellite' })) });
  assert.deepStrictEqual(await (await nothing(new Request('https://x.in/api/company?name=Tiny%20Startup'))).json(), { found: false, profile: null });
});

test('same job on several portals is recognised', async () => {
  const { crossKey } = await R();
  const a = crossKey({ title: 'Senior Dot Net Developer', company: 'Acme Technologies Pvt Ltd', location: 'Gurgaon, Haryana' });
  assert.strictEqual(a, crossKey({ title: 'Sr. .NET Developer (Urgent)', company: 'Acme Technologies', location: 'Gurugram' }));
  assert.notStrictEqual(a, crossKey({ title: 'Senior Dot Net Developer', company: 'Acme', location: 'Pune' }), 'another city is another job');
  assert.notStrictEqual(a, crossKey({ title: 'Java Developer', company: 'Acme', location: 'Gurugram' }));
  assert.strictEqual(crossKey({ title: 'Dev', company: '' }), '');
});

test("big companies' career sites: Amazon and Workday, a failing company is skipped", async () => {
  const W = await J();
  const fetchFn = async (url) => {
    url = String(url);
    if (url.startsWith('https://www.amazon.jobs/en/search.json')) return new Response(JSON.stringify({ jobs: [
      { id_icims: '2901234', title: 'Software Dev Engineer II, .NET', company_name: 'Amazon Development Centre (India)', normalized_location: 'Hyderabad, Telangana, IND', country_code: 'IND', posted_date: 'December 19, 2026', job_path: '/en/jobs/2901234/sde-ii', description_short: 'Build services in C#.' },
      { id_icims: '2901235', title: '.NET Engineer', normalized_location: 'Seattle, WA, USA', country_code: 'USA', job_path: '/en/jobs/2901235/x' },
    ] }));
    if (url.includes('nvidia.wd5')) return new Response(JSON.stringify({ total: 2, jobPostings: [
      { title: 'Senior .NET Developer', externalPath: '/job/India-Bengaluru/Senior-NET-Developer_JR1999', locationsText: 'India, Bengaluru', postedOn: 'Posted 2 Days Ago', bulletFields: ['JR1999'] },
      { title: 'Senior .NET Developer', externalPath: '/job/US/x_JR2000', locationsText: 'US, CA, Santa Clara', bulletFields: ['JR2000'] },
    ] }));
    return new Response('nope', { status: 500 });
  };
  const handle = W.makeJobsHandler({ cache: fakeCache(), fetchFn });
  const r = await handle(new Request('https://jobs.privacy360.online/api/jobs?source=bigco&q=.NET Developer&l=Noida, Bengaluru'));
  assert.strictEqual(r.status, 200);
  const { jobs } = await r.json();
  assert.deepStrictEqual(jobs.map((j) => [j.sourceId, j.company, j.publisher]).sort(), [
    ['amazon:2901234', 'Amazon Development Centre (India)', 'Company site'],
    ['workday:nvidia:JR1999', 'NVIDIA', 'Company site'],
  ]);
  assert.strictEqual(jobs.find((j) => j.company === 'NVIDIA').url, 'https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/India-Bengaluru/Senior-NET-Developer_JR1999');
  const down = W.makeJobsHandler({ fetchFn: async () => new Response('', { status: 503 }) });
  assert.strictEqual((await down(new Request('https://x.in/api/jobs?source=bigco&q=.NET Developer&l=Noida'))).status, 502);
});
