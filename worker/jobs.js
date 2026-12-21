// Built-in job search for the web app: GET /api/jobs?source=<source>&q=<title>&l=<city>&age=day|week|month[&board=<company>]
// Sources: LinkedIn and Naukri (public listings), Remotive (remote jobs), Greenhouse and Lever (company career
// boards), all without a key; Jooble and Careerjet with the user's own free key, sent in the X-Source-Key header.
// Browsers cannot call LinkedIn or Naukri directly (CORS), so the Worker fetches their PUBLIC job listings
// (signed out, no user account or password involved) and returns a small, cleaned JSON list.
// Results are cached for 30 minutes per search, and each visitor IP is rate limited, to stay polite and free.
// No user data is sent here: only the job title, city and age filter typed in the app's settings.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TPR = { day: 'r86400', week: 'r604800', month: 'r2592000' };
const AGE = { day: 1, week: 7, month: 30 };
const CACHE_SEC = 1800;
const PER_MINUTE = 40;
const DETAILS_MAX = 10;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decode = (s) => String(s || '').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
export const plain = (html) => decode(String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' '))
  .replace(/[ \t\r\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const one = (s) => plain(s).replace(/\s+/g, ' ').trim();
const pick = (html, re) => (html.match(re) || [])[1] || '';

// ---------- Input ----------
// linkedin, naukri, careerjet, jooble: one city per call. remotive (remote jobs), greenhouse and lever
// (company career boards): all cities in one call, comma separated, filtered here.
export const SOURCES = ['linkedin', 'naukri', 'careerjet', 'jooble', 'remotive', 'greenhouse', 'lever', 'bigco'];
const MULTI_CITY = new Set(['remotive', 'greenhouse', 'lever', 'bigco']);
export function parseQuery(url, headers = new Headers()) {
  const p = url.searchParams;
  const source = p.get('source');
  if (!SOURCES.includes(source)) throw new Error('bad source');
  const q = (p.get('q') || '').replace(/\s+/g, ' ').trim();
  const l = (p.get('l') || '').replace(/\s+/g, ' ').trim();
  if (q.length < 2 || q.length > 80 || /[<>{}]/.test(q)) throw new Error('bad keyword');
  const maxL = MULTI_CITY.has(source) ? 400 : 60;
  if (l.length < 2 || l.length > maxL || /[<>{}]/.test(l)) throw new Error('bad location');
  const age = ['day', 'week', 'month'].includes(p.get('age')) ? p.get('age') : 'week';
  const page = Math.max(0, Math.min(4, Number.parseInt(p.get('page') || '0', 10) || 0));
  const out = { source, q, l, age, page };
  if (source === 'greenhouse' || source === 'lever') {
    const board = (p.get('board') || '').toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(board)) throw new Error('bad board');
    out.board = board;
  }
  if (source === 'jooble' || source === 'careerjet') {
    const key = headers.get('X-Source-Key') || '';
    if (!/^[\w-]{8,80}$/.test(key)) throw new Error('missing key');
    out.key = key;
  }
  return out;
}

// ---------- LinkedIn (public, signed-out listings) ----------
export function linkedinSearchUrl({ q, l, age, page }) {
  const u = new URL('https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search');
  u.searchParams.set('keywords', q);
  u.searchParams.set('location', /remote/i.test(l) ? 'India' : l.includes(',') ? l : `${l}, India`);
  if (/remote/i.test(l)) u.searchParams.set('f_WT', '2');
  u.searchParams.set('f_TPR', TPR[age]);
  u.searchParams.set('start', String(page * 10));
  return u.toString();
}

export function parseLinkedin(html) {
  const out = [];
  for (const card of String(html || '').split(/<li[\s>]/i).slice(1)) {
    const id = pick(card, /urn:li:jobPosting:(\d{5,20})/) || pick(card, /\/jobs\/view\/[^"?]*?(\d{6,20})(?:[/?"]|$)/);
    const title = one(pick(card, /<h3[^>]*base-search-card__title[^>]*>([\s\S]*?)<\/h3>/i));
    if (!id || !title) continue;
    out.push({
      sourceId: `linkedin:${id}`,
      title,
      company: one(pick(card, /<h4[^>]*base-search-card__subtitle[^>]*>([\s\S]*?)<\/h4>/i)),
      location: one(pick(card, /<span[^>]*job-search-card__location[^>]*>([\s\S]*?)<\/span>/i)),
      postedAt: pick(card, /<time[^>]*datetime="(\d{4}-\d{2}-\d{2})"/i) || null,
      url: `https://www.linkedin.com/jobs/view/${id}/`,
      publisher: 'LinkedIn',
      description: '',
      salary: one(pick(card, /<span[^>]*job-search-card__salary-info[^>]*>([\s\S]*?)<\/span>/i)) || null,
    });
  }
  return out;
}

