// Company profile for the web app: GET /api/company?name=<company name>
// Looks the company up on Wikipedia (summary) and Wikidata (employees, headquarters, founded, industry,
// website). Both are free and need no key. Text is from Wikipedia (CC BY-SA), so the source link is returned.
// Cached for 7 days per company. Only the company name is sent; nothing about the user.

const UA = 'JobAutopilot/1.0 (https://jobs.privacy360.online; job search assistant)';
const CACHE_SEC = 7 * 86400;
const PER_MINUTE = 30;
const BUSINESS = /\b(company|corporation|conglomerate|multinational|firm|enterprise|startup|business|bank|provider|developer|manufacturer|retailer|platform|marketplace|subsidiary|consultancy|consulting)\b/i;

const json = (status, body, cacheSec = 0) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': cacheSec ? `public, max-age=${cacheSec}` : 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

export function cleanName(name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 80 || /[<>{}[\]|#]/.test(n)) throw new Error('bad name');
  return n;
}
const key = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/\b(pvt|private|ltd|limited|inc|llp|llc|corp|corporation|co|technologies|technology|solutions|services|india|global|software|systems|the)\b/g, '').replace(/[^a-z0-9]/g, '');

// The Wikipedia page must really be about this company: same core name, and described as a business
export function sameCompany(name, title, description = '', extract = '') {
  const a = key(name), b = key(title.replace(/\s*\(.*?\)\s*/g, ' '));
  if (!a || !b) return false;
  if (!(a === b || (a.length >= 3 && b.startsWith(a)) || (b.length >= 3 && a.startsWith(b)))) return false;
  return BUSINESS.test(`${description} ${extract.slice(0, 300)}`);
}

const claim = (e, p) => (e?.claims?.[p] || []).filter((c) => c.rank !== 'deprecated');
const ids = (e, p) => claim(e, p).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);

export function factsFromEntity(e) {
  let employees = null, employeesYear = null;
  for (const c of claim(e, 'P1128')) {
    const amount = Number(String(c.mainsnak?.datavalue?.value?.amount || '').replace('+', ''));
    const year = Number(String(c.qualifiers?.P585?.[0]?.datavalue?.value?.time || '').slice(1, 5)) || null;
    if (Number.isFinite(amount) && amount > 0 && (employees === null || (year || 0) >= (employeesYear || 0))) { employees = amount; employeesYear = year; }
  }
  const founded = Number(String(claim(e, 'P571')[0]?.mainsnak?.datavalue?.value?.time || '').slice(1, 5)) || null;
  const website = claim(e, 'P856')[0]?.mainsnak?.datavalue?.value || null;
  return { employees, employeesYear, founded, website: /^https?:\/\//.test(website || '') ? website : null, hqIds: ids(e, 'P159').slice(0, 1), industryIds: ids(e, 'P452').slice(0, 3) };
}

async function getJson(fetchFn, url) {
  const res = await fetchFn(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.json();
}

export async function lookupCompany(name, fetchFn = fetch) {
  const s = new URL('https://en.wikipedia.org/w/api.php');
  for (const [k, v] of Object.entries({ action: 'query', list: 'search', srsearch: `${name} company`, srlimit: '3', format: 'json' })) s.searchParams.set(k, v);
  const hits = (await getJson(fetchFn, s.toString()))?.query?.search || [];
  for (const hit of hits) {
    const sum = await getJson(fetchFn, `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`).catch(() => null);
    if (!sum || sum.type === 'disambiguation' || !sameCompany(name, sum.title || hit.title, sum.description, sum.extract)) continue;
    const out = {
      name: sum.title, summary: String(sum.extract || '').slice(0, 700), description: sum.description || '',
      source: sum.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(sum.title)}`,
      employees: null, employeesYear: null, founded: null, hq: null, industry: [], website: null,
    };
    const q = sum.wikibase_item;
    if (/^Q\d+$/.test(q || '')) {
      try {
        const ent = (await getJson(fetchFn, `https://www.wikidata.org/wiki/Special:EntityData/${q}.json`))?.entities?.[q];
        const f = factsFromEntity(ent);
        Object.assign(out, { employees: f.employees, employeesYear: f.employeesYear, founded: f.founded, website: f.website });
        const want = [...f.hqIds, ...f.industryIds];
        if (want.length) {
          const lab = (await getJson(fetchFn, `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${want.join('|')}&props=labels&languages=en&format=json`))?.entities || {};
          const label = (id) => lab[id]?.labels?.en?.value || null;
          out.hq = f.hqIds.map(label).filter(Boolean)[0] || null;
          out.industry = f.industryIds.map(label).filter(Boolean);
        }
      } catch { /* the summary alone is still useful */ }
    }
    return out;
  }
  return null;
}

export function makeCompanyHandler({ cache, fetchFn = (...a) => fetch(...a), now = () => Date.now() } = {}) {
  return async function handleCompany(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return json(405, { error: 'method not allowed' });
    const origin = request.headers.get('Origin');
    const site = request.headers.get('Sec-Fetch-Site');
    if ((origin && origin !== url.origin) || (site && !['same-origin', 'none'].includes(site))) return json(403, { error: 'forbidden' });
    let name;
    try { name = cleanName(url.searchParams.get('name')); } catch (e) { return json(400, { error: e.message }); }
    const ck = new Request(`https://cache.company/${encodeURIComponent(key(name) || name.toLowerCase())}`);
    if (cache) { const hit = await cache.match(ck); if (hit) return hit; }
    if (cache) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const rk = new Request(`https://rate.limit/company/${encodeURIComponent(ip)}/${Math.floor(now() / 60000)}`);
      const n = Number(await (await cache.match(rk))?.text() || 0);
      if (n >= PER_MINUTE) return json(429, { error: 'too_many' });
      await cache.put(rk, new Response(String(n + 1), { headers: { 'Cache-Control': 'max-age=90' } }));
    }
    let profile;
    try { profile = await lookupCompany(name, fetchFn); } catch { return json(502, { error: 'upstream' }); }
    const res = json(200, { found: !!profile, profile }, CACHE_SEC);
    if (cache) await cache.put(ck, res.clone());
    return res;
  };
}
