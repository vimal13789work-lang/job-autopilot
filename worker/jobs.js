// Built-in job search for the web app: GET /api/jobs?source=linkedin|naukri&q=<title>&l=<city>&age=day|week|month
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
export function parseQuery(url) {
  const p = url.searchParams;
  const source = p.get('source');
  if (!['linkedin', 'naukri'].includes(source)) throw new Error('bad source');
  const q = (p.get('q') || '').replace(/\s+/g, ' ').trim();
  const l = (p.get('l') || '').replace(/\s+/g, ' ').trim();
  if (q.length < 2 || q.length > 80 || /[<>{}]/.test(q)) throw new Error('bad keyword');
  if (l.length < 2 || l.length > 60 || /[<>{}]/.test(l)) throw new Error('bad location');
  const age = ['day', 'week', 'month'].includes(p.get('age')) ? p.get('age') : 'week';
  const page = Math.max(0, Math.min(4, Number.parseInt(p.get('page') || '0', 10) || 0));
  return { source, q, l, age, page };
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

// ---------- Fetching ----------
class SourceError extends Error { constructor(code, m) { super(m); this.code = code; } }

async function fetchText(fetchFn, url, headers = {}) {
  const res = await fetchFn(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-IN,en;q=0.9', ...headers }, redirect: 'follow' });
  if ([403, 406, 429, 999].includes(res.status)) throw new SourceError('blocked', `blocked (${res.status})`);
  if (!res.ok) throw new SourceError('upstream', `upstream ${res.status}`);
  return res.text();
}

export async function searchSource(query, fetchFn = fetch) {
  if (query.source === 'linkedin') {
    const jobs = parseLinkedin(await fetchText(fetchFn, linkedinSearchUrl(query)));
    // Descriptions make the CV match score meaningful; fetch them for the first few jobs in parallel
    await Promise.all(jobs.slice(0, DETAILS_MAX).map(async (j) => {
      try { Object.assign(j, parseLinkedinDetail(await fetchText(fetchFn, `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${j.sourceId.split(':')[1]}`))); } catch { /* keep the job without a description */ }
    }));
    return jobs;
  }
  const text = await fetchText(fetchFn, naukriSearchUrl(query), {
    Accept: 'application/json', appid: '109', systemid: 'Naukri', clientid: 'd3skt0p', Referer: 'https://www.naukri.com/',
  });
  let json;
  try { json = JSON.parse(text); } catch { throw new SourceError('blocked', 'not json'); }
  return parseNaukri(json);
}

// ---------- Handler ----------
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
    try { query = parseQuery(url); } catch (e) { return json(400, { error: e.message }); }

    const key = new Request(`https://cache.jobs/${query.source}/${query.age}/${query.page}/${encodeURIComponent(query.q.toLowerCase())}/${encodeURIComponent(query.l.toLowerCase())}`);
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
      return json(502, { error: code, message: code === 'blocked' ? `${query.source === 'naukri' ? 'Naukri' : 'LinkedIn'} did not allow the search right now. Try again later.` : 'The job site did not answer. Try again later.' });
    }
    const res = json(200, { source: query.source, jobs }, CACHE_SEC);
    if (cache && jobs.length) await cache.put(key, res.clone());
    return res;
  };
}