export function parseLinkedinDetail(html) {
  const start = html.search(/show-more-less-html__markup|description__text/i);
  if (start < 0) return { description: '', seniority: '', employmentType: '' };
  const from = html.indexOf('>', start) + 1;
  const end = html.search(/<button[^>]*show-more-less-html__button|<ul[^>]*description__job-criteria-list/i);
  const description = plain(html.slice(from, end > from ? end : from + 20000)).slice(0, 12000);
  const crit = [...html.matchAll(/<span[^>]*description__job-criteria-text[^>]*>([\s\S]*?)<\/span>/gi)].map((m) => one(m[1]));
  return { description, seniority: crit[0] || '', employmentType: crit[1] || '' };
}

// ---------- Naukri (public search) ----------
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function naukriSearchUrl({ q, l, age, page }) {
  const remote = /remote|work from home|wfh/i.test(l);
  const u = new URL('https://www.naukri.com/jobapi/v3/search');
  u.searchParams.set('noOfResults', '20');
  u.searchParams.set('urlType', 'search_by_key_loc');
  u.searchParams.set('searchType', 'adv');
  u.searchParams.set('keyword', q);
  if (remote) u.searchParams.set('wfhType', '2'); else u.searchParams.set('location', l);
  u.searchParams.set('pageNo', String(page + 1));
  u.searchParams.set('jobAge', String(AGE[age]));
  u.searchParams.set('k', q);
  if (!remote) u.searchParams.set('l', l);
  u.searchParams.set('seoKey', remote ? `${slug(q)}-jobs` : `${slug(q)}-jobs-in-${slug(l)}`);
  u.searchParams.set('src', 'jobsearchDesk');
  return u.toString();
}

export function parseNaukri(json) {
  const list = Array.isArray(json?.jobDetails) ? json.jobDetails : [];
  const ph = (j, type) => one((j.placeholders || []).find((x) => x.type === type)?.label);
  const out = [];
  for (const j of list) {
    const id = String(j.jobId || '').match(/^\d{6,20}$/)?.[0];
    const title = one(j.title);
    if (!id || !title) continue;
    const href = String(j.jdURL || '');
    const skills = one(j.tagsAndSkills).split(',').map((s) => s.trim()).filter(Boolean);
    const salary = ph(j, 'salary');
    out.push({
      sourceId: `naukri:${id}`,
      title,
      company: one(j.companyName),
      location: ph(j, 'location'),
      experience: ph(j, 'experience'),
      postedAt: Number.isFinite(j.createdDate) ? new Date(j.createdDate).toISOString().slice(0, 10) : null,
      url: /^\/job-listings-[\w-]+$/.test(href) ? `https://www.naukri.com${href}` : `https://www.naukri.com/job-listings-${id}`,
      publisher: 'Naukri',
      description: [plain(j.jobDescription), skills.length ? `Skills: ${skills.join(', ')}` : ''].filter(Boolean).join('\n').slice(0, 12000),
      salary: salary && !/not disclosed/i.test(salary) ? salary : null,
    });
  }
  return out;
}

// ---------- Other free sources ----------
const STOP = new Set(['developer', 'engineer', 'senior', 'sr', 'junior', 'jr', 'lead', 'and', 'the', 'of', 'for', 'software', 'specialist']);
// The title must contain the keyword's main words (".NET Developer" -> ".net")
export function titleMatches(title, q) {
  const t = String(title || '').toLowerCase();
  const words = q.toLowerCase().split(/[\s/,]+/).filter((w) => w.length >= 2 && !STOP.has(w));
  if (!words.length) return t.includes(q.toLowerCase());
  return words.every((w) => t.includes(w) || (w === '.net' && /dot\s*net|\.net|c#/.test(t)) || (w === 'c#' && /c#|\.net/.test(t)));
}
// The job's location is one of the user's cities, India in general, or remote
export function placeMatches(loc, cities) {
  const x = String(loc || '').toLowerCase();
  if (!x) return false;
  if (/\b(remote|anywhere|worldwide|india|apac|asia)\b/.test(x)) return true;
  return cities.some((c) => { const k = c.toLowerCase().replace(/^greater\s+/, ''); return x.includes(k) || (k === 'gurugram' && x.includes('gurgaon')) || (k === 'gurgaon' && x.includes('gurugram')) || (k === 'bengaluru' && x.includes('bangalore')); });
}
const cityList = (l) => l.split(',').map((c) => c.trim()).filter(Boolean).slice(0, 20);
const day = (v) => { const t = typeof v === 'number' ? v : Date.parse(v || ''); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; };
const httpsOnly = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; } };

