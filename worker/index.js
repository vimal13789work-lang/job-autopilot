// Cloudflare Worker for jobs.privacy360.online. Static files in web/ are served directly by
// Cloudflare (this code never sees them); only /api/* requests reach this Worker.
//   /api/notify    owner email alert for new plan requests (worker/notify.js)
//   /api/jobs      built-in job search for the web app (worker/jobs.js)
//   /api/company   company profile from Wikipedia and Wikidata (worker/company.js)
//   /api/news      layoff headlines from GDELT (worker/news.js)
//   /api/telegram  daily jobs on Telegram (worker/telegram.js); the morning cron sends them
import { EmailMessage } from 'cloudflare:email';
import { makeHandler } from './notify.js';
import { makeJobsHandler } from './jobs.js';
import { makeCompanyHandler } from './company.js';
import { makeNewsHandler } from './news.js';
import { makeTelegramHandler, morningRun, TelegramStore } from './telegram.js';

export { TelegramStore };

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/jobs') return makeJobsHandler({ cache: caches.default })(request, env, ctx);
    if (pathname === '/api/company') return makeCompanyHandler({ cache: caches.default })(request, env, ctx);
    if (pathname === '/api/news') return makeNewsHandler({ cache: caches.default })(request, env, ctx);
    if (pathname.startsWith('/api/telegram/')) return makeTelegramHandler()(request, env, ctx);
    return makeHandler({ EmailMessage, cache: caches.default })(request, env, ctx);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(morningRun(env));
  },
};
