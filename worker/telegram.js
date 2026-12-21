// Daily jobs on Telegram, even when the app is closed (Online mode only).
// Stored on the server per subscriber: Telegram chat id, job titles, cities and skills (no CV, name or
// contact details). Kept in a Durable Object (free, SQLite-backed). The bot token is the Worker secret
// TELEGRAM_BOT_TOKEN (the bot's username is read from Telegram).
//
// Linking: the app POSTs /api/telegram/subscribe {code, titles, cities, skills}; the user opens
// t.me/<bot>?start=<code> and presses Start; the app then calls /api/telegram/claim?code=… which reads
// the bot's messages (getUpdates), finds "/start <code>" and activates the subscription. "/stop" in
// Telegram, or the app's Stop button (POST /api/telegram/stop {token}), ends it.
// Every morning a cron trigger searches LinkedIn and Naukri for each subscriber and sends up to 5 new jobs.
import { searchSource } from './jobs.js';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (a, max, n) => (Array.isArray(a) ? a : []).map((x) => clean(x, n)).filter((x) => x.length >= 2).slice(0, max);
const escHtml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const PER_RUN = 4; // subscribers per cron run (free-plan subrequest limit); the rest wait for the next run

export async function tg(token, method, body, fetchFn = fetch) {
  const res = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(`telegram ${method} failed`);
  return data.result;
}

// Simple skill overlap score (the CV itself never leaves the device)
export function quickScore(job, skills) {
  if (!skills.length) return 0;
  const t = `${job.title} ${job.description || ''}`.toLowerCase();
  const hit = skills.filter((s) => t.includes(s.toLowerCase())).length;
  return Math.round((hit / Math.min(skills.length, 12)) * 100);
}

export function digestMessage(jobs) {
  return [`<b>Today's jobs for you (${jobs.length})</b>`, ...jobs.map((j, i) => `${i + 1}. <a href="${escHtml(j.url)}">${escHtml(j.title)}</a>\n${escHtml(j.company || '')} · ${escHtml(j.location || '')}${j.match ? ` · skills match ${j.match}%` : ''}`), '', 'Open Job Autopilot to see all and apply: https://jobs.privacy360.online/#jobs', 'Send /stop to turn these messages off.'].join('\n');
}

// ---------- Storage (Durable Object) ----------
export class TelegramStore {
  constructor(state, env) { this.storage = state.storage; this.env = env; }
  async fetch(request) {
    const { op, ...a } = await request.json();
    const s = this.storage;
    if (op === 'pending') { await s.put(`pending:${a.code}`, { ...a.sub, at: Date.now() }); return json(200, { ok: true }); }
    if (op === 'getPending') return json(200, { sub: (await s.get(`pending:${a.code}`)) || null });
    if (op === 'activate') {
      const p = await s.get(`pending:${a.code}`);
      if (!p) return json(404, { ok: false });
      await s.delete(`pending:${a.code}`);
      const old = await s.get(`chat:${a.chatId}`);
      await s.put(`chat:${a.chatId}`, { ...p, chatId: a.chatId, token: a.token, sent: old?.sent || [], since: Date.now() });
      await s.put(`token:${a.token}`, a.chatId);
      return json(200, { ok: true });
    }
    if (op === 'stopToken') { const chatId = await s.get(`token:${a.token}`); if (chatId) { await s.delete(`chat:${chatId}`); await s.delete(`token:${a.token}`); } return json(200, { ok: !!chatId }); }
    if (op === 'stopChat') { const sub = await s.get(`chat:${a.chatId}`); if (sub) { await s.delete(`chat:${a.chatId}`); await s.delete(`token:${sub.token}`); } return json(200, { ok: !!sub }); }
    if (op === 'offset') return json(200, { offset: (await s.get('offset')) || 0 });
    if (op === 'setOffset') { await s.put('offset', a.offset); return json(200, { ok: true }); }
    if (op === 'due') {
      const subs = [...(await s.list({ prefix: 'chat:' })).values()].sort((x, y) => (x.lastRun || 0) - (y.lastRun || 0));
      return json(200, { subs: subs.slice(0, a.limit || PER_RUN) });
    }
    if (op === 'saveSub') { await s.put(`chat:${a.sub.chatId}`, a.sub); return json(200, { ok: true }); }
    return json(400, { error: 'bad op' });
  }
}

const store = (env) => { const id = env.TG.idFromName('main'); const stub = env.TG.get(id); return (op, a = {}) => stub.fetch('https://tg/store', { method: 'POST', body: JSON.stringify({ op, ...a }) }).then((r) => r.json()); };

