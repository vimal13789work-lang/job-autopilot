'use strict';
// UI: koi bhi data innerHTML se nahi daala jaata (sirf textContent), taaki job description me chhupa code na chale.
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
    if (r.status === 401) { location.reload(); throw new Error('login'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
    return data;
  }

  let state = null;
  let tab = sessionStorage.getItem('tab') || 'approve';
  const STATUS_TEXT = {
    pending_approval: 'Approval baaki', approved: 'Line me', applying: 'Apply ho raha hai', applied: 'Apply ho gaya',
    needs_attention: 'Jawab chahiye', rejected: 'Mana kiya', low_match: 'Kam match', external: 'Company site par',
    already_applied: 'Pehle se applied', failed: 'Nahi hua',
  };
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
  const rel = (iso) => {
    if (!iso) return '-';
    const s = Math.round((Date.parse(iso) - Date.now()) / 1000);
    const a = Math.abs(s), u = a < 90 ? `${a} sec` : a < 5400 ? `${Math.round(a / 60)} min` : `${Math.round(a / 3600)} ghante`;
    return s >= 0 ? `${u} me` : `${u} pehle`;
  };

  async function refresh() {
    state = await api('/state');
    const s = state.status;
    const li = s.login.linkedin;
    $('#statusbar').replaceChildren(
      h('span', {}, 'Aaj: ', h('b', {}, `${s.appliedToday}/${s.dailyLimit}`), ' apply'),
      h('span', {}, 'LinkedIn: ', h('b', {}, li === true ? 'login hai' : li === false ? 'login chahiye' : 'check nahi kiya')),
      h('span', {}, s.busy ? h('b', {}, s.busy === 'search' ? 'Dhoondh raha hai...' : 'Apply kar raha hai...') : `Agli search: ${s.paused ? 'band' : rel(s.nextSearchAt)}`),
    );
    const pause = $('#btn-pause');
    pause.textContent = s.paused ? 'Chalu karo' : 'Rok do';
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
      h('div', { class: `score ${cls}`, title: 'CV se match' }, `${j.score}`),
      h('div', {},
        h('h3', {}, h('a', { href: j.url, target: '_blank', rel: 'noopener noreferrer' }, j.title)),
        h('div', { class: 'meta' }, [j.company, j.location, j.postedAt && `posted ${j.postedAt}`].filter(Boolean).join(' · ')),
        h('div', { class: 'chips' }, (j.matched || []).map((m) => h('span', { class: 'chip' }, m)), (j.missing || []).map((m) => h('span', { class: 'chip miss', title: 'Aapke CV me nahi' }, m))),
        j.appliedAt && h('div', { class: 'meta' }, `Apply: ${fmtTime(j.appliedAt)}${j.approvedBy === 'auto' ? ' (auto approve)' : ''}`),
        j.status !== 'pending_approval' && j.status !== 'applied' && h('div', { class: 'meta' }, STATUS_TEXT[j.status] || j.status),
        j.lastError && j.status !== 'applied' && h('div', { class: 'note' }, j.lastError),
        j.questions?.length > 0 && j.status === 'needs_attention' && h('div', { class: 'note' }, 'Sawaal: ', j.questions.join(' | ')),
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

  const views = {
    approve: () => jobsView(['pending_approval'], {
      empty: state.status.hasProfile ? 'Abhi koi nayi job approval ke liye nahi hai.' : 'Pehle CV tab me apni CV upload karein.',
      header: (list) => h('div', { class: 'bar' },
        h('div', { class: 'grow' }, state.settings.approveMode === 'auto'
          ? `Auto approve chalu: ${Math.round(state.settings.autoApproveDelaySec / 60)} min me apne aap approve ho jaayengi, agar aap mana na karein.`
          : 'Har job ko aap khud Haan ya Na karein. Haan wali din ki limit ke andar apply hongi.'),
        list.length > 1 && h('button', { class: 'ghost', onclick: async () => { const r = await api('/approve-all', { method: 'POST' }); toast(`${r.approved} approve`); render(); } }, 'Sab Haan')),
      buttons: (j) => [h('button', { onclick: act(j.id, 'approve') }, 'Haan, apply karo'), h('button', { class: 'danger', onclick: act(j.id, 'reject') }, 'Na')],
    }),
    queue: () => jobsView(['approved', 'applying'], {
      empty: 'Line khaali hai.',
      header: () => h('div', { class: 'bar' }, h('div', { class: 'grow' }, `Agla apply: ${state.status.paused ? 'band (Chalu karo dabayein)' : rel(state.status.nextApplyAt) || 'jaldi'}. Aaj ki limit bachi: ${state.status.dailyLimit - state.status.appliedToday}.`)),
      buttons: (j) => (j.status === 'applying' ? [] : [h('button', { class: 'danger', onclick: act(j.id, 'reject') }, 'Hatao')]),
    }),
    applied: () => jobsView(['applied'], { empty: 'Abhi tak koi apply nahi hua.', buttons: () => [] }),
    attention: async () => {
      const qs = state.questions;
      const box = h('div', {},
        h('h2', {}, 'Form ne ye sawaal pooche jinka jawab mere paas nahi tha'),
        h('p', { class: 'muted' }, 'Jawab do, wo yaad rahega aur ruki hui jobs dobara line me lag jaayengi. Andaaza main kabhi nahi lagata.'),
        qs.length ? qs.map((q) => {
          const inp = h('input', { placeholder: 'Aapka jawab (jaise: Yes, 5, 30 days, 12)' });
          return h('div', { class: 'card' }, h('div', {}, q.question), h('div', { class: 'meta' }, `${q.jobs} job ruki hai`),
            h('div', { class: 'row' }, inp, h('button', { onclick: async () => {
              if (!inp.value.trim()) return;
              const r = await api('/answers/question', { method: 'POST', body: { question: q.question, answer: inp.value.trim() } });
              toast(`Save. ${r.requeued} job wapas line me`); render();
            } }, 'Save')));
        }) : h('div', { class: 'empty' }, 'Koi sawaal baaki nahi.'));
      const jobs = await jobsView(['needs_attention'], { empty: '', buttons: (j) => [h('button', { onclick: act(j.id, 'retry') }, 'Dobara try'), h('button', { class: 'danger', onclick: act(j.id, 'reject') }, 'Chhodo')] });
      return [box, h('h2', {}, 'Ruki hui jobs'), jobs];
    },
    other: () => jobsView(['low_match', 'rejected', 'external', 'already_applied', 'failed'], {
      empty: 'Kuch nahi.',
      header: () => h('div', { class: 'bar' }, h('div', { class: 'grow' }, 'Kam match, mana ki hui, company site wali (Easy Apply nahi) aur fail hui jobs. Chahein to yahan se bhi approve kar sakte hain.')),
      buttons: (j) => (['external', 'already_applied'].includes(j.status) ? [h('a', { href: j.url, target: '_blank', rel: 'noopener noreferrer' }, 'Kholo')] : [h('button', { class: 'ghost', onclick: act(j.id, 'approve') }, 'Approve')]),
    }),

    // ---------- CV ----------
    cv: () => {
      const p = state.profile;
      const file = h('input', { type: 'file', accept: '.pdf,.docx,.txt' });
      return [
        h('h2', {}, 'Apni CV'),
        h('div', { class: 'card' },
          h('p', { class: 'muted' }, 'PDF, Word (DOCX) ya TXT. Kisi bhi field ki CV chalegi. CV sirf aapke computer par rehti hai.'),
          h('div', { class: 'row' }, file, h('button', { onclick: async (ev) => {
            if (!file.files[0]) return toast('File chuno');
            const fd = new FormData(); fd.append('cv', file.files[0]);
            ev.target.disabled = true;
            try { await api('/cv', { method: 'POST', form: fd }); toast('CV padh li'); await render(); } catch (e) { toast(e.message); } finally { ev.target.disabled = false; }
          } }, 'Upload'))),
        p && h('div', { class: 'card' },
          h('h2', {}, 'CV se ye samjha'),
          h('table', {}, h('tbody', {},
            h('tr', {}, h('th', {}, 'File'), h('td', {}, `${p.cvName} (${fmtTime(p.uploadedAt)})`)),
            h('tr', {}, h('th', {}, 'Naam'), h('td', {}, p.name || '-')),
            h('tr', {}, h('th', {}, 'Email / Phone'), h('td', {}, `${p.email || '-'} / ${p.phone || '-'}`)),
            h('tr', {}, h('th', {}, 'Experience'), h('td', {}, p.totalYears !== null ? `${p.totalYears} saal` : 'nahi mila (Form ke jawab me bharo)')),
            h('tr', {}, h('th', {}, 'Designation'), h('td', {}, p.titles.join(', ') || '-')),
            h('tr', {}, h('th', {}, 'Skills'), h('td', {}, h('div', { class: 'chips' }, p.skills.map((s) => h('span', { class: 'chip' }, s))))),
            h('tr', {}, h('th', {}, 'Search keywords'), h('td', {}, state.status.keywords.join(', ') || '-', h('div', { class: 'help' }, 'Settings me badal sakte ho'))),
          ))),
      ];
    },

    // ---------- Answers ----------
    answers: () => {
      const a = structuredClone(state.answers);
      const yn = (key, label) => h('label', { class: 'f' }, h('span', {}, label),
        h('select', { onchange: (e) => { a[key] = e.target.value; } }, ['', 'Yes', 'No'].map((v) => h('option', { value: v, selected: a[key] === v }, v || '(mujhse poochho)'))));
      const num = (key, label, help) => h('label', { class: 'f' }, h('span', {}, label),
        h('input', { type: 'number', step: 'any', min: 0, value: a[key] ?? '', oninput: (e) => { a[key] = e.target.value === '' ? null : Number(e.target.value); } }), help && h('div', { class: 'help' }, help));
      const txt = (key, label) => h('label', { class: 'f' }, h('span', {}, label), h('input', { value: a[key] || '', oninput: (e) => { a[key] = e.target.value; } }));
      const customBody = h('tbody', {}, a.custom.map((c, i) => h('tr', {}, h('td', {}, c.question), h('td', {}, c.answer),
        h('td', {}, h('button', { class: 'danger', onclick: (e) => { a.custom.splice(i, 1); e.target.closest('tr').remove(); } }, 'Hatao')))));
      return [
        h('h2', {}, 'Application form ke jawab'),
        h('div', { class: 'warnbox' }, 'Khaali chhoda to form me wo sawaal aane par main ruk jaaunga aur aapse poochhunga. Jo sach ho wahi bharein.'),
        h('div', { class: 'card grid2' },
          txt('phone', 'Mobile number'), txt('city', 'Abhi ka shehar'),
          num('totalYears', 'Kul experience (saal)'), num('noticePeriodDays', 'Notice period (din)'),
          num('currentCtcLakh', 'Current CTC (lakh/saal)'), num('expectedCtcLakh', 'Expected CTC (lakh/saal)'),
          yn('authorizedToWork', 'India me kaam karne ki anumati hai?'), yn('needSponsorship', 'Visa sponsorship chahiye?'),
          yn('willingToRelocate', 'Shehar badalne ko taiyaar?'), yn('comfortableOnsite', 'Office aakar kaam (onsite/hybrid) theek?'),
          yn('hasBachelors', 'Graduation (Bachelor degree) hai?')),
        h('h2', {}, 'Aapke diye hue baaki jawab'),
        h('div', { class: 'card' }, a.custom.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Sawaal'), h('th', {}, 'Jawab'), h('th', {}))), customBody) : h('div', { class: 'muted' }, 'Abhi koi nahi. "Jawab chahiye" tab se judte hain.')),
        h('button', { onclick: async () => { try { const r = await api('/answers', { method: 'PUT', body: a }); toast(`Save ho gaya${r.requeued ? `, ${r.requeued} job wapas line me` : ''}`); render(); } catch (e) { toast(e.message); } } }, 'Save'),
      ];
    },

    // ---------- Settings ----------
    settings: () => {
      const s = structuredClone(state.settings);
      const listEditor = (key, placeholder) => {
        const wrap = h('div', { class: 'list-edit' });
        let draw = () => wrap.replaceChildren(...s[key].map((v, i) => h('span', { class: 'chip' }, v, h('button', { title: 'Hatao', onclick: () => { s[key].splice(i, 1); draw(); } }, '×'))));
        draw();
        const inp = h('input', { placeholder });
        const add = () => { const v = inp.value.trim(); if (v && !s[key].some((x) => x.toLowerCase() === v.toLowerCase())) { s[key].push(v); draw(); } inp.value = ''; };
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
        const out = [wrap, h('div', { class: 'row' }, inp, h('button', { class: 'ghost', onclick: add }, 'Jodo'))];
        if (key === 'locations') {
          // Ek click me kai shehar chuno / hatao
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
          out.push(h('div', { class: 'help' }, 'Jaldi chuno (ek saath kitne bhi):'), sug);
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
      const delayUnit = s.autoApproveDelaySec % 60 === 0 ? 60 : 1;
      let delayVal = s.autoApproveDelaySec / delayUnit, unit = delayUnit;
      const delayBox = h('div', { class: 'row' },
        h('input', { type: 'number', min: 1, value: delayVal, oninput: (e) => { delayVal = Number(e.target.value); } }),
        h('select', { onchange: (e) => { unit = Number(e.target.value); } }, h('option', { value: 1, selected: unit === 1 }, 'second'), h('option', { value: 60, selected: unit === 60 }, 'minute'), h('option', { value: 3600 }, 'ghante')));
      delayBox.hidden = s.approveMode !== 'auto';
      const li = state.status.login.linkedin;
      return [
        h('h2', {}, 'Kahan aur kya dhoondhna hai'),
        h('div', { class: 'card' },
          h('label', { class: 'f' }, h('span', {}, 'Shehar (jitne chahiye, kabhi bhi badlo)')), ...listEditor('locations', 'Jaise: Bengaluru, Pune, Remote'),
          h('label', { class: 'f' }, h('span', {}, 'Job title / keywords (CV se aaye, badal sakte ho)')), ...listEditor('keywords', 'Jaise: .NET Developer'),
          h('div', { class: 'grid2' },
            h('label', { class: 'f' }, h('span', {}, 'Kitni purani job tak'), h('select', { onchange: (e) => { s.datePosted = e.target.value; } },
              [['day', 'Pichhle 24 ghante'], ['week', 'Pichhla hafta'], ['month', 'Pichhla mahina']].map(([v, t]) => h('option', { value: v, selected: s.datePosted === v }, t)))),
            num(() => s.minScore, (v) => { s.minScore = v; }, 'Kam se kam match % (isse kam = "Kam match")', null, { min: 0, max: 100 }),
            num(() => s.searchIntervalMin, (v) => { s.searchIntervalMin = v; }, 'Har kitne minute me nayi search', 'Kam se kam 30', { min: 30 }),
            num(() => s.maxResultsPerSearch, (v) => { s.maxResultsPerSearch = v; }, 'Har search me kitni jobs (har shehar/keyword)', null, { min: 5, max: 50 }))),
        h('h2', {}, 'Approval aur apply'),
        h('div', { class: 'card' },
          h('label', { class: 'f' }, h('span', {}, 'Approval kaise ho')), seg('approveMode', [['manual', 'Main khud Haan/Na karunga'], ['auto', 'Auto approve']]),
          h('div', { class: 'help' }, 'Auto me: nayi job itne samay baad apne aap approve ho jaayegi (agar aapne Na nahi kiya):'), delayBox,
          h('div', { class: 'grid2' },
            num(() => s.dailyLimit, (v) => { s.dailyLimit = v; }, 'Din me zyada se zyada kitne apply', '1 se 50. Kam rakhna account ke liye surakshit hai (10-15 theek).', { min: 1, max: 50 }),
            num(() => s.applyGapSec.min, (v) => { s.applyGapSec.min = v; }, 'Do apply ke beech kam se kam (second)', null, { min: 30 }),
            num(() => s.applyGapSec.max, (v) => { s.applyGapSec.max = v; }, 'Do apply ke beech zyada se zyada (second)', null, { min: 30 }))),
        h('h2', {}, 'Portals'),
        h('div', { class: 'card' },
          h('div', { class: 'bar' }, h('div', { class: 'grow' }, h('b', {}, 'LinkedIn'), ` · ${li === true ? 'login hai' : li === false ? 'login chahiye' : 'abhi check nahi kiya'}`),
            h('button', { class: 'ghost', onclick: async () => { await api('/portals/linkedin/login', { method: 'POST' }); toast('Browser khula. Wahan LinkedIn me login karke ye tab par "Check" dabao.'); } }, 'Login karo'),
            h('button', { class: 'ghost', onclick: async () => { const r = await api('/portals/linkedin/check-login', { method: 'POST' }); toast(r.loggedIn ? 'Login hai' : 'Login nahi mila'); render(); } }, 'Check')),
          h('label', { class: 'f' }, h('input', { type: 'checkbox', checked: s.portals.linkedin.enabled, onchange: (e) => { s.portals.linkedin.enabled = e.target.checked; } }), ' LinkedIn chalu'),
          h('label', { class: 'f' }, h('input', { type: 'checkbox', checked: s.portals.linkedin.easyApplyOnly, onchange: (e) => { s.portals.linkedin.easyApplyOnly = e.target.checked; } }), ' Sirf "Easy Apply" wali jobs (baaki company site par khud apply karni padti hain)'),
          h('label', { class: 'f' }, h('input', { type: 'checkbox', checked: s.headless, onchange: (e) => { s.headless = e.target.checked; } }), ' Browser chhupa kar chalao (headless)'),
          h('div', { class: 'help' }, 'Password kabhi is app me nahi daalna. Login sirf khule browser me, LinkedIn ki apni site par.')),
        h('button', { onclick: async () => {
          s.autoApproveDelaySec = Math.round(delayVal * unit);
          try { await api('/settings', { method: 'PUT', body: s }); toast('Settings save'); render(); } catch (e) { toast(e.message); }
        } }, 'Save settings'),
      ];
    },

    log: async () => {
      const log = await api('/log');
      return [h('h2', {}, 'Activity'), h('div', { class: 'card' }, log.length ? h('table', {}, h('tbody', {}, log.map((l) => h('tr', {},
        h('td', { class: 'meta' }, fmtTime(l.at)), h('td', {}, l.event),
        h('td', {}, [l.title, l.company, l.result, l.count !== undefined && `${l.count}`, l.found !== undefined && `mili ${l.found}, nayi ${l.added}`, ...(l.notes || []), l.message].filter(Boolean).join(' · ')))))) : 'Kuch nahi.')];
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
  $('#btn-search').addEventListener('click', async () => { try { await api('/search-now', { method: 'POST' }); toast('Search shuru'); setTimeout(render, 1500); } catch (e) { toast(e.message); } });
  $('#btn-pause').addEventListener('click', async () => {
    if (state.status.paused && !state.status.hasProfile) return toast('Pehle CV upload karein');
    await api('/pause', { method: 'POST', body: { paused: !state.status.paused } }); render();
  });
  render().catch((e) => toast(e.message));
  // Halka auto-refresh (form bharte waqt nahi)
  setInterval(() => { if (['approve', 'queue', 'applied', 'log'].includes(tab) && document.visibilityState === 'visible') render().catch(() => {}); }, 20000);
})();
