// Job sources. Each user brings their own free API key, stored only on their device,
// so the app owner pays nothing and no server is involved.
const TPR = { day: 'today', week: 'week', month: 'month' };
const DAYS = { day: 1, week: 7, month: 30 };
const strip = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// LinkedIn and Naukri are built in: this site's own server (/api/jobs) reads their public listings,
// so no key or account is needed. Only the job title, city and date filter are sent.
async function builtIn(source, { keyword, location, datePosted }) {
  const u = new URL('/api/jobs', siteOrigin());
  u.searchParams.set('source', source);
  u.searchParams.set('q', keyword);
  u.searchParams.set('l', location);
  u.searchParams.set('age', datePosted || 'week');
  let res;
  try { res = await fetch(u, { credentials: 'omit', headers: { Accept: 'application/json' } }); } catch {
    throw new Error('Could not reach the job search. Check your internet connection.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message || `${source === 'naukri' ? 'Naukri' : 'LinkedIn'} search is not available right now (${res.status})`);
  return (Array.isArray(body.jobs) ? body.jobs : []).map((j) => ({
    sourceId: String(j.sourceId || ''), title: strip(j.title), company: strip(j.company), location: strip(j.location) || location,
    description: String(j.description || '').slice(0, 12000), url: safeUrl(j.url), publisher: source === 'naukri' ? 'Naukri' : 'LinkedIn',
    postedAt: j.postedAt || null, salary: j.salary ? strip(j.salary) : null, experience: j.experience ? strip(j.experience) : undefined,
  })).filter((j) => j.title && j.url);
}
const siteOrigin = () => globalThis.location?.origin || 'https://jobs.privacy360.online';

export const PROVIDERS = {
  linkedin: {
    name: 'LinkedIn (built in, no key needed)',
    keyHelp: 'Public LinkedIn job listings for your titles and cities. You apply on LinkedIn (Easy Apply where available).',
    builtIn: true,
    ready: () => true,
    search: (o) => builtIn('linkedin', o),
  },
  naukri: {
    name: 'Naukri (built in, no key needed)',
    keyHelp: 'Public Naukri job listings for your titles and cities. You apply on Naukri with your Naukri profile.',
    builtIn: true,
    ready: () => true,
    search: (o) => builtIn('naukri', o),
  },
  jsearch: {
    name: 'JSearch (LinkedIn, Indeed, Naukri, Glassdoor via Google Jobs)',
    keyHelp: 'Free key from rapidapi.com → search "JSearch" → Subscribe (Basic) → copy X-RapidAPI-Key.',
    ready: (k) => !!k.rapidApiKey,
    async search({ keyword, location, datePosted }, k) {
      const u = new URL('https://jsearch.p.rapidapi.com/search');
      u.searchParams.set('query', `${keyword} in ${location}${/india|remote/i.test(location) ? '' : ', India'}`);
      u.searchParams.set('country', 'in');
      u.searchParams.set('page', '1');
      u.searchParams.set('num_pages', '1');
      u.searchParams.set('date_posted', TPR[datePosted] || 'week');
      const body = await getJson(u, { 'X-RapidAPI-Key': k.rapidApiKey, 'X-RapidAPI-Host': 'jsearch.p.rapidapi.com' });
      const list = Array.isArray(body.data) ? body.data : [];
      return list.map((j) => ({
        sourceId: `jsearch:${j.job_id}`,
        title: strip(j.job_title), company: strip(j.employer_name),
        location: [j.job_city, j.job_state].filter(Boolean).join(', ') || location,
        description: strip(j.job_description).slice(0, 12000),
        url: safeUrl(j.job_apply_link || j.apply_options?.[0]?.apply_link),
        publisher: strip(j.job_publisher),
        postedAt: j.job_posted_at_datetime_utc ? j.job_posted_at_datetime_utc.slice(0, 10) : null,
        salary: j.job_min_salary ? `${j.job_min_salary}–${j.job_max_salary || ''} ${j.job_salary_period || ''}`.trim() : null,
      }));
    },
  },
  adzuna: {
    name: 'Adzuna India',
    keyHelp: 'Free App ID and App Key from developer.adzuna.com.',
    ready: (k) => !!(k.adzunaId && k.adzunaKey),
    async search({ keyword, location, datePosted }, k) {
      const u = new URL('https://api.adzuna.com/v1/api/jobs/in/search/1');
      u.searchParams.set('app_id', k.adzunaId);
      u.searchParams.set('app_key', k.adzunaKey);
      u.searchParams.set('what', keyword);
      if (!/remote/i.test(location)) u.searchParams.set('where', location);
      u.searchParams.set('results_per_page', '30');
      u.searchParams.set('max_days_old', String(DAYS[datePosted] || 7));
      u.searchParams.set('sort_by', 'date');
      const body = await getJson(u, { Accept: 'application/json' });
      return (body.results || []).map((j) => ({
        sourceId: `adzuna:${j.id}`,
        title: strip(j.title), company: strip(j.company?.display_name),
        location: strip(j.location?.display_name) || location,
        description: strip(j.description),
        url: safeUrl(j.redirect_url), publisher: 'Adzuna',
        postedAt: j.created ? j.created.slice(0, 10) : null,
        salary: j.salary_min ? `₹${Math.round(j.salary_min).toLocaleString('en-IN')}–${Math.round(j.salary_max || j.salary_min).toLocaleString('en-IN')}${j.salary_is_predicted == 1 ? ' (estimate)' : ''}` : null,
      }));
    },
  },
};

// Only http(s) links are ever rendered as clickable
export function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; }
}

async function getJson(url, headers) {
  let res;
  try { res = await fetch(url, { headers, referrerPolicy: 'no-referrer', credentials: 'omit' }); } catch {
    throw new Error('Could not reach the job source. Check your connection; some providers also block requests from browsers.');
  }
  if (res.status === 401 || res.status === 403) throw new Error('The API key was rejected. Check it under Settings → Job sources.');
  if (res.status === 429) throw new Error('Monthly or per-minute API limit reached. Try again later.');
  if (!res.ok) throw new Error(`Job source error (${res.status})`);
  return res.json();
}

export function jobKey(j) {
  return `${j.title}|${j.company}|${j.location}`.toLowerCase().replace(/\s+/g, ' ').trim();
}
