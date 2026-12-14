// Owner email alert for new plan requests, sent by the Cloudflare Worker that serves the site.
// The app posts here after a customer sends "I have paid" or a coupon. The Worker emails only the
// owner (a fixed, verified address), so it cannot be used to send mail to anyone else.
// Details in the email are what the customer typed: always confirm on the admin page.

const RE_EMAIL = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[a-z]{2,}$/i;
const clean = (v, max) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7E -￿]/g, '').trim().slice(0, max);

export function parsePayload(body) {
  if (!body || typeof body !== 'object') throw new Error('bad request');
  const kind = body.kind === 'coupon' ? 'coupon' : body.kind === 'payment' ? 'payment' : null;
  if (!kind) throw new Error('bad kind');
  const email = clean(body.email, 120).toLowerCase();
  if (!RE_EMAIL.test(email)) throw new Error('bad email');
  const out = { kind, email };
  if (kind === 'payment') {
    if (!/^\d{12}$/.test(String(body.utr || ''))) throw new Error('bad utr');
    out.utr = String(body.utr);
    if (body.payerUpi) out.payerUpi = clean(body.payerUpi, 80);
    out.amount = Math.max(0, Math.min(100000, Math.round(Number(body.amount) || 0)));
  } else {
    if (!/^[A-Z0-9-]{3,20}$/.test(String(body.coupon || ''))) throw new Error('bad coupon');
    out.coupon = String(body.coupon);
  }
  return out;
}

export function buildEmail(p, { from, to, site = '', now = new Date(), id = 'x' }) {
  const subject = p.kind === 'payment' ? `New payment request (${p.utr.slice(-4)})` : `New coupon request (${p.coupon})`;
  const lines = [
    p.kind === 'payment' ? 'A customer says they have paid for a Job Autopilot plan.' : 'A customer entered a coupon code for a Job Autopilot plan.',
    '',
    `Email: ${p.email}`,
    p.kind === 'payment' && `UPI transaction ID (UTR): ${p.utr}`,
    p.payerUpi && `Paid from UPI ID: ${p.payerUpi}`,
    p.kind === 'payment' && p.amount ? `Amount: Rs ${p.amount}` : null,
    p.kind === 'coupon' && `Coupon: ${p.coupon}`,
    `Time: ${now.toISOString()}`,
    '',
    'These details were typed by the customer. Check the UTR in your bank or UPI app, then approve or reject the request on the admin page:',
    site ? `${site.replace(/\/$/, '')}/#admin` : '#admin',
  ].filter((l) => l !== false && l !== null && l !== undefined);
  const headers = [
    `From: Job Autopilot <${from}>`,
    `To: <${to}>`,
    `Subject: ${subject}`,
    `Date: ${now.toUTCString()}`,
    `Message-ID: <${id}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
  ];
  return { subject, raw: `${headers.join('\r\n')}\r\n\r\n${lines.join('\r\n')}\r\n` };
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

// deps: { EmailMessage, cache } so the handler can be tested outside Cloudflare
export function makeHandler({ EmailMessage, cache }) {
  return async function handle(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/notify') return json(404, { error: 'not found' });
    if (request.method !== 'POST') return json(405, { error: 'method not allowed' });
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return json(403, { error: 'forbidden' });
    if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) return json(415, { error: 'json only' });
    const text = await request.text();
    if (text.length > 2000) return json(413, { error: 'too large' });
    let p;
    try { p = parsePayload(JSON.parse(text)); } catch (e) { return json(400, { error: e.message }); }
    if (!env.NOTIFY || !env.OWNER_EMAIL || !env.SENDER_EMAIL) return json(202, { sent: false, reason: 'email alerts are not set up' });

    // At most one alert per visitor IP every 10 minutes
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const key = new Request(`https://rate.limit/notify/${encodeURIComponent(ip)}`);
    if (cache && await cache.match(key)) return json(429, { sent: false, reason: 'too many alerts' });

    const { raw } = buildEmail(p, { from: env.SENDER_EMAIL, to: env.OWNER_EMAIL, site: url.origin, id: crypto.randomUUID() });
    try {
      await env.NOTIFY.send(new EmailMessage(env.SENDER_EMAIL, env.OWNER_EMAIL, raw));
    } catch (e) {
      return json(502, { sent: false, reason: 'email failed' });
    }
    if (cache) await cache.put(key, new Response('1', { headers: { 'Cache-Control': 'max-age=600' } }));
    return json(200, { sent: true });
  };
}
