'use strict';
// Board UI. Data is only ever inserted with textContent (never innerHTML), so markup
// hidden inside scraped job titles or descriptions cannot execute.
(() => {
  const $ = (s) => document.querySelector(s);
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  };
  const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3500); };

  async function api(path, { method = 'GET', body, form } = {}) {
    const opts = { method, headers: { 'X-Requested-With': 'job-autopilot' }, credentials: 'same-origin' };
    if (form) opts.body = form; else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    const r = await fetch(`/api${path}`, opts);
    if (r.status === 401) { location.reload(); throw new Error('Session expired'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
    return data;
  }

  let state = null;
  let tab = sessionStorage.getItem('tab') || 'approve';
  const STATUS_TEXT = {
    pending_approval: 'Awaiting approval', approved: 'Queued', applying: 'Applying now', applied: 'Applied',
    needs_attention: 'Needs your input', rejected: 'Rejected', low_match: 'Low match', external: 'Apply on company site',
    already_applied: 'Already applied', failed: 'Failed',
  };
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
  const rel = (iso) => {
    if (!iso) return '-';
    const s = Math.round((Date.parse(iso) - Date.now()) / 1000);
    const a = Math.abs(s), u = a < 90 ? `${a} sec` : a < 5400 ? `${Math.round(a / 60)} min` : `${Math.round(a / 3600)} h`;
    return s >= 0 ? `in ${u}` : `${u} ago`;
  };

  // Desktop notifications when new jobs await approval or an application needs input
  let seen = null;
  const alertsOn = () => localStorage.getItem('alerts') === 'on' && 'Notification' in window && Notification.permission === 'granted';
  function alertChanges(s) {
    const now = { approve: s.counts.pending_approval || 0, attention: s.openQuestions || s.counts.needs_attention || 0, applied: s.counts.applied || 0 };
    if (seen && alertsOn()) {
      const msgs = [];
      if (now.approve > seen.approve) msgs.push(`${now.approve - seen.approve} new matching job${now.approve - seen.approve === 1 ? '' : 's'} awaiting your approval`);
      if (now.attention > seen.attention) msgs.push('An application needs your input');
      if (now.applied > seen.applied) msgs.push(`Applied to ${now.applied - seen.applied} job${now.applied - seen.applied === 1 ? '' : 's'}`);
      if (msgs.length) { try { const n = new Notification('Job Autopilot', { body: msgs.join('. '), tag: 'job-autopilot' }); n.onclick = () => { window.focus(); n.close(); }; } catch { /* best effort */ } }
    }
    seen = now;
  }
  const drawAlerts = () => { const b = $('#btn-alerts'); b.textContent = alertsOn() ? 'Alerts on' : 'Alerts off'; };

  async function refresh() {
    state = await api('/state');
    const s = state.status;
    alertChanges(s);
    drawAlerts();
    const signIn = (v) => (v === true ? 'signed in' : v === false ? 'sign-in required' : 'not checked');
    $('#statusbar').replaceChildren(
      h('span', {}, 'Today: ', h('b', {}, `${s.appliedToday}/${s.dailyLimit}`), ' applied'),
      ...state.portals.filter((p) => state.settings.portals[p.id]?.enabled).map((p) => h('span', {}, `${p.name}: `, h('b', {}, signIn(s.login[p.id])))),
      h('span', {}, s.busy ? h('b', {}, s.busy === 'search' ? 'Searching…' : 'Applying…') : `Next search: ${s.paused ? 'paused' : rel(s.nextSearchAt)}`),
    );
    const pause = $('#btn-pause');
    pause.textContent = s.paused ? 'Start' : 'Pause';
    pause.className = s.paused ? '' : 'danger';
    const c = s.counts;
    $('#b-approve').textContent = c.pending_approval || '';
    $('#b-queue').textContent = (c.approved || 0) + (c.applying || 0) || '';
    $('#b-applied').textContent = c.applied || '';
    $('#b-attention').textContent = s.openQuestions || c.needs_attention || '';
  }

  // ---------- Jobs ----------
  function jobCard(j, buttons) {
    const cls = j.score >= 70 ? 'hi' : j.score >= 45 ? 'mid' : 'lo';
    return h('div', { class: 'card job' },
      h('div', { class: `score ${cls}`, title: 'Match with your CV' }, `${j.score}`),
      h('div', {},
        h('h3', {}, h('a', { href: j.url, target: '_blank', rel: 'noopener noreferrer' }, j.title)),
        h('div', { class: 'meta' }, [j.company, j.location, j.postedAt && `Posted ${j.postedAt}`].filter(Boolean).join(' · ')),
        h('div', { class: 'chips' }, (j.matched || []).map((m) => h('span', { class: 'chip' }, m)), (j.missing || []).map((m) => h('span', { class: 'chip miss', title: 'Not in your CV' }, m))),
        j.appliedAt && h('div', { class: 'meta' }, `Applied ${fmtTime(j.appliedAt)}${j.approvedBy === 'auto' ? ' (auto-approved)' : ''}`),
        j.status !== 'pending_approval' && j.status !== 'applied' && h('div', { class: 'meta' }, STATUS_TEXT[j.status] || j.status),
        j.lastError && j.status !== 'applied' && h('div', { class: 'note' }, j.lastError),
        j.questions?.length > 0 && j.status === 'needs_attention' && h('div', { class: 'note' }, 'Questions: ', j.questions.join(' | ')),
      ),
      h('div', { class: 'btns' }, buttons),
    );
  }
  const act = (id, action) => async () => {
    try { await api(`/jobs/${encodeURIComponent(id)}/${action}`, { method: 'POST' }); await render(); } catch (e) { toast(e.message); }
  };

  async function jobsView(statuses, { empty, buttons, header }) {
    const list = await api(`/jobs?status=${statuses.join(',')}`);
    return [header ? header(list) : null, list.length ? list.map((j) => jobCard(j, buttons(j))) : h('div', { class: 'empty' }, empty)];
  }

  const delayText = (sec) => (sec % 3600 === 0 ? `${sec / 3600} h` : sec % 60 === 0 ? `${sec / 60} min` : `${sec} sec`);

  const views = {
    approve: () => jobsView(['pending_approval'], {
      empty: state.status.hasProfile ? 'No new jobs awaiting approval.' : 'Upload your CV in the CV tab to get started.',
      header: (list) => h('div', { class: 'bar' },
        h('div', { class: 'grow' }, state.settings.approveMode === 'auto'
          ? `Auto-approve is on: jobs are approved automatically after ${delayText(state.settings.autoApproveDelaySec)} unless you reject them.`
          : 'Approve or reject each job. Approved jobs are applied to within your daily limit.'),
        list.length > 1 && h('button', { class: 'ghost', onclick: async () => { const r = await api('/approve-all', { method: 'POST' }); toast(`${r.approved} approved`); render(); } }, 'Approve all')),
      buttons: (j) => [h('button', { onclick: act(j.id, 'approve') }, 'Approve'), h('button', { class: 'danger', onclick: act(j.id, 'reject') }, 'Reject')],
    }),
    queue: () => jobsView(['approved', 'applying'], {
      empty: 'The queue is empty.',
      header: () => h('div', { class: 'bar' }, h('div', { class: 'grow' }, `Next application: ${state.status.paused ? 'paused (press Start)' : rel(state.status.nextApplyAt) === '-' ? 'shortly' : rel(state.status.nextApplyAt)}. Remaining today: ${state.status.dailyLimit - state.status.appliedToday}.`)),
      buttons: (j) => (j.status === 'applying' ? [] : [h('button', { class: 'danger', onclick: act(j.id, 'reject') }, 'Remove')]),
    }),
    applied: () => jobsView(['applied'], { empty: 'No applications yet.', buttons: () => [] }),
    attention: async () => {
      const qs = state.questions;
      const box = h('div', {},
        h('h2', {}, 'Questions the application forms asked'),
        h('p', { class: 'muted' }, 'Answer once and it is remembered. Paused jobs return to the queue automatically. The app never guesses an answer.'),
        qs.length ? qs.map((q) => {
          const inp = h('input', { placeholder: 'Your answer (e.g. Yes, 5, 30, 12)' });
          return h('div', { class: 'card' }, h('div', {}, q.question), h('div', { class: 'meta' }, `${q.jobs} job(s) waiting`),
            h('div', { class: 'row' }, inp, h('button', { onclick: async () => {
              if (!inp.value.trim()) return;
              const r = await api('/answers/question', { method: 'POST', body: { question: q.question, answer: inp.value.trim() } });
              toast(`Saved. ${r.requeued} job(s) re-queued.`); render();
            } }, 'Save')));
        }) : h('div', { class: 'empty' }, 'No open questions.'));
      const jobs = await jobsView(['needs_attention'], { empty: '', buttons: (j) => [h('button', { onclick: act(j.id, 'retry') }, 'Retry'), h('button', { class: 'danger', onclick: act(j.id, 'reject') }, 'Skip')] });
      return [box, h('h2', {}, 'Paused jobs'), jobs];
    },
    other: () => jobsView(['low_match', 'rejected', 'external', 'already_applied', 'failed'], {
      empty: 'Nothing here.',
      header: () => h('div', { class: 'bar' }, h('div', { class: 'grow' }, 'Low-match, rejected, external (no Easy Apply) and failed jobs. You can still approve them from here.')),
      buttons: (j) => (['external', 'already_applied'].includes(j.status) ? [h('a', { href: j.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open')] : [h('button', { class: 'ghost', onclick: act(j.id, 'approve') }, 'Approve')]),
    }),

    // ---------- CV ----------
    cv: () => {
      const p = state.profile;
      const file = h('input', { type: 'file', accept: '.pdf,.docx,.txt' });
      return [
        h('h2', {}, 'Your CV'),
        h('div', { class: 'card' },
          h('p', { class: 'muted' }, 'PDF, Word (DOCX) or plain text, from any field. Your CV stays on this computer.'),
          h('div', { class: 'row' }, file, h('button', { onclick: async (ev) => {
            if (!file.files[0]) return toast('Choose a file first');
            const fd = new FormData(); fd.append('cv', file.files[0]);
            ev.target.disabled = true;
            try { await api('/cv', { method: 'POST', form: fd }); toast('CV processed'); await render(); } catch (e) { toast(e.message); } finally { ev.target.disabled = false; }
          } }, 'Upload'))),
        p && h('div', { class: 'card' },
          h('h2', {}, 'Extracted profile'),
          h('table', {}, h('tbody', {},
            h('tr', {}, h('th', {}, 'File'), h('td', {}, `${p.cvName} (${fmtTime(p.uploadedAt)})`)),
            h('tr', {}, h('th', {}, 'Name'), h('td', {}, p.name || '-')),
            h('tr', {}, h('th', {}, 'Email / Phone'), h('td', {}, `${p.email || '-'} / ${p.phone || '-'}`)),
            h('tr', {}, h('th', {}, 'Experience'), h('td', {}, p.totalYears !== null ? `${p.totalYears} years` : 'Not found (add it under Application answers)')),
            h('tr', {}, h('th', {}, 'Job titles'), h('td', {}, p.titles.join(', ') || '-')),
            h('tr', {}, h('th', {}, 'Skills'), h('td', {}, h('div', { class: 'chips' }, p.skills.map((s) => h('span', { class: 'chip' }, s))))),
            h('tr', {}, h('th', {}, 'Search keywords'), h('td', {}, state.status.keywords.join(', ') || '-', h('div', { class: 'help' }, 'Editable under Settings'))),
          ))),
      ];
    },

    // ---------- Answers ----------
    answers: () => {
      const a = structuredClone(state.answers);
      const yn = (key, label) => h('label', { class: 'f' }, h('span', {}, label),
        h('select', { onchange: (e) => { a[key] = e.target.value; } }, ['', 'Yes', 'No'].map((v) => h('option', { value: v, selected: a[key] === v }, v || '(ask me)'))));
      const num = (key, label, help) => h('label', { class: 'f' }, h('span', {}, label),
        h('input', { type: 'number', step: 'any', min: 0, value: a[key] ?? '', oninput: (e) => { a[key] = e.target.value === '' ? null : Number(e.target.value); } }), help && h('div', { class: 'help' }, help));
      const txt = (key, label) => h('label', { class: 'f' }, h('span', {}, label), h('input', { value: a[key] || '', oninput: (e) => { a[key] = e.target.value; } }));
      const customBody = h('tbody', {}, a.custom.map((c, i) => h('tr', {}, h('td', {}, c.question), h('td', {}, c.answer),
        h('td', {}, h('button', { class: 'danger', onclick: (e) => { a.custom.splice(i, 1); e.target.closest('tr').remove(); } }, 'Remove')))));
      return [
        h('h2', {}, 'Application answers'),
        h('div', { class: 'warnbox' }, 'Fields left blank are never guessed: when a form asks for one, the application pauses and asks you. Enter only accurate information.'),
        h('div', { class: 'card grid2' },
          txt('phone', 'Mobile number'), txt('city', 'Current city'),
          num('totalYears', 'Total experience (years)'), num('noticePeriodDays', 'Notice period (days)'),
          num('currentCtcLakh', 'Current CTC (lakh per annum)'), num('expectedCtcLakh', 'Expected CTC (lakh per annum)'),
          yn('authorizedToWork', 'Authorized to work in India?'), yn('needSponsorship', 'Require visa sponsorship?'),
          yn('willingToRelocate', 'Willing to relocate?'), yn('comfortableOnsite', 'Comfortable working on-site / hybrid?'),
          yn('hasBachelors', "Hold a bachelor's degree?")),
        h('h2', {}, 'Saved answers to other questions'),
        h('div', { class: 'card' }, a.custom.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Question'), h('th', {}, 'Answer'), h('th', {}))), customBody) : h('div', { class: 'muted' }, 'None yet. Answers you give under "Needs input" appear here.')),
        h('button', { onclick: async () => { try { const r = await api('/answers', { method: 'PUT', body: a }); toast(`Saved${r.requeued ? `. ${r.requeued} job(s) re-queued.` : ''}`); render(); } catch (e) { toast(e.message); } } }, 'Save'),
      ];
    },

    // ---------- Settings ----------
    settings: () => {
      const s = structuredClone(state.settings);
      const listEditor = (key, placeholder) => {
        const wrap = h('div', { class: 'list-edit' });
        let draw = () => wrap.replaceChildren(...s[key].map((v, i) => h('span', { class: 'chip' }, v, h('button', { title: 'Remove', onclick: () => { s[key].splice(i, 1); draw(); } }, '×'))));
        draw();
        const inp = h('input', { placeholder });
        const add = () => { const v = inp.value.trim(); if (v && !s[key].some((x) => x.toLowerCase() === v.toLowerCase())) { s[key].push(v); draw(); } inp.value = ''; };
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
        const out = [wrap, h('div', { class: 'row' }, inp, h('button', { class: 'ghost', onclick: add }, 'Add'))];
        if (key === 'locations') {
          // Toggle any number of popular cities with one click each
          const POPULAR = ['Delhi', 'Noida', 'Greater Noida', 'Gurugram', 'Ghaziabad', 'Faridabad', 'Dehradun', 'Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Chennai', 'Kolkata', 'Jaipur', 'Chandigarh', 'Ahmedabad', 'Lucknow', 'Indore', 'Remote'];
          const sug = h('div', { class: 'list-edit' });
          const drawSug = () => sug.replaceChildren(...POPULAR.map((c) => {
            const on = s.locations.some((x) => x.toLowerCase() === c.toLowerCase());
            return h('button', { class: on ? 'pick on' : 'pick', onclick: () => {
              s.locations = on ? s.locations.filter((x) => x.toLowerCase() !== c.toLowerCase()) : [...s.locations, c];
              draw(); drawSug();
            } }, on ? `✓ ${c}` : `+ ${c}`);
          }));
          const origDraw = draw;
          draw = () => { origDraw(); drawSug(); };
          drawSug();
          out.push(h('div', { class: 'help' }, 'Quick select (choose as many as you like):'), sug);
        }
        return out;
      };
      const seg = (key, opts) => {
        const w = h('div', { class: 'seg' });
        const draw = () => w.replaceChildren(...opts.map(([v, t]) => h('button', { class: s[key] === v ? 'on' : '', onclick: () => { s[key] = v; draw(); delayBox.hidden = s.approveMode !== 'auto'; } }, t)));
        draw();
        return w;
      };
      const num = (get, set, label, help, attrs = {}) => h('label', { class: 'f' }, h('span', {}, label),
        h('input', { type: 'number', value: get(), ...attrs, oninput: (e) => set(Number(e.target.value)) }), help && h('div', { class: 'help' }, help));
      const delayUnit = s.autoApproveDelaySec % 3600 === 0 ? 3600 : s.autoApproveDelaySec % 60 === 0 ? 60 : 1;
      let delayVal = s.autoApproveDelaySec / delayUnit, unit = delayUnit;
      const delayBox = h('div', { class: 'row' },
        h('input', { type: 'number', min: 1, value: delayVal, oninput: (e) => { delayVal = Number(e.target.value); } }),
        h('select', { onchange: (e) => { unit = Number(e.target.value); } },
          h('option', { value: 1, selected: unit === 1 }, 'seconds'), h('option', { value: 60, selected: unit === 60 }, 'minutes'), h('option', { value: 3600, selected: unit === 3600 }, 'hours')));
      delayBox.hidden = s.approveMode !== 'auto';
      return [
        h('h2', {}, 'Search'),
        h('div', { class: 'card' },
          h('label', { class: 'f' }, h('span', {}, 'Locations')), ...listEditor('locations', 'Add a city, e.g. Bengaluru, Pune, Remote'),
          h('label', { class: 'f' }, h('span', {}, 'Job titles / keywords (suggested from your CV)')), ...listEditor('keywords', 'e.g. .NET Developer'),
          h('div', { class: 'grid2' },
            h('label', { class: 'f' }, h('span', {}, 'Posted within'), h('select', { onchange: (e) => { s.datePosted = e.target.value; } },
              [['day', 'Past 24 hours'], ['week', 'Past week'], ['month', 'Past month']].map(([v, t]) => h('option', { value: v, selected: s.datePosted === v }, t)))),
            num(() => s.minScore, (v) => { s.minScore = v; }, 'Minimum match score (%)', 'Jobs below this are marked "Low match".', { min: 0, max: 100 }),
            num(() => s.searchIntervalMin, (v) => { s.searchIntervalMin = v; }, 'Search every (minutes)', 'Minimum 30.', { min: 30 }),
            num(() => s.maxResultsPerSearch, (v) => { s.maxResultsPerSearch = v; }, 'Results per keyword and location', null, { min: 5, max: 50 }))),
        h('h2', {}, 'Approval and applying'),
        h('div', { class: 'card' },
          h('label', { class: 'f' }, h('span', {}, 'Approval mode')), seg('approveMode', [['manual', 'Manual'], ['auto', 'Auto-approve']]),
          h('div', { class: 'help' }, 'Auto-approve: a new job is approved automatically after this delay unless you reject it.'), delayBox,
          h('div', { class: 'grid2' },
            num(() => s.autoApplyMinScore, (v) => { s.autoApplyMinScore = v; }, 'Auto-approve only at this match or above (%)', 'Lower matches wait for you to approve them.', { min: 0, max: 100 }),
            num(() => s.dailyLimit, (v) => { s.dailyLimit = v; }, 'Daily application limit', '1 to 50. A lower limit is safer for your account (10–15 recommended).', { min: 1, max: 50 }),
            num(() => s.applyGapSec.min, (v) => { s.applyGapSec.min = v; }, 'Minimum gap between applications (seconds)', null, { min: 30 }),
            num(() => s.applyGapSec.max, (v) => { s.applyGapSec.max = v; }, 'Maximum gap between applications (seconds)', null, { min: 30 }))),
        h('h2', {}, 'Job portals'),
        h('div', { class: 'card' },
          ...state.portals.map((p) => {
            const st = state.status.login[p.id];
            return h('div', { class: 'portal' },
              h('div', { class: 'bar' }, h('div', { class: 'grow' }, h('b', {}, p.name), ` · ${st === true ? 'signed in' : st === false ? 'sign-in required' : 'not checked yet'}`),
                h('button', { class: 'ghost', onclick: async () => { await api(`/portals/${p.id}/login`, { method: 'POST' }); toast(`A browser window opened. Sign in to ${p.name} there, then press "Check".`); } }, 'Sign in'),
                h('button', { class: 'ghost', onclick: async () => { const r = await api(`/portals/${p.id}/check-login`, { method: 'POST' }); toast(r.loggedIn ? 'Signed in' : 'Not signed in'); render(); } }, 'Check')),
              h('label', { class: 'f' }, h('input', { type: 'checkbox', checked: s.portals[p.id].enabled, onchange: (e) => { s.portals[p.id].enabled = e.target.checked; } }), ` Search and apply on ${p.name}`),
              p.id === 'linkedin' && h('label', { class: 'f' }, h('input', { type: 'checkbox', checked: s.portals.linkedin.easyApplyOnly, onchange: (e) => { s.portals.linkedin.easyApplyOnly = e.target.checked; } }), ' Easy Apply jobs only (other jobs must be applied to on the company site)'),
              p.id === 'naukri' && h('div', { class: 'help' }, 'Naukri applies with the profile and resume saved on your Naukri account. Jobs that send you to the company website are listed separately. Naukri allows about 50 applications a day; 10–20 is safer.'));
          }),
          h('label', { class: 'f' }, h('input', { type: 'checkbox', checked: s.headless, onchange: (e) => { s.headless = e.target.checked; } }), ' Run the browser hidden (headless)'),
          h('div', { class: 'help' }, 'Never enter your password in this app. Sign in only in the browser window, on the job site itself.')),
        h('button', { onclick: async () => {
          s.autoApproveDelaySec = Math.round(delayVal * unit);
          try { await api('/settings', { method: 'PUT', body: s }); toast('Settings saved'); render(); } catch (e) { toast(e.message); }
        } }, 'Save settings'),
      ];
    },

    log: async () => {
      const log = await api('/log');
      return [h('h2', {}, 'Activity'), h('div', { class: 'card' }, log.length ? h('table', {}, h('tbody', {}, log.map((l) => h('tr', {},
        h('td', { class: 'meta' }, fmtTime(l.at)), h('td', {}, l.event),
        h('td', {}, [l.title, l.company, l.result, l.count !== undefined && `${l.count}`, l.found !== undefined && `found ${l.found}, new ${l.added}`, ...(l.notes || []), l.message].filter(Boolean).join(' · ')))))) : 'No activity yet.')];
    },
  };

  async function render() {
    await refresh();
    for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('active', b.dataset.tab === tab);
    const content = await views[tab]();
    $('#view').replaceChildren(...[content].flat(3).filter(Boolean));
  }

  document.querySelector('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    tab = b.dataset.tab; sessionStorage.setItem('tab', tab); render().catch((err) => toast(err.message));
  });
  $('#btn-search').addEventListener('click', async () => { try { await api('/search-now', { method: 'POST' }); toast('Search started'); setTimeout(render, 1500); } catch (e) { toast(e.message); } });
  $('#btn-pause').addEventListener('click', async () => {
    if (state.status.paused && !state.status.hasProfile) return toast('Upload your CV first');
    await api('/pause', { method: 'POST', body: { paused: !state.status.paused } }); render();
  });
  $('#btn-alerts').addEventListener('click', async () => {
    if (!('Notification' in window)) return toast('This browser does not support notifications');
    if (alertsOn()) { localStorage.setItem('alerts', 'off'); drawAlerts(); return toast('Alerts off'); }
    if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return toast('Notifications were not allowed');
    localStorage.setItem('alerts', 'on'); drawAlerts(); toast('Alerts on: you will be notified about new matching jobs, even when this tab is in the background.');
  });
  render().catch((e) => toast(e.message));
  // Keep the status (and alerts) up to date even when the tab is in the background
  setInterval(() => { if (document.visibilityState !== 'visible') refresh().catch(() => {}); }, 60000);
  // Light auto-refresh on read-only tabs (never while a form is being edited)
  setInterval(() => { if (['approve', 'queue', 'applied', 'log'].includes(tab) && document.visibilityState === 'visible') render().catch(() => {}); }, 20000);
})();