export function parseRemotive(json, { q }) {
  return (json?.jobs || []).filter((j) => /\b(india|worldwide|anywhere|asia|apac|global)\b/i.test(j.candidate_required_location || '') && titleMatches(j.title, q)).map((j) => ({
    sourceId: `remotive:${j.id}`, title: one(j.title), company: one(j.company_name), location: `Remote (${one(j.candidate_required_location)})`,
    postedAt: day(j.publication_date), url: httpsOnly(j.url), publisher: 'Remotive', description: plain(j.description).slice(0, 12000), salary: one(j.salary) || null,
  })).filter((j) => j.url);
}
export function parseGreenhouse(json, { q, l, board }) {
  const cities = cityList(l);
  return (json?.jobs || []).filter((j) => titleMatches(j.title, q) && placeMatches(j.location?.name, cities)).map((j) => ({
    sourceId: `greenhouse:${board}:${j.id}`, title: one(j.title), company: one(j.company_name || board), location: one(j.location?.name),
    postedAt: day(j.updated_at), url: httpsOnly(j.absolute_url), publisher: 'Greenhouse', description: plain(decode(j.content || '')).slice(0, 12000), salary: null,
  })).filter((j) => j.url);
}
export function parseLever(json, { q, l, board }) {
  const cities = cityList(l);
  return (Array.isArray(json) ? json : []).filter((j) => titleMatches(j.text, q) && placeMatches([j.categories?.location, ...(j.categories?.allLocations || []), j.workplaceType === 'remote' ? 'remote' : ''].join(' '), cities)).map((j) => ({
    sourceId: `lever:${board}:${j.id}`, title: one(j.text), company: board, location: one(j.categories?.location), postedAt: day(j.createdAt),
    url: httpsOnly(j.hostedUrl), publisher: 'Lever', description: String(j.descriptionPlain || plain(j.description)).slice(0, 12000), salary: null,
  })).filter((j) => j.url);
}
export function parseJooble(json) {
  return (json?.jobs || []).map((j) => ({
    sourceId: `jooble:${String(j.id).replace(/\D/g, '').slice(0, 20)}`, title: one(j.title), company: one(j.company), location: one(j.location),
    postedAt: day(j.updated), url: httpsOnly(j.link), publisher: 'Jooble', description: plain(j.snippet).slice(0, 12000), salary: one(j.salary) || null,
  })).filter((j) => j.url && j.title && j.sourceId !== 'jooble:');
}
export function parseCareerjet(json) {
  return (json?.jobs || []).map((j) => ({
    sourceId: `careerjet:${String(j.url || '').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`, title: one(j.title), company: one(j.company),
    location: one(j.locations), postedAt: day(j.date), url: httpsOnly(j.url), publisher: 'Careerjet', description: plain(j.description).slice(0, 12000), salary: one(j.salary) || null,
  })).filter((j) => j.url && j.title);
}

// ---------- Big companies' own career sites ----------
// Amazon's public job search, and companies whose careers site runs on Workday (public JSON used by
// their own careers page). One call searches them all; a company that fails is skipped.
export const BIG_COMPANIES = [
  { name: 'NVIDIA', host: 'nvidia.wd5.myworkdayjobs.com', tenant: 'nvidia', site: 'NVIDIAExternalCareerSite' },
  { name: 'Salesforce', host: 'salesforce.wd12.myworkdayjobs.com', tenant: 'salesforce', site: 'External_Career_Site' },
  { name: 'Adobe', host: 'adobe.wd5.myworkdayjobs.com', tenant: 'adobe', site: 'external_experienced' },
  { name: 'Walmart Global Tech', host: 'walmart.wd5.myworkdayjobs.com', tenant: 'walmart', site: 'WalmartExternal' },
  { name: 'Intel', host: 'intel.wd1.myworkdayjobs.com', tenant: 'intel', site: 'External' },
  { name: 'Mastercard', host: 'mastercard.wd1.myworkdayjobs.com', tenant: 'mastercard', site: 'CorporateCareers' },
  { name: 'PayPal', host: 'paypal.wd1.myworkdayjobs.com', tenant: 'paypal', site: 'jobs' },
  { name: 'Dell Technologies', host: 'dell.wd1.myworkdayjobs.com', tenant: 'dell', site: 'External' },
];

