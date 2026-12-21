// Service worker: caches the app shell so the app opens offline.
// It never caches or touches API requests (those go straight to the network).
const VERSION = 'ja-v32';
const SHELL = [
  './', 'index.html', 'courses-feed.json', 'js/core/feed.js', 'js/core/cvcheck.js', 'js/core/jobplus.js', 'js/core/autoplus.js', 'js/core/cloud.js', 'js/cloud.js', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/config.js', 'js/licensing.js', 'js/core/license.js', 'js/core/admin.js', 'js/core/courses.js', 'js/data/courses.js', 'js/data/paths.js', 'js/data/interview.js', 'js/core/learning.js', 'js/core/hub.js', 'js/core/tracker.js', 'js/core/messages.js', 'js/core/search.js', 'js/core/extras.js', 'js/db.js', 'js/search.js', 'js/cv-reader.js',
  'js/core/skills.js', 'js/core/skills-data.js', 'js/core/profile.js', 'js/core/match.js', 'js/core/tailor.js', 'js/core/insights.js', 'js/core/crypto.js', 'js/core/company.js', 'js/core/prep.js', 'js/core/ai.js', 'js/core/rank.js', 'js/core/cvdoc.js', 'js/core/docx.js', 'js/core/ats.js', 'js/cv-templates-view.js', 'js/prep-view.js', 'js/voice.js', 'js/core/more.js', 'js/core/jobfacts.js', 'share.html', 'js/share.js',
  'icons/icon.svg', 'icons/sprite.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // /api/* (job search, company profile, alerts) always goes straight to the network, never cached here
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  // Network first, so updates arrive quickly; fall back to cache when offline
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = typeof e.notification.data?.url === 'string' && e.notification.data.url.startsWith('./#') ? e.notification.data.url : './#home';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    if (!list[0]) return self.clients.openWindow(target);
    list[0].postMessage({ type: 'open', hash: target.slice(2) });
    return list[0].focus();
  }));
});
