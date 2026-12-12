'use strict';
// Local web board and API. Security:
//  - listens on 127.0.0.1 only (unreachable from the network)
//  - secret token required for every API call (HttpOnly + SameSite=Strict cookie)
//  - Host header check (DNS rebinding), Origin check + custom header (CSRF)
//  - strict CSP, zod validation for all input, CV magic-byte check, size limits
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const { Settings, Answers, JobId } = require('./schema');
const { PATHS, HOST, MAX_CV_BYTES } = require('./config');
const { readCv, sniffType } = require('./cv');
const { norm } = require('./answers');
const { writeSecure } = require('./store');

function loadOrCreateToken() {
  try { return JSON.parse(fs.readFileSync(PATHS.secret, 'utf8')).token; } catch {
    const token = crypto.randomBytes(32).toString('base64url');
    writeSecure(PATHS.secret, JSON.stringify({ token, createdAt: new Date().toISOString() }));
    return token;
  }
}

const safeEq = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function cookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

const JOB_PUBLIC = (j, full = false) => ({
  id: j.id, portal: j.portal, title: j.title, company: j.company, location: j.location, url: j.url,
  postedAt: j.postedAt, score: j.score, matched: j.matched, missing: j.missing, status: j.status,
  foundAt: j.foundAt, appliedAt: j.appliedAt || null, lastError: j.lastError || null, questions: j.questions || [],
  approvedBy: (j.history || []).filter((h) => h.status === 'approved').pop()?.by || null,
  description: full ? j.description || '' : undefined,
});

