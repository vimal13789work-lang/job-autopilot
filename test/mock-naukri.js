'use strict';
// Mock Naukri: search page (which loads its job list from /jobapi/v3/search like the real site), sign-in,
// job pages with the Apply button, and the apply chatbot. Lets the desktop flow run in tests without the real site.
const express = require('express');

const JOBS = {
  '211224500001': { title: 'Senior .NET Developer', company: 'Acme Tech', loc: 'Noida', skills: 'C#,ASP.NET Core,Azure,SQL Server', kind: 'simple' },
  '211224500002': { title: '.NET Azure Developer', company: 'Beta Labs', loc: 'Gurugram', skills: '.NET Core,Azure,AKS,C#', kind: 'chatbot' },
  '211224500003': { title: 'Dot Net Full Stack Developer', company: 'Gamma Corp', loc: 'Delhi', skills: '.NET,Angular,SQL', kind: 'company' },
  '211224500004': { title: 'C# Developer', company: 'Delta Ltd', loc: 'Noida', skills: 'C#,.NET,WCF', kind: 'applied' },
};
const QUESTIONS = [
  { q: 'What is your notice period?', type: 'chips', opts: ['15 Days or less', '1 Month', '2 Months', '3 Months', 'More than 3 Months'] },
  { q: 'How many years of experience do you have in C#?', type: 'text' },
  { q: 'Are you willing to relocate to Gurugram?', type: 'radio', opts: ['Yes', 'No'] },
  { q: 'What is your favourite colour?', type: 'text' },
];

function createMock() {
  const app = express();
  const submitted = [];
  const searches = [];
  const loggedIn = (req) => /nauk_at=ok/.test(req.headers.cookie || '');

  app.get('/jobapi/v3/search', (req, res) => {
    searches.push(req.query);
    if (req.query.pageNo !== '1') return res.json({ noOfJobs: 4, jobDetails: [] });
    res.json({ noOfJobs: 4, jobDetails: Object.entries(JOBS).map(([id, j]) => ({
      jobId: id, title: j.title, companyName: j.company, tagsAndSkills: j.skills,
      placeholders: [{ type: 'experience', label: '5-10 Yrs' }, { type: 'salary', label: 'Not disclosed' }, { type: 'location', label: j.loc }],
      jdURL: `/job-listings-${j.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${id}`,
      jobDescription: `<p>Looking for ${j.skills.replace(/,/g, ', ')}.</p><script>alert(1)</script>`, createdDate: Date.parse('2026-12-20'),
    })) });
  });

  app.get(/^\/[a-z0-9-]+-jobs(-in-[a-z0-9-]+?)?(-\d+)?$/, (req, res) => {
    const pageNo = (req.path.match(/-(\d+)$/) || [])[1] || '1';
    res.send(`<!doctype html><html><body><div id="list"></div><script>
      const q = new URLSearchParams(location.search); q.set('pageNo', '${pageNo}');
      fetch('/jobapi/v3/search?' + q).then(r => r.json()).then(d => {
        document.getElementById('list').innerHTML = d.jobDetails.map(j => '<div class="srp-jobtuple-wrapper" data-job-id="' + j.jobId + '"><a class="title" href="' + j.jdURL + '">' + j.title + '</a></div>').join('');
      });</script></body></html>`);
  });

  app.get('/mock/login-now', (req, res) => { res.set('Set-Cookie', 'nauk_at=ok; Path=/'); res.send('ok'); });
  app.get('/nlogin/login', (req, res) => res.send('<h1>Login</h1>'));
  app.get('/mnjuser/profile', (req, res) => (loggedIn(req) ? res.send('<h1>Profile</h1>') : res.redirect('/nlogin/login')));
  app.post('/mock/submit/:id', express.json(), (req, res) => { submitted.push({ id: req.params.id, ...req.body }); res.json({ ok: true }); });

  app.get(/^\/job-listings-[a-z0-9-]*?-(\d+)$/, (req, res) => {
    const id = req.params[0];
    const j = JOBS[id];
    if (!j) return res.status(404).send('Not found');
    let btn;
    if (!loggedIn(req)) btn = '<button id="login-apply-button">Login to apply</button>';
    else if (j.kind === 'company') btn = '<button id="company-site-button" class="company-site-button">Apply on company site</button>';
    else if (j.kind === 'applied') btn = '<span id="already-applied">Applied</span>';
    else btn = '<button id="apply-button" class="apply-button">Apply</button>';
    const qs = j.kind === 'chatbot' ? QUESTIONS : [];
    res.send(`<!doctype html><html><body><h1>${j.title}</h1>${btn}
<div class="chatbot_DrawerContentWrapper" hidden><ul id="msgs"></ul><div id="inp"></div><div class="sendMsg">Save</div><span class="crossIcon">×</span></div>
<script>
const QS = ${JSON.stringify(qs)};
const answers = {};
let i = 0;
const drawer = document.querySelector('.chatbot_DrawerContentWrapper');
const msgs = document.getElementById('msgs'), inp = document.getElementById('inp');
async function finish() {
  await fetch('/mock/submit/${id}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(answers) });
  drawer.hidden = true;
  const m = document.createElement('div'); m.className = 'apply-message'; m.textContent = 'You have successfully applied to ${j.company}'; document.body.append(m);
}
function ask() {
  if (i >= QS.length) return finish();
  const q = QS[i];
  const li = document.createElement('li'); li.className = 'botItem'; li.innerHTML = '<div class="botMsg"><span></span></div>'; li.querySelector('span').textContent = q.q; msgs.append(li);
  inp.innerHTML = '';
  if (q.type === 'chips') q.opts.forEach(o => { const c = document.createElement('div'); c.className = 'chatbot_Chip'; c.innerHTML = '<span></span>'; c.querySelector('span').textContent = o; c.onclick = () => { answers[q.q] = o; i++; setTimeout(ask, 200); }; inp.append(c); });
  else if (q.type === 'radio') q.opts.forEach((o, k) => { const d = document.createElement('div'); d.className = 'ssrc__radio-btn-container'; d.innerHTML = '<input type="radio" class="ssrc__radio" name="r" id="r' + k + '" value="' + o + '"><label for="r' + k + '">' + o + '</label>'; inp.append(d); });
  else { const t = document.createElement('div'); t.className = 'textArea'; t.contentEditable = 'true'; inp.append(t); }
}
document.querySelector('.sendMsg').onclick = () => {
  const q = QS[i]; if (!q) return;
  let v = '';
  if (q.type === 'radio') v = (document.querySelector('input[name=r]:checked') || {}).value || '';
  else if (q.type === 'text') v = (document.querySelector('.textArea') || {}).innerText || '';
  if (!v.trim()) return;
  answers[q.q] = v.trim(); i++; setTimeout(ask, 200);
};
document.querySelector('.crossIcon').onclick = () => { drawer.hidden = true; };
const b = document.getElementById('apply-button');
if (b) b.onclick = () => { if (!QS.length) return finish(); drawer.hidden = false; ask(); };
</script></body></html>`);
  });

  return { app, submitted, searches };
}

module.exports = { createMock, JOBS, QUESTIONS };