// Reads new bot messages: "/start CODE" links a chat, "/stop" ends it
export async function processUpdates(env, fetchFn = fetch) {
  const st = store(env);
  const { offset } = await st('offset');
  const updates = await tg(env.TELEGRAM_BOT_TOKEN, 'getUpdates', { offset, timeout: 0, allowed_updates: ['message'] }, fetchFn);
  const linked = [];
  let next = offset;
  for (const u of updates) {
    next = Math.max(next, u.update_id + 1);
    const text = String(u.message?.text || '').trim();
    const chatId = u.message?.chat?.id;
    if (!chatId) continue;
    const m = text.match(/^\/start\s+([A-Za-z0-9_-]{12,64})$/);
    if (m) {
      const token = crypto.randomUUID();
      const r = await st('activate', { code: m[1], chatId, token });
      if (r.ok) { linked.push({ code: m[1], token }); await tg(env.TELEGRAM_BOT_TOKEN, 'sendMessage', { chat_id: chatId, text: 'Linked to Job Autopilot. You will get your top new jobs here every morning. Send /stop to turn this off.' }, fetchFn).catch(() => {}); }
    } else if (/^\/stop\b/.test(text)) {
      await st('stopChat', { chatId });
      await tg(env.TELEGRAM_BOT_TOKEN, 'sendMessage', { chat_id: chatId, text: 'Stopped. You will not get job messages any more.' }, fetchFn).catch(() => {});
    }
  }
  if (next !== offset) await st('setOffset', { offset: next });
  return linked;
}

// The morning run: search for each due subscriber and send up to 5 jobs not sent before
export async function morningRun(env, fetchFn = fetch) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TG) return { sent: 0 };
  const st = store(env);
  await processUpdates(env, fetchFn).catch(() => {});
  const { subs } = await st('due', { limit: PER_RUN });
  let sent = 0;
  for (const sub of subs) {
    const seen = new Set(sub.sent || []);
    const found = new Map();
    for (const q of sub.titles.slice(0, 2)) {
      for (const l of sub.cities.slice(0, 2)) {
        for (const source of ['naukri', 'linkedin']) {
          try { for (const j of await searchSource({ source, q, l, age: 'day', page: 0, details: false }, fetchFn)) if (!seen.has(j.sourceId)) found.set(j.sourceId, j); } catch { /* next */ }
        }
      }
    }
    const top = [...found.values()].map((j) => ({ ...j, match: quickScore(j, sub.skills || []) })).sort((a, b) => b.match - a.match).slice(0, 5);
    if (top.length) {
      try { await tg(env.TELEGRAM_BOT_TOKEN, 'sendMessage', { chat_id: sub.chatId, text: digestMessage(top), parse_mode: 'HTML', disable_web_page_preview: true }, fetchFn); sent++; } catch { /* try next run */ }
    }
    await st('saveSub', { sub: { ...sub, lastRun: Date.now(), sent: [...(sub.sent || []), ...top.map((j) => j.sourceId)].slice(-300) } });
  }
  return { sent };
}

// HTTP: /api/telegram/{status,subscribe,claim,stop}
export function makeTelegramHandler({ fetchFn = (...a) => fetch(...a) } = {}) {
  return async function handle(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return json(403, { error: 'forbidden' });
    // The bot's username comes from Telegram itself (getMe), so only the token has to be set
    let bot = env.TELEGRAM_BOT_NAME || null;
    if (!bot && env.TELEGRAM_BOT_TOKEN) { try { bot = (await tg(env.TELEGRAM_BOT_TOKEN, 'getMe', {}, fetchFn)).username; } catch { bot = null; } }
    const ready = !!(env.TELEGRAM_BOT_TOKEN && bot && env.TG);
    const action = url.pathname.split('/').pop();
    if (action === 'status') return json(200, { ready, bot: ready ? bot : null });
    if (!ready) return json(503, { error: 'not_ready', message: 'Telegram alerts are not set up on this site yet.' });
    const st = store(env);
    if (action === 'subscribe' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      const code = String(b.code || '');
      if (!/^[A-Za-z0-9_-]{12,64}$/.test(code)) return json(400, { error: 'bad code' });
      const sub = { titles: list(b.titles, 4, 80), cities: list(b.cities, 4, 60), skills: list(b.skills, 40, 40) };
      if (!sub.titles.length || !sub.cities.length) return json(400, { error: 'Add a job title and a city first.' });
      await st('pending', { code, sub });
      return json(200, { ok: true, link: `https://t.me/${bot}?start=${code}` });
    }
    if (action === 'claim') {
      const code = url.searchParams.get('code') || '';
      const linked = await processUpdates(env, fetchFn).catch(() => []);
      const hit = linked.find((x) => x.code === code);
      return json(200, hit ? { linked: true, token: hit.token } : { linked: false });
    }
    if (action === 'stop' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      return json(200, await st('stopToken', { token: String(b.token || '').slice(0, 80) }));
    }
    return json(404, { error: 'not found' });
  };
}
