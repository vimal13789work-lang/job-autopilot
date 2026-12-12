'use strict';
// Mock LinkedIn: runs the full flow (search, sign-in, Easy Apply form) in tests without touching the real site.
const express = require('express');

const JOBS = {
  1001: { title: 'Senior .NET Developer', company: 'Acme Tech', location: 'Noida, Uttar Pradesh, India', easy: true, extra: false,
    desc: 'We need C#, ASP.NET Core, Azure, AKS and SQL Server experience. Angular is a plus.' },
  1002: { title: 'Node.js Backend Engineer', company: 'Beta Labs', location: 'Gurugram, Haryana, India', easy: true, extra: true,
    desc: 'Node.js, TypeScript, MongoDB, Docker, Kubernetes, REST API.' },
  1003: { title: '.NET Azure Developer', company: 'Gamma Corp', location: 'Delhi, India', easy: false, extra: false,
    desc: '.NET Core, Azure Functions, SQL.' },
};

function createMock() {
  const app = express();
  const submitted = [];
  const searches = [];
  const loggedIn = (req) => /li_at=ok/.test(req.headers.cookie || '');

  app.get('/jobs-guest/jobs/api/seeMoreJobPostings/search', (req, res) => {
    searches.push(req.query);
    if (req.query.start !== '0') return res.send('');
    res.send(Object.entries(JOBS).map(([id, j]) => `
      <li><div class="base-card job-search-card" data-entity-urn="urn:li:jobPosting:${id}">
        <a class="base-card__full-link" href="https://in.linkedin.com/jobs/view/x-${id}?refId=1"></a>
        <div class="base-search-card__info"><h3 class="base-search-card__title"> ${j.title} </h3>
        <h4 class="base-search-card__subtitle"><a>${j.company}</a></h4>
        <div class="base-search-card__metadata"><span class="job-search-card__location">${j.location}</span>
        <time class="job-search-card__listdate" datetime="2026-12-10">2 days ago</time></div></div></div></li>`).join(''));
  });
  app.get('/jobs-guest/jobs/api/jobPosting/:id', (req, res) => {
    const j = JOBS[req.params.id];
    res.send(`<section><div class="show-more-less-html__markup">${j.desc}<script>alert(1)</script></div>
      <span class="description__job-criteria-text">Mid-Senior level</span><span class="description__job-criteria-text">Full-time</span></section>`);
  });

  app.get('/mock/login-now', (req, res) => { res.set('Set-Cookie', 'li_at=ok; Path=/'); res.send('ok'); });
  app.get('/login', (req, res) => res.send('<h1>Sign in</h1>'));
  app.get('/authwall', (req, res) => res.send('<h1>Join LinkedIn</h1>'));
  app.get('/feed/', (req, res) => (loggedIn(req) ? res.send('<h1>Feed</h1>') : res.redirect('/login')));
  app.post('/mock/submit/:id', express.json(), (req, res) => { submitted.push({ id: req.params.id, ...req.body }); res.json({ ok: true }); });

  app.get('/jobs/view/:id/', (req, res) => {
    if (!loggedIn(req)) return res.redirect('/authwall');
    const id = req.params.id, j = JOBS[id];
    const btn = j.easy
      ? `<button class="jobs-apply-button" aria-label="Easy Apply to ${j.title} at ${j.company}">Easy Apply</button>`
      : `<button class="jobs-apply-button" aria-label="Apply to ${j.title} on company website">Apply</button>`;
    res.send(`<!doctype html><html><body><h1>${j.title}</h1>${btn}
<div id="modal" role="dialog" hidden>
  <div class="step" data-step="0">
    <label for="phone">Mobile phone number</label><input id="phone" type="text" required>
    <label for="em">Email address</label><select id="em"><option>Select an option</option><option selected>me@example.com</option></select>
    <button aria-label="Continue to next step" data-next>Next</button>
  </div>
  <div class="step" data-step="1" hidden>
    <label for="yrs">How many years of work experience do you have with C#?</label><input id="yrs" type="text" required>
    <fieldset><legend>Are you legally authorized to work in India?</legend>
      <input type="radio" id="a1" name="auth" value="Yes"><label for="a1">Yes</label>
      <input type="radio" id="a2" name="auth" value="No"><label for="a2">No</label></fieldset>
    ${j.extra ? '<label for="col">What is your favourite colour?</label><input id="col" type="text" required>' : ''}
    <label for="cvf">Upload resume</label><input id="cvf" type="file" accept=".pdf,.docx">
    <button aria-label="Review your application" data-next>Review</button>
  </div>
  <div class="step" data-step="2" hidden>
    <input type="checkbox" id="follow-company-checkbox" checked><label for="follow-company-checkbox">Follow company</label>
    <button aria-label="Submit application" id="submit">Submit</button>
  </div>
  <div class="step" data-step="3" hidden><h3>Your application was sent to ${j.company}!</h3></div>
</div>
<script>
const modal = document.getElementById('modal');
document.querySelector('.jobs-apply-button').onclick = () => { if (${j.easy}) modal.hidden = false; };
let cur = 0;
const steps = [...document.querySelectorAll('.step')];
function show(n){ steps.forEach((s,i)=> s.hidden = i!==n); cur = n; }
document.querySelectorAll('[data-next]').forEach(b => b.onclick = () => {
  const s = steps[cur]; s.querySelectorAll('.artdeco-inline-feedback--error').forEach(e=>e.remove());
  const bad = [...s.querySelectorAll('input[required]')].filter(i => !i.value);
  if (cur === 1 && !s.querySelector('input[name=auth]:checked')) bad.push(s.querySelector('fieldset'));
  if (bad.length) { bad.forEach(i => { const e = document.createElement('div'); e.className='artdeco-inline-feedback--error'; e.textContent='Please enter a valid answer'; i.after(e); }); return; }
  show(cur+1);
});
document.getElementById('submit').onclick = async () => {
  await fetch('/mock/submit/${id}', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({
    phone: document.getElementById('phone').value, yrs: document.getElementById('yrs').value,
    auth: (document.querySelector('input[name=auth]:checked')||{}).value, col: (document.getElementById('col')||{}).value,
    follow: document.getElementById('follow-company-checkbox').checked,
    cv: (document.getElementById('cvf').files[0]||{}).name || null }) });
  show(3);
};
</script></body></html>`);
  });

  return { app, submitted, searches };
}

module.exports = { createMock, JOBS };
