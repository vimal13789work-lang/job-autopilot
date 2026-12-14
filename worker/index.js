// Cloudflare Worker for jobs.privacy360.online. Static files in web/ are served directly by
// Cloudflare (this code never sees them); only /api/* requests reach this Worker.
import { EmailMessage } from 'cloudflare:email';
import { makeHandler } from './notify.js';

export default {
  async fetch(request, env, ctx) {
    return makeHandler({ EmailMessage, cache: caches.default })(request, env, ctx);
  },
};