export function parseWorkday(json, co, { q, l }) {
  const cities = cityList(l);
  return (json?.jobPostings || []).filter((j) => titleMatches(j.title, q) && placeMatches(j.locationsText, cities)).map((j) => ({
    sourceId: `workday:${co.tenant}:${String(j.bulletFields?.[0] || j.externalPath || '').replace(/[^\w-]/g, '').slice(-40)}`,
    title: one(j.title), company: co.name, location: one(j.locationsText), postedAt: null,
    url: /^\/job\//.test(j.externalPath || '') ? `https://${co.host}/en-US/${co.site}${j.externalPath}` : '',
    publisher: 'Company site', description: '', salary: null, posted: one(j.postedOn),
  })).filter((j) => j.url && j.sourceId.length > 12);
}

export function parseAmazon(json, { q, l }) {
  const cities = cityList(l);
  return (json?.jobs || []).filter((j) => titleMatches(j.title, q) && placeMatches(`${j.normalized_location || ''} ${j.location || ''} ${j.country_code === 'IND' ? 'India' : ''}`, cities)).map((j) => ({
    sourceId: `amazon:${String(j.id_icims || j.id || '').replace(/\D/g, '')}`, title: one(j.title), company: one(j.company_name) || 'Amazon',
    location: one(j.normalized_location || j.location), postedAt: day(j.posted_date), url: /^\/[\w/-]+$/.test(j.job_path || '') ? `https://www.amazon.jobs${j.job_path}` : '',
    publisher: 'Company site', description: [plain(j.description_short), j.basic_qualifications ? `Qualifications: ${plain(j.basic_qualifications)}` : ''].filter(Boolean).join('\n').slice(0, 12000), salary: null,
  })).filter((j) => j.url && j.sourceId !== 'amazon:');
}

