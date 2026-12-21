// Layoff news for a company: GET /api/news?company=<name>
// Asks GDELT (a free, open index of world news) for headlines from the last 6 months that mention the
// company and layoffs. Cached for a day. Headlines are matched by name only, so they can be wrong.
import { parseLayoffNews } from '../web/js/core/jobfacts.js';

const json = (status, body, cacheSec = 0) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cacheSec ? `public, max-age=${cacheSec}` : 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export function makeNewsHandler({ cache, fetchFn = (...a) => fetch(...a), now = () => Date.now() } = {}) {
  return async function handleNews(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return json(405, { error: 'method not allowed' });
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return json(403, { error: 'forbidden' });
    const company = String(url.searchParams.get('company') || '').replace(/\s+/g, ' ').trim();
    if (company.length < 2 || company.length > 80 || /["<>{}]/.test(company)) return json(400, { error: 'bad company' });
    const key = new Request(`https://cache.news/${encodeURIComponent(company.toLowerCase())}`);
    if (cache) { const hit = await cache.match(key); if (hit) return hit; }
    const name = company.replace(/\b(pvt|private|ltd|limited|inc|llp)\b\.?/gi, '').replace(/\s+/g, ' ').trim();
    const q = `"${name}" (layoff OR layoffs OR "job cuts" OR "laid off")`;
    const g = new URL('https://api.gdeltproject.org/api/v2/doc/doc');
    for (const [k, v] of Object.entries({ query: q, mode: 'artlist', format: 'json', maxrecords: '20', timespan: '6months', sort: 'datedesc' })) g.searchParams.set(k, v);
    let articles = [];
    try {
      const res = await fetchFn(g.toString(), { headers: { 'User-Agent': 'JobAutopilot/1.0 (https://jobs.privacy360.online)' } });
      if (res.ok) articles = parseLayoffNews(JSON.parse(await res.text()), name, now());
    } catch { return json(502, { error: 'upstream' }); }
    const res = json(200, { company, articles }, 86400);
    if (cache) await cache.put(key, res.clone());
    return res;
  };
}
