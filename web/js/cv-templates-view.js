// CV templates page (#cvt): pick a template, your CV data fills in by itself, then View or Download as PDF.
// A details form, prefilled from the uploaded CV, asks only for what is missing. Everything stays on the device.
import { cvDocument, cvGaps, CV_TEMPLATES, CV_FIELDS, sectionOrder, sectionTitle, templateStyle, fitOnePage } from './core/cvdoc.js';
import { buildDocx } from './core/docx.js';

export function makeCvTemplatesView(ctx) {
  const { h, toast, save, render, go } = ctx;
  const ui = { tpl: 'it-fullstack', accent: '#1f4e8c', viewing: false, field: 'it', pages: 'all' };
  const ACCENTS = ['#1f4e8c', '#0f766e', '#7c3aed', '#b91c1c', '#111827'];

  const doc = () => ctx.state.cvEdits || cvDocument(ctx.state.profile || {}, ctx.state.cvText || '', ctx.state.answers || {});
  const edit = (fn) => { const d = structuredClone(doc()); fn(d); ctx.state.cvEdits = d; save(); };

  // ---------- Rendering one CV in a template ----------
  function renderCv(full, id, accent) {
    const meta = CV_TEMPLATES.find((x) => x.id === id) || CV_TEMPLATES[0];
    const d = meta.pages === 1 ? fitOnePage(full) : full;
    const sec = (key, title, body) => (body ? h('section', { class: `cv-sec cv-${key}` }, h('h2', {}, title), body) : null);
    const ul = (items) => (items?.length ? h('ul', {}, items.map((x) => h('li', {}, x))) : null);
    const skillsBody = d.skillGroups?.length
      ? h('div', { class: 'cv-groups' }, d.skillGroups.map((g) => h('p', {}, h('b', {}, `${g.label}: `), g.items)))
      : d.skills?.length ? h('p', { class: 'cv-skills' }, d.skills.join(' · ')) : null;
    const expBody = d.experience?.length ? h('div', {}, d.experience.map((e) => h('div', { class: 'cv-job' },
      h('div', { class: 'cv-job-head' }, h('b', {}, e.heading), e.period && h('span', { class: 'cv-period' }, e.period)),
      e.sub && h('div', { class: 'cv-sub' }, e.sub),
      ul(e.lines))), d.earlier?.length && h('p', { class: 'cv-earlier' }, h('b', {}, 'Earlier: '), d.earlier.join('; '))) : null;
    const T = (k) => sectionTitle(id, k);
    const parts = {
      summary: sec('summary', T('summary'), d.summary && h('p', {}, d.summary)),
      skills: sec('skills', T('skills'), skillsBody),
      experience: sec('experience', T('experience'), expBody),
      projects: sec('projects', T('projects'), ul(d.projects)),
      education: sec('education', T('education'), ul(d.education)),
      certifications: sec('certifications', T('certifications'), ul(d.certifications)),
      achievements: sec('achievements', T('achievements'), ul(d.achievements)),
      languages: sec('languages', T('languages'), d.languages?.length ? h('p', {}, d.languages.join(', ')) : null),
    };
    const style = templateStyle(id);
    const header = h('header', { class: 'cv-header' }, h('div', { class: 'cv-id' }, h('h1', {}, d.name), d.headline && h('div', { class: 'cv-headline' }, d.headline)),
      style !== 'sidebar' && d.contact?.length && h('div', { class: 'cv-contact' }, style === 'splithead' ? d.contact.map((c) => h('div', {}, c)) : d.contact.join('  |  ')));
    const main = sectionOrder(id).map((k) => parts[k]).filter(Boolean);
    const root = h('div', { class: `cvdoc t-${style} tpl-${id}${meta.pages === 1 ? ' one-page' : ''}` });
    root.style.setProperty('--cv-accent', accent); // CSSOM, allowed by the site's content security policy
    if (style === 'sidebar') {
      root.append(header, h('div', { class: 'cv-cols' },
        h('aside', { class: 'cv-side' },
          ...[d.contact?.length && h('section', {}, h('h2', {}, 'Contact'), ul(d.contact)),
            parts.skills, parts.certifications, parts.languages].filter(Boolean)),
        h('div', { class: 'cv-main' }, ...main)));
    } else root.append(header, ...main);
    if (d.notice) root.append(h('p', { class: 'cv-foot' }, d.notice));
    return root;
  }

  function download(id) {
    ctx.noteCv?.(`${(CV_TEMPLATES.find((x) => x.id === id) || CV_TEMPLATES[0]).name} (PDF)`);
    const page = h('div', { id: 'print-cvdoc' }, renderCv(doc(), id, ui.accent));
    document.getElementById('print-cvdoc')?.remove();
    document.body.append(page);
    document.documentElement.classList.add('printing-cv');
    const done = () => { document.documentElement.classList.remove('printing-cv'); page.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    toast('Choose "Save as PDF" in the print window');
    setTimeout(() => window.print(), 50);
  }

  // Editable Word file in the same section order, headings and colour (one column, so ATS-safe)
  function downloadWord(id) {
    const meta = CV_TEMPLATES.find((x) => x.id === id) || CV_TEMPLATES[0];
    ctx.noteCv?.(`${meta.name} (Word)`);
    const full = doc();
    const d = meta.pages === 1 ? fitOnePage(full) : full;
    const order = meta.style === 'sidebar' ? ['summary', 'skills', 'experience', 'projects', 'education', 'certifications', 'achievements', 'languages'] : sectionOrder(id);
    const titles = Object.fromEntries(order.map((k) => [k, sectionTitle(id, k)]));
    const blob = new Blob([buildDocx(d, { order, titles, accent: ui.accent })], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(d.name || 'CV').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '_') || 'CV'}_${meta.name.replace(/[^\w]+/g, '_')}.docx`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Word file downloaded. Open it in Word or Google Docs to edit.');
  }

  // How each CV is doing: sent, replies and interviews (recorded when a job is marked applied)
  function statsCard() {
    const rows = ctx.cvStats?.() || [];
    if (!rows.length) return h('p', { class: 'muted small' }, 'Tip: download a CV here, then mark a job "Applied". The app notes which CV each job got and shows which one brings more interviews.');
    return h('div', { class: 'card' }, h('h3', {}, 'Which CV works best'),
      h('table', { class: 'health' }, h('thead', {}, h('tr', {}, h('th', {}, 'CV'), h('th', {}, 'Sent'), h('th', {}, 'Replies'), h('th', {}, 'Interviews'), h('th', {}, 'Interview rate'))),
        h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, String(r.sent)), h('td', {}, String(r.replies)), h('td', {}, String(r.interviews)), h('td', {}, `${r.interviewRate}%`))))),
      h('p', { class: 'muted small' }, 'Fair comparisons need a few applications per CV; after 10 or more, the top row is the one to keep using.'));
  }

  // ---------- Details form: prefilled from the CV, asks for what is missing ----------
  function detailsCard(d) {
    const gaps = cvGaps(d);
    const field = (label, value, onSave, opts = {}) => {
      const el = h(opts.rows ? 'textarea' : 'input', { 'aria-label': label, placeholder: opts.placeholder || '', ...(opts.rows ? { rows: opts.rows } : {}), class: opts.missing ? 'missing' : '' });
      el.value = value || '';
      el.addEventListener('change', () => { edit((x) => onSave(x, el.value)); render(); });
      return h('label', { class: 'f' }, h('span', {}, label, opts.missing && h('span', { class: 'chip warn' }, 'Needed')), el);
    };
    const miss = (f) => gaps.some((g) => g.field === f || g.field.startsWith(`${f}.`));
    const contactOf = (re) => d.contact.find((c) => re.test(c)) || '';
    const setContact = (x, re, v) => { x.contact = x.contact.filter((c) => !re.test(c)); if (v.trim()) x.contact.push(v.trim()); };
    return h('details', { class: 'card cv-details', open: gaps.length > 0 },
      h('summary', {}, h('b', {}, 'Your CV details'), ` · ${gaps.length ? `${gaps.length} thing${gaps.length > 1 ? 's' : ''} to add` : 'complete'}`),
      h('p', { class: 'muted small' }, 'Filled in from your uploaded CV. Add what is missing and every template updates. Saved only on this device.'),
      gaps.length > 0 && h('div', { class: 'banner warn' }, h('b', {}, 'To make your CV stronger, add: '), h('ul', { class: 'list' }, gaps.map((g) => h('li', {}, g.text)))),
      h('div', { class: 'grid2' },
        field('Full name', d.name === 'Your name' ? '' : d.name, (x, v) => { x.name = v.trim() || 'Your name'; }, { missing: miss('name') }),
        field('Title line', d.headline, (x, v) => { x.headline = v.trim(); }, { placeholder: 'Senior .NET Developer · 9 years of experience', missing: miss('headline') }),
        field('Email', contactOf(/@/), (x, v) => setContact(x, /@/, v), { missing: miss('email') }),
        field('Mobile number', contactOf(/^\+?[\d\s-]{10,}$/), (x, v) => setContact(x, /^\+?[\d\s-]{10,}$/, v), { missing: miss('phone') }),
        field('LinkedIn link', contactOf(/linkedin\.com/i), (x, v) => setContact(x, /linkedin\.com/i, v), { placeholder: 'linkedin.com/in/your-name', missing: miss('linkedin') }),
        field('City', contactOf(/^[A-Za-z .]{3,30}$/), (x, v) => setContact(x, /^[A-Za-z .]{3,30}$/, v))),
      field('Summary (2–3 lines)', d.summary, (x, v) => { x.summary = v.trim(); }, { rows: 3, missing: miss('summary') }),
      field('Skills (comma separated)', (d.skills || []).join(', '), (x, v) => { x.skills = v.split(',').map((s) => s.trim()).filter(Boolean); x.skillGroups = []; }, { rows: 2, missing: miss('skills') }),
      h('h4', {}, 'Experience (latest first)'),
      ...d.experience.map((e, i) => h('div', { class: 'cv-exp-edit' },
        h('div', { class: 'grid2' },
          field('Title and company', e.heading, (x, v) => { x.experience[i].heading = v.trim(); }),
          field('Dates', e.period, (x, v) => { x.experience[i].period = v.trim(); }, { placeholder: 'Jan 2020 – Present', missing: miss(`experience.${i}`) && !e.period })),
        field('What you did (one point per line, with numbers where you can)', e.lines.join('\n'), (x, v) => { x.experience[i].lines = v.split('\n').map((s) => s.trim()).filter(Boolean); }, { rows: 4, missing: e.lines.length < 2 }),
        h('button', { class: 'ghost sm', onclick: () => { edit((x) => x.experience.splice(i, 1)); render(); } }, 'Remove this job'))),
      h('button', { class: 'ghost sm', onclick: () => { edit((x) => x.experience.unshift({ heading: 'Job title | Company', period: '', lines: [] })); render(); } }, '+ Add a job'),
      field('Projects (one per line)', (d.projects || []).join('\n'), (x, v) => { x.projects = v.split('\n').map((s) => s.trim()).filter(Boolean); }, { rows: 3 }),
      field('Education (one per line)', (d.education || []).join('\n'), (x, v) => { x.education = v.split('\n').map((s) => s.trim()).filter(Boolean); }, { rows: 2, missing: miss('education') }),
      field('Certifications (one per line)', (d.certifications || []).join('\n'), (x, v) => { x.certifications = v.split('\n').map((s) => s.trim()).filter(Boolean); }, { rows: 2 }),
      field('Achievements and awards (one per line)', (d.achievements || []).join('\n'), (x, v) => { x.achievements = v.split('\n').map((s) => s.trim()).filter(Boolean); }, { rows: 2 }),
      field('Languages (comma separated)', (d.languages || []).join(', '), (x, v) => { x.languages = v.split(',').map((s) => s.trim()).filter(Boolean); }),
      ctx.state.cvEdits && h('button', { class: 'ghost sm', onclick: () => { if (confirm('Discard your edits and fill again from the uploaded CV?')) { delete ctx.state.cvEdits; save(); render(); } } }, 'Fill again from my CV'));
  }

  return function viewCvTemplates() {
    if (!ctx.state.profile) {
      return h('div', { class: 'empty' }, h('h2', {}, 'CV templates'), h('p', {}, 'Upload your CV first. Your details then fill every template by themselves.'), h('button', { onclick: () => go('#cv') }, 'Upload CV'));
    }
    const d = doc();
    const t = CV_TEMPLATES.find((x) => x.id === ui.tpl) || CV_TEMPLATES[0];
    const viewer = ui.viewing && h('div', { class: 'cv-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${t.name} CV preview`, onclick: (e) => { if (e.target.classList.contains('cv-viewer')) { ui.viewing = false; render(); } } },
      h('div', { class: 'cv-viewer-bar' }, h('b', {}, t.name), h('span', { class: 'grow' }),
        h('button', { onclick: () => download(t.id) }, 'Download PDF'), h('button', { onclick: () => downloadWord(t.id) }, 'Download Word'), h('button', { class: 'ghost', onclick: () => { ui.viewing = false; render(); } }, 'Close')),
      !t.ats && h('p', { class: 'banner warn small cv-viewer-note' }, 'Two-column layouts can be read in the wrong order by job-portal software (ATS). Use this one when you email your CV to a person.'),
      h('div', { class: 'cv-paper big' }, renderCv(d, t.id, ui.accent)));
    if (viewer) setTimeout(() => document.querySelector('.cv-viewer .cv-viewer-bar button:last-child')?.focus(), 0);
    return [
      h('div', { class: 'card' }, h('h2', {}, 'CV templates'),
        h('p', { class: 'muted small' }, 'Every template follows what recruiters and applicant tracking systems (ATS) read best: latest job first, one column, standard headings and real text. Recruiters spend only seconds on a first look, so the important parts come first. Pick one; your details fill in by themselves.'),
        h('div', { class: 'row wrap' }, h('span', { class: 'small muted' }, 'Colour:'),
          h('div', { class: 'row', role: 'radiogroup', 'aria-label': 'Colour' }, ACCENTS.map((c) => { const b = h('button', { class: `swatch ${ui.accent === c ? 'on' : ''}`, 'aria-label': `Colour ${c}`, 'aria-checked': String(ui.accent === c), role: 'radio', onclick: () => { ui.accent = c; render(); } }); b.style.background = c; return b; }))),
        h('div', { class: 'chips scroll', role: 'group', 'aria-label': 'Field' }, Object.entries(CV_FIELDS).filter(([k]) => k !== 'any').map(([k, v]) => h('button', { class: `pill ${ui.field === k ? 'on' : ''}`, 'aria-pressed': String(ui.field === k), onclick: () => { ui.field = k; render(); } }, v))),
        h('div', { class: 'chips scroll', role: 'group', 'aria-label': 'Length' }, [['all', 'Any length'], ['1', 'Single page'], ['2', 'Multi-page']].map(([k, v]) => h('button', { class: `pill ${ui.pages === k ? 'on' : ''}`, 'aria-pressed': String(ui.pages === k), onclick: () => { ui.pages = k; render(); } }, v))),
        h('div', { class: 'tpl-grid', 'aria-label': 'CV templates' }, CV_TEMPLATES.filter((x) => (ui.field === 'all' || x.field === ui.field || x.field === 'any') && (ui.pages === 'all' || String(x.pages) === ui.pages)).sort((a, b) => (b.field === ui.field) - (a.field === ui.field)).map((x) => h('div', {
          class: `tpl ${x.id === t.id ? 'on' : ''}`,
        }, h('div', { class: 'tpl-thumbwrap' },
          h('button', { class: 'tpl-thumb', 'aria-label': `Choose ${x.name}`, onclick: () => { ui.tpl = x.id; render(); } }, renderCv(d, x.id, ui.accent)),
          // View and Download right on each template tile
          h('div', { class: 'tpl-overlay' },
            h('button', { class: 'sm', onclick: () => { ui.tpl = x.id; ui.viewing = true; render(); } }, 'View'),
            h('button', { class: 'sm', onclick: () => { ui.tpl = x.id; download(x.id); } }, 'PDF'),
            h('button', { class: 'sm', onclick: () => { ui.tpl = x.id; downloadWord(x.id); } }, 'Word'))),
        h('div', { class: 'tpl-name' }, x.name, x.best && h('span', { class: 'chip ok' }, 'Most recommended'), h('span', { class: 'chip' }, x.pages === 1 ? 'Single page' : 'Multi-page'), x.field !== 'any' && h('span', { class: 'chip' }, CV_FIELDS[x.field]), !x.ats && h('span', { class: 'chip warn' }, 'Not ATS-safe')),
        h('div', { class: 'tpl-about small muted' }, x.about))))),
      statsCard(),
      detailsCard(d),
      viewer,
    ];
  };
}