async function bigCompanies(fetchFn, query) {
  const tasks = [
    (async () => {
      const u = new URL('https://www.amazon.jobs/en/search.json');
      for (const [k, v] of Object.entries({ base_query: query.q, country: 'IND', result_limit: '50', sort: 'recent' })) u.searchParams.set(k, v);
      return parseAmazon(await fetchJson(fetchFn, u.toString()), query);
    })(),
    ...BIG_COMPANIES.map(async (co) => {
      const res = await fetchFn(`https://${co.host}/wday/cxs/${co.tenant}/${co.site}/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: `${query.q} India` }) });
      if (!res.ok) throw new Error(`${co.name} ${res.status}`);
      return parseWorkday(await res.json(), co, query);
    }),
  ];
  const results = await Promise.allSettled(tasks);
  const jobs = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  if (!jobs.length && results.every((r) => r.status === 'rejected')) throw new SourceError('upstream', 'no company site answered');
  return jobs;
}

// ---------- Fetching ----------
class SourceError extends Error { constructor(code, m) { super(m); this.code = code; } }

async function fetchText(fetchFn, url, headers = {}) {
  const res = await fetchFn(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-IN,en;q=0.9', ...headers }, redirect: 'follow' });
  if ([403, 406, 429, 999].includes(res.status)) throw new SourceError('blocked', `blocked (${res.status})`);
  if (!res.ok) throw new SourceError('upstream', `upstream ${res.status}`);
  return res.text();
}

async function fetchJson(fetchFn, url) {
  const text = await fetchText(fetchFn, url, { Accept: 'application/json' });
  try { return JSON.parse(text); } catch { throw new SourceError('upstream', 'not json'); }
}

export async function searchSource(query, fetchFn = fetch) {
  if (query.source === 'linkedin') {
    const jobs = parseLinkedin(await fetchText(fetchFn, linkedinSearchUrl(query)));
    if (query.details === false) return jobs;
    // Descriptions make the CV match score meaningful; fetch them for the first few jobs in parallel
    await Promise.all(jobs.slice(0, DETAILS_MAX).map(async (j) => {
      try { Object.assign(j, parseLinkedinDetail(await fetchText(fetchFn, `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${j.sourceId.split(':')[1]}`))); } catch { /* keep the job without a description */ }
    }));
    return jobs;
  }
  if (query.source === 'bigco') return bigCompanies(fetchFn, query);
  if (query.source === 'remotive') {
    const u = new URL('https://remotive.com/api/remote-jobs'); u.searchParams.set('search', query.q); u.searchParams.set('limit', '100');
    return parseRemotive(await fetchJson(fetchFn, u.toString()), query);
  }
  if (query.source === 'greenhouse') return parseGreenhouse(await fetchJson(fetchFn, `https://boards-api.greenhouse.io/v1/boards/${query.board}/jobs?content=true`), query);
  if (query.source === 'lever') return parseLever(await fetchJson(fetchFn, `https://api.lever.co/v0/postings/${query.board}?mode=json`), query);
  if (query.source === 'jooble') {
    const res = await fetchFn(`https://jooble.org/api/${encodeURIComponent(query.key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords: query.q, location: /remote/i.test(query.l) ? 'India' : query.l, page: String(query.page + 1), datecreatedfrom: new Date(Date.now() - AGE[query.age] * 864e5).toISOString().slice(0, 10) }) });
    if (res.status === 401 || res.status === 403) throw new SourceError('key', 'key rejected');
    if (!res.ok) throw new SourceError('upstream', `upstream ${res.status}`);
    return parseJooble(await res.json());
  }
  if (query.source === 'careerjet') {
    const u = new URL('http://public.api.careerjet.net/search');
    for (const [k, v] of Object.entries({ locale_code: 'en_IN', keywords: query.q, location: /remote/i.test(query.l) ? 'India' : query.l, affid: query.key, user_ip: query.ip || '127.0.0.1', user_agent: UA, pagesize: '50', page: String(query.page + 1), sort: 'date' })) u.searchParams.set(k, v);
    const json = await fetchJson(fetchFn, u.toString());
    if (json?.type === 'ERROR') throw new SourceError('key', 'careerjet error');
    return parseCareerjet(json);
  }
  const text = await fetchText(fetchFn, naukriSearchUrl(query), {
    Accept: 'application/json', appid: '109', systemid: 'Naukri', clientid: 'd3skt0p', Referer: 'https://www.naukri.com/',
  });
  let json;
  try { json = JSON.parse(text); } catch { throw new SourceError('blocked', 'not json'); }
  return parseNaukri(json);
}

// ---------- Handler ----------
const NAMES = { bigco: 'Company career sites', linkedin: 'LinkedIn', naukri: 'Naukri', careerjet: 'Careerjet', jooble: 'Jooble', remotive: 'Remotive', greenhouse: 'Greenhouse', lever: 'Lever' };
const json = (status, body, cacheSec = 0) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': cacheSec ? `public, max-age=${cacheSec}` : 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

// deps: { cache, fetchFn, now } so it can be tested outside Cloudflare
export function makeJobsHandler({ cache, fetchFn = (...a) => fetch(...a), now = () => Date.now() } = {}) {
  return async function handleJobs(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return json(405, { error: 'method not allowed' });
    const origin = request.headers.get('Origin');
    const site = request.headers.get('Sec-Fetch-Site');
    if ((origin && origin !== url.origin) || (site && !['same-origin', 'none'].includes(site))) return json(403, { error: 'forbidden' });
    let query;
    try { query = parseQuery(url, request.headers); } catch (e) { return json(400, { error: e.message }); }
    query.ip = request.headers.get('CF-Connecting-IP') || '';

    const key = new Request(`https://cache.jobs/${query.source}/${query.board || '-'}/${query.age}/${query.page}/${encodeURIComponent(query.q.toLowerCase())}/${encodeURIComponent(query.l.toLowerCase())}`);
    if (cache) { const hit = await cache.match(key); if (hit) return hit; }

    // Rate limit per visitor IP (counted per minute; cached answers above do not count)
    if (cache) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const rk = new Request(`https://rate.limit/jobs/${encodeURIComponent(ip)}/${Math.floor(now() / 60000)}`);
      const n = Number(await (await cache.match(rk))?.text() || 0);
      if (n >= PER_MINUTE) return json(429, { error: 'too_many', message: 'Too many searches in a minute. Wait a moment.' });
      await cache.put(rk, new Response(String(n + 1), { headers: { 'Cache-Control': 'max-age=90' } }));
    }

    let jobs;
    try { jobs = await searchSource(query, fetchFn); } catch (e) {
      const code = e.code || 'upstream';
      const name = NAMES[query.source];
      const message = code === 'blocked' ? `${name} did not allow the search right now. Try again later.`
        : code === 'key' ? `${name} did not accept your key. Check it under Settings → Job sources.`
          : query.board ? `${name} board "${query.board}" was not found or did not answer.` : `${name} did not answer. Try again later.`;
      return json(502, { error: code, message });
    }
    const res = json(200, { source: query.source, jobs }, CACHE_SEC);
    if (cache && jobs.length) await cache.put(key, res.clone());
    return res;
  };
}