function createApp({ store, engine, portals, openForLogin, port }) {
  const token = loadOrCreateToken();
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const allowedOrigins = new Set([...allowedHosts].map((h) => `http://${h}`));
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store',
    });
    if (!allowedHosts.has(req.headers.host)) return res.status(421).send('Host not allowed');
    next();
  });

  // Opening the token link once sets the cookie, then redirects to strip the token from the URL
  app.get('/', (req, res, next) => {
    if (req.query.token) {
      if (!safeEq(req.query.token, token)) return res.status(401).send('Invalid token');
      res.set('Set-Cookie', `ja_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`);
      return res.redirect('/');
    }
    next();
  });

  const authed = (req) => safeEq(cookie(req, 'ja_session'), token);

  app.get('/', (req, res) => {
    if (!authed(req)) return res.status(401).sendFile(path.join(__dirname, '..', 'public', 'locked.html'));
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });
  app.use('/assets', express.static(path.join(__dirname, '..', 'public', 'assets'), { index: false, dotfiles: 'deny' }));

  const api = express.Router();
  api.use((req, res, next) => {
    if (!authed(req)) return res.status(401).json({ error: 'unauthorized' });
    if (req.method !== 'GET') {
      if (req.headers.origin && !allowedOrigins.has(req.headers.origin)) return res.status(403).json({ error: 'bad origin' });
      if (req.headers['x-requested-with'] !== 'job-autopilot') return res.status(403).json({ error: 'missing header' });
    }
    next();
  });
  api.use(express.json({ limit: '200kb' }));

  const idParam = (req, res) => {
    const r = JobId.safeParse(req.params.id);
    if (!r.success) { res.status(400).json({ error: 'bad id' }); return null; }
    return r.data;
  };

  api.get('/state', (req, res) => {
    const p = store.profile;
    res.json({
      status: engine.status(), settings: store.settings, answers: store.answers,
      profile: p && { name: p.name, email: p.email, phone: p.phone, totalYears: p.totalYears, titles: p.titles, skills: p.skills, suggestedKeywords: p.suggestedKeywords, cvName: p.cvOriginalName, uploadedAt: p.uploadedAt },
      questions: Object.values(store.questions).map((q) => ({ question: q.question, jobs: q.jobs.length })),
      portals: Object.values(portals).map((x) => ({ id: x.id, name: x.name })),
    });
  });

  api.get('/jobs', (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.split(',') : null;
    const list = Object.values(store.jobs).filter((j) => !status || status.includes(j.status))
      .sort((a, b) => (b.appliedAt || '').localeCompare(a.appliedAt || '') || b.score - a.score)
      .slice(0, 300).map((j) => JOB_PUBLIC(j));
    res.json(list);
  });

  api.get('/jobs/:id', (req, res) => {
    const id = idParam(req, res); if (!id) return;
    const j = store.jobs[id];
    return j ? res.json(JOB_PUBLIC(j, true)) : res.status(404).json({ error: 'not found' });
  });

  api.post('/jobs/:id/:action', (req, res) => {
    const id = idParam(req, res); if (!id) return;
    const a = req.params.action;
    const j = a === 'approve' || a === 'retry' ? engine.approve(id) : a === 'reject' ? engine.reject(id) : undefined;
    if (j === undefined) return res.status(400).json({ error: 'bad action' });
    return j ? res.json(JOB_PUBLIC(j)) : res.status(409).json({ error: 'This action is not allowed in the job\'s current state' });
  });

  api.post('/approve-all', (req, res) => {
    let n = 0;
    for (const j of Object.values(store.jobs)) if (j.status === 'pending_approval' && engine.approve(j.id)) n++;
    res.json({ approved: n });
  });

  api.put('/settings', (req, res) => {
    const r = Settings.safeParse(req.body);
    if (!r.success) return res.status(400).json({ error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
    const changedInterval = r.data.searchIntervalMin !== store.settings.searchIntervalMin;
    store.data.settings = r.data;
    if (changedInterval) delete store.runtime.nextSearchAt;
    store.log('settings_saved');
    store.save();
    res.json(store.settings);
  });

  api.put('/answers', (req, res) => {
    const r = Answers.safeParse(req.body);
    if (!r.success) return res.status(400).json({ error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
    store.data.answers = r.data;
    store.save();
    res.json({ answers: store.answers, requeued: engine.requeueAnswered() });
  });

  api.post('/answers/question', (req, res) => {
    const q = String(req.body?.question || '').trim().slice(0, 300), a = String(req.body?.answer || '').trim().slice(0, 300);
    if (q.length < 3 || !a) return res.status(400).json({ error: 'Both question and answer are required' });
    const custom = store.answers.custom.filter((c) => norm(c.question) !== norm(q));
    custom.push({ question: q, answer: a });
    store.answers.custom = custom.slice(-300);
    store.save();
    res.json({ requeued: engine.requeueAnswered() });
  });

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_CV_BYTES, files: 1, fields: 5 } });
  api.post('/cv', upload.single('cv'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file received' });
    const type = sniffType(req.file.buffer);
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (!type || !['.pdf', '.docx', '.txt'].includes(ext) || `.${type}` !== ext) {
      return res.status(400).json({ error: 'Only genuine PDF, DOCX or TXT files are accepted' });
    }
    const fname = `cv-${crypto.randomBytes(8).toString('hex')}${ext}`;
    const full = path.join(PATHS.uploads, fname);
    fs.writeFileSync(full, req.file.buffer, { mode: 0o600 });
    try {
      const parsed = await readCv(full);
      const old = store.profile?.cvFile;
      if (old && old !== fname) fs.rmSync(path.join(PATHS.uploads, path.basename(old)), { force: true });
      const safeName = path.basename(req.file.originalname).replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(0, 100);
      store.data.profile = { ...parsed, cvFile: fname, cvOriginalName: safeName, uploadedAt: new Date().toISOString() };
      // Pre-fill empty answers from the CV (the user can change them later)
      const a = store.answers;
      if (!a.phone && parsed.phone) a.phone = parsed.phone;
      if (a.totalYears === null && parsed.totalYears !== null) a.totalYears = parsed.totalYears;
      if (!store.settings.keywords.length) store.settings.keywords = parsed.suggestedKeywords;
      // A new CV means every job is re-scored
      const { scoreJob } = require('./match');
      for (const j of Object.values(store.jobs)) Object.assign(j, scoreJob(j, store.profile, engine.keywords()));
      store.log('cv_uploaded', { skills: parsed.skills.length });
      store.save();
      res.json({ profile: store.data.profile });
    } catch (e) {
      fs.rmSync(full, { force: true });
      res.status(400).json({ error: String(e.message).slice(0, 200) });
    }
  });

  api.post('/search-now', (req, res) => {
    if (engine.busy) return res.status(409).json({ error: `A ${engine.busy} is already running` });
    engine.runSearch().catch((e) => store.log('error', { message: String(e.message).slice(0, 200) }));
    res.json({ started: true });
  });

  api.post('/pause', (req, res) => {
    store.settings.paused = !!req.body?.paused;
    store.log(store.settings.paused ? 'paused' : 'resumed');
    store.save();
    res.json({ paused: store.settings.paused });
  });

  api.post('/portals/:pid/:action', async (req, res) => {
    const portal = portals[req.params.pid];
    if (!portal) return res.status(404).json({ error: 'Unknown portal' });
    if (req.params.action === 'login') {
      await openForLogin(portal.loginUrl());
      (store.runtime.login ||= {})[portal.id] = null;
      store.save();
      return res.json({ opened: true });
    }
    if (req.params.action === 'check-login') return res.json({ loggedIn: await engine.checkLogin(portal.id) });
    return res.status(400).json({ error: 'bad action' });
  });

  api.get('/log', (req, res) => res.json(store.data.log.slice(0, 100)));

  app.use('/api', api);
  app.use((err, req, res, _next) => {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 5 MB' : 'Request failed';
    store.log('error', { message: String(err.message).slice(0, 200) });
    res.status(err.status && err.status < 500 ? err.status : 400).json({ error: msg });
  });
  app.use((req, res) => res.status(404).json({ error: 'not found' }));

  return { app, token, host: HOST };
}

module.exports = { createApp };
