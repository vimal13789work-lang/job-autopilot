// Interview page: company snapshot, questions from the user's CV and a mock interview with
// feedback (what went well, what to fix and how, the expected answer). One page for all of it.
import { companySnapshot, companyDirectory, sortCompanies, COMPANY_SORTS } from './core/company.js';
import { cvQuestions, scoreAnswer, sessionSummary, prepTrend } from './core/prep.js';
import { aiReady, askAI, questionsPrompt, gradePrompt, companyPrompt, cleanQuestions, cleanGrade, cleanCompany } from './core/ai.js';
import { INTERVIEW, GENERAL, HR_ROUND, ASK_THEM } from './data/interview.js';
import { qKey } from './core/hub.js';
import { dayKey } from './core/learning.js';
import { canListen, canSpeak, listen, speak, stopSpeaking, feedbackSpeech } from './voice.js';

// Page state kept in memory (finished sessions are saved in state.prep.history)
const ui = { target: '', round: 'mixed', level: 'medium', aiQs: {}, busy: '', mock: null, compSort: 'best', compQ: '', showCompanies: false };

export function makePrepView(ctx) {
  const { h, link, toast, save, render, go, jobs, companyLogo, lakh, STATUS, copyText } = ctx;
  const ai = () => ({ provider: ctx.state.settings.aiProvider, key: ctx.state.keys.aiKey, model: ctx.state.settings.aiModel });
  const P = () => (ctx.state.prep ||= { history: [] });
  const L = () => ctx.state.learning;
  const fmtPay = (p) => (p ? `${lakh(p.min)}${p.max !== p.min ? ` – ${lakh(p.max)}` : ''}` : '');

  async function run(label, fn) {
    if (ui.busy) return;
    ui.busy = label; render();
    try { await fn(); } catch (e) { toast(e.message || String(e)); } finally { ui.busy = ''; render(); }
  }

  // ---------- Target: a job from the tracker, or general practice from the CV ----------
  function targetPicker(list) {
    const rank = { interview: 0, shortlisted: 1, applied: 2, offer: 3, new: 4 };
    const pick = list.filter((j) => j.company && !j.archived && j.status !== 'dismissed')
      .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (b.score || 0) - (a.score || 0)).slice(0, 60);
    return h('label', { class: 'f' }, h('span', {}, 'Prepare for'),
      h('select', { 'aria-label': 'Prepare for', onchange: (e) => { ui.target = e.target.value; ui.mock = null; go(e.target.value ? `#prep/${encodeURIComponent(e.target.value)}` : '#prep'); } },
        h('option', { value: '' }, 'General practice from my CV'),
        pick.map((j) => h('option', { value: j.id, selected: ui.target === j.id }, `${j.company} · ${j.title}${STATUS[j.status] ? ` (${STATUS[j.status]})` : ''}`))));
  }

  // ---------- Company snapshot ----------
  function companyCard(j, all) {
    const c = companySnapshot(j, all, { profileSkills: ctx.state.profile?.skills || [], interview: INTERVIEW, general: GENERAL });
    if (!c) return null;
    const brief = j.aiCompany;
    const groups = [...new Set(c.links.map((l) => l.group))];
    return h('div', { class: 'card company-card' },
      h('div', { class: 'job-head' }, companyLogo(j.company, 'lg'),
        h('div', {}, h('h2', {}, c.name), h('div', { class: 'chips' },
          c.type && h('span', { class: 'chip' }, c.type),
          c.hiring && h('span', { class: `chip ${c.recent ? 'ok' : ''}` }, c.hiring),
          ...c.modes.map((m) => h('span', { class: 'chip' }, m))))),
      c.flags.length > 0 && h('div', { class: `banner ${c.flags.some((f) => f.level === 'danger') ? 'bad' : 'warn'}`, role: 'alert' },
        h('b', {}, c.flags.some((f) => f.level === 'danger') ? 'Careful: possible scam signs' : 'Worth checking'),
        h('ul', { class: 'list' }, c.flags.map((f) => h('li', {}, f.text)))),
      c.agency && h('p', { class: 'small why' }, `${c.agency.why} Ask which company you would actually work for and whose payroll you would be on.`),
      h('div', { class: 'stats' },
        stat('Open jobs in your list', c.openings),
        stat('Posted in last 30 days', c.recent),
        c.skillFit !== null && stat('Their skills on your CV', `${c.skillFit}%`),
        c.reply && stat('Replied to you', `${c.reply.replied}/${c.reply.applied}`)),
      c.pay && h('p', {}, h('b', {}, 'Pay seen in their listings: '), fmtPay(c.pay), ` (${c.pay.n} listing${c.pay.n > 1 ? 's' : ''})`,
        c.market && h('span', { class: 'muted' }, ` · same role elsewhere: ${fmtPay(c.market)}`),
        c.payVerdict && h('span', { class: `chip ${c.payVerdict === 'above' ? 'ok' : c.payVerdict === 'below' ? 'warn' : ''}` }, { above: 'Pays above market', below: 'Pays below market', similar: 'Pays about market rate' }[c.payVerdict])),
      c.experience && h('p', { class: 'small' }, `Experience they ask for: ${c.experience.min}${c.experience.max > c.experience.min ? `–${c.experience.max}` : '+'} years`),
      c.cities.length > 0 && h('p', { class: 'small' }, `Locations: ${c.cities.join(', ')}`),
      c.roles.length > 1 && h('p', { class: 'small' }, `Roles open: ${c.roles.join(' · ')}`),
      c.skills.length > 0 && h('div', {}, h('div', { class: 'small muted' }, 'Skills they ask for most (✓ on your CV)'),
        h('div', { class: 'chips' }, c.skills.map((s) => h('span', { class: `chip ${s.have ? 'ok' : 'warn'}`, title: `In ${s.n} of their listings` }, `${s.have ? '✓ ' : ''}${s.skill}`)))),
      c.reply && h('p', { class: 'small' }, `Your applications here: ${c.reply.applied} sent, ${c.reply.interviews} interview${c.reply.interviews === 1 ? '' : 's'}, ${c.reply.offers} offer${c.reply.offers === 1 ? '' : 's'}`,
        c.reply.avgDays !== null ? ` · they usually reply in about ${c.reply.avgDays} day${c.reply.avgDays === 1 ? '' : 's'}` : '',
        c.reply.waitingDays !== null ? ` · oldest one waiting ${c.reply.waitingDays} days` : ''),
      // AI briefing (optional)
      h('div', { class: 'ai-box' },
        h('div', { class: 'bar' }, h('h3', {}, 'Company briefing'),
          aiReady(ai()) ? h('button', { class: 'ghost sm', disabled: !!ui.busy, onclick: () => run('company', async () => {
            const [sys, user] = companyPrompt({ company: j.company, job: j });
            j.aiCompany = { ...cleanCompany(await askAI(ai(), sys, user)), at: new Date().toISOString() }; save();
          }) }, ui.busy === 'company' ? 'Thinking…' : brief ? 'Refresh with AI' : '✦ Brief me with AI')
            : h('a', { href: '#settings', class: 'small' }, 'Add a free AI key for a briefing')),
        brief ? [
          !brief.known && h('p', { class: 'small why' }, 'The AI does not know this company well, so this is general advice for the role.'),
          brief.about && h('p', {}, brief.about),
          section('What employees often mention', brief.culture),
          section('Usual interview rounds', brief.process, 'ol'),
          section('Topics they focus on', brief.focus),
          section('How to prepare', brief.tips),
          section('Smart questions to ask them', brief.askThem),
          h('p', { class: 'muted small' }, `AI summary from public knowledge (${new Date(brief.at).toLocaleDateString('en-IN')}). It can be out of date: check the reviews below.`),
        ] : h('p', { class: 'muted small' }, 'Reviews, salaries and real interview experiences are one tap away below.')),
      h('details', { class: 'links' }, h('summary', {}, 'Reviews, salaries and interview experiences'),
        groups.map((g) => h('div', {}, h('div', { class: 'small muted' }, g), h('ul', { class: 'list' }, c.links.filter((l) => l.group === g).map((l) => h('li', {}, link(l.url, l.label))))))));
  }
  const stat = (label, v) => h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(v)), h('div', { class: 'stat-l' }, label));
  const section = (title, items, tag = 'ul') => (items?.length ? h('div', {}, h('div', { class: 'small muted' }, title), h(tag, { class: 'list' }, items.map((x) => h('li', {}, x)))) : null);

  // ---------- Questions ----------
  function questionsFor(j) {
    const key = `${j?.id || 'general'}|${ui.round}|${ui.level}`;
    const local = cvQuestions(ctx.state.profile || {}, ctx.state.cvText, { job: j, interview: INTERVIEW, general: GENERAL, hr: HR_ROUND, round: ui.round, practised: L().practised || {} });
    return { key, list: ui.aiQs[key] || local, fromAi: !!ui.aiQs[key] };
  }

  function questionsCard(j) {
    const { key, list, fromAi } = questionsFor(j);
    const sel = (label, val, opts, on) => h('label', { class: 'f' }, h('span', {}, label), h('select', { 'aria-label': label, onchange: (e) => { on(e.target.value); ui.mock = null; render(); } }, Object.entries(opts).map(([v, t]) => h('option', { value: v, selected: val === v }, t))));
    const canAi = aiReady(ai());
    return h('div', { class: 'card' },
      h('div', { class: 'bar' }, h('h3', {}, j ? `Questions for ${j.company}` : 'Questions from your CV'), h('span', { class: 'chip' }, fromAi ? '✦ AI' : 'Built-in')),
      h('div', { class: 'grid2' },
        sel('Round', ui.round, { mixed: 'Technical + HR', technical: 'Technical', hr: 'HR and behaviour' }, (v) => { ui.round = v; }),
        sel('Level', ui.level, { easy: 'Easy', medium: 'Medium', hard: 'Hard' }, (v) => { ui.level = v; })),
      !ctx.state.cvText && h('p', { class: 'small why' }, h('a', { href: '#cv' }, 'Upload your CV'), ' to get questions about your own projects.'),
      h('ol', { class: 'qa' }, list.map((x) => h('li', {}, h('b', {}, x.q), h('div', { class: 'small muted' }, [x.skill, x.why].filter(Boolean).join(' · '))))),
      h('div', { class: 'row wrap' },
        h('button', { disabled: !list.length, onclick: () => startMock(j, list) }, 'Start mock interview'),
        canAi && h('button', { class: 'ghost', disabled: !!ui.busy, onclick: () => run('questions', async () => {
          const [sys, user] = questionsPrompt({ profile: ctx.state.profile || {}, job: j, round: ui.round, level: ui.level, n: 8 });
          const qs = cleanQuestions(await askAI(ai(), sys, user), 10);
          if (!qs.length) throw new Error('The AI returned no questions. Try again.');
          ui.aiQs[key] = qs;
        }) }, ui.busy === 'questions' ? 'Writing questions…' : '✦ AI questions for my tech stack'),
        fromAi && h('button', { class: 'ghost', onclick: () => { delete ui.aiQs[key]; render(); } }, 'Use built-in questions'),
        h('button', { class: 'ghost sm', onclick: () => copyText(list.map((x, i) => `${i + 1}. ${x.q}${x.cover ? `\n   Cover: ${x.cover}` : ''}`).join('\n'), 'Questions copied') }, 'Copy')),
      !aiReady(ai()) && h('p', { class: 'muted small' }, 'Tip: add a free Gemini or Groq key under Settings → AI help for questions written for your CV and detailed feedback on every answer.'));
  }

  // ---------- Prepare interview using AI (signed-in users) ----------
  // Needs the Google sign-in (Online mode) and a free AI key. Writes questions from the CV for the chosen
  // job, and a company briefing when a job is chosen. Name, email, phone and links are removed first.
  function aiPrepCard(j) {
    const signedIn = ctx.state.mode === 'online' && !!ctx.state.cloud;
    const privacy = h('div', { class: 'muted small privacy-note' },
      h('b', {}, '🔒 What the AI sees: only your tech stack and years of experience'),
      h('ul', { class: 'list' },
        h('li', {}, `Sent: your skills (${(ctx.state.profile?.skills || []).slice(0, 8).join(', ') || 'from your CV'}${(ctx.state.profile?.skills || []).length > 8 ? '…' : ''}) and ${ctx.state.profile?.totalYears ?? '?'} years of experience, plus the public job listing you chose.`),
        h('li', {}, 'Never sent: your CV, name, phone number, email, address, college, employers or projects.'),
        h('li', {}, 'In a mock interview, the answer you type is sent for feedback, with any name, email or phone number in it removed.'),
        h('li', {}, 'Your CV and all your data stay on this device, encrypted if you set a password under Settings. Nothing is sold or shared.')));
    let body;
    if (!signedIn) {
      body = [h('p', {}, 'To prepare with AI, sign in with your Google account first.'),
        h('button', { onclick: () => ctx.signIn() }, 'Sign in with Google')];
    } else if (!aiReady(ai())) {
      body = [h('p', {}, `Signed in as ${ctx.state.cloud.email || ctx.state.cloud.name}. One more step: turn on Gemini with your Google account.`),
        ctx.geminiSetup(() => render())];
    } else {
      body = [h('p', {}, j ? `Questions for your tech stack and the ${j.title} role at ${j.company}, plus a company briefing.` : 'Questions for your tech stack and experience. Choose a job above to also get a company briefing.'),
        h('button', { disabled: !!ui.busy, onclick: () => run('aiprep', async () => {
          const [sys, user] = questionsPrompt({ profile: ctx.state.profile || {}, job: j, round: ui.round, level: ui.level, n: 8 });
          const qs = cleanQuestions(await askAI(ai(), sys, user), 10);
          if (!qs.length) throw new Error('The AI returned no questions. Try again.');
          ui.aiQs[questionsFor(j).key] = qs;
          if (j) { const [s2, u2] = companyPrompt({ company: j.company, job: j }); j.aiCompany = { ...cleanCompany(await askAI(ai(), s2, u2)), at: new Date().toISOString() }; save(); }
          toast('Your AI interview prep is ready below');
        }) }, ui.busy === 'aiprep' ? 'Preparing…' : '✦ Prepare interview using AI')];
    }
    return h('div', { class: 'card ai-prep' }, h('h3', {}, 'Prepare interview using AI'), ...body, privacy);
  }

  // ---------- Mock interview ----------
  function startMock(j, list) {
    ui.mock = { jobId: j?.id || '', target: j ? `${j.company} · ${j.title}` : 'General', list: list.map((x) => ({ ...x })), i: 0, at: Date.now(), results: [], answer: '', feedback: null };
    render();
    setTimeout(() => document.getElementById('mock-answer')?.focus(), 50);
  }

  async function check(m, j) {
    const x = m.list[m.i];
    const local = scoreAnswer(m.answer, x.cover);
    m.feedback = { ...local, verdict: '', expected: local.expected.join('\n'), followUp: '', ai: false };
    render();
    if (aiReady(ai()) && m.answer.trim()) {
      await run('grade', async () => {
        const [sys, user] = gradePrompt({ question: x.q, cover: x.cover, answer: m.answer, job: j, profile: ctx.state.profile || {} });
        m.feedback = cleanGrade(await askAI(ai(), sys, user));
      });
    }
    if (voiceOn()) {
      const x2 = m.list[m.i];
      // Hands-free: add the interviewer's follow-up question next, like a real interview
      if (handsFree() && m.feedback?.followUp && !x2.isFollowUp) m.list.splice(m.i + 1, 0, { q: m.feedback.followUp, skill: x2.skill, why: 'Follow-up question', cover: '', isFollowUp: true });
      const said = speak(feedbackSpeech(m.feedback), { lang: voiceLang() });
      if (handsFree()) said.then(() => setTimeout(() => { if (ui.mock === m && m.feedback && voiceOn() && handsFree()) { next(m); } }, 700));
    }
  }

  // ---------- Voice: speak your answer, hear the question and the feedback ----------
  const voiceOn = () => !!ctx.state.settings.prepVoice;
  const voiceLang = () => ctx.state.settings.prepVoiceLang || 'en-IN';
  const handsFree = () => voiceOn() && !!ctx.state.settings.prepHandsFree && canListen();
  let stopListening = null;
  let silence = null;
  function toggleListen(m, j) {
    if (stopListening) { stopListening(); stopListening = null; ui.listening = false; render(); return; }
    stopSpeaking();
    const base = m.answer ? `${m.answer.trim()} ` : '';
    ui.listening = true; ui.voiceError = '';
    stopListening = listen({
      lang: voiceLang(),
      onText: (finalText, interim) => {
        m.answer = `${base}${finalText}`.trim();
        const ta = document.getElementById('mock-answer');
        if (ta) ta.value = interim ? `${m.answer} ${interim}` : m.answer;
        // Hands-free: 4 seconds of silence after some answer = done, check it
        if (handsFree()) { clearTimeout(silence); silence = setTimeout(() => { if (ui.listening && m.answer.trim() && ui.mock === m) stopAndCheck(m, j); }, 4000); }
      },
      onEnd: () => { clearTimeout(silence); stopListening = null; ui.listening = false; render(); },
      onError: (msg) => { clearTimeout(silence); stopListening = null; ui.listening = false; ui.voiceError = msg; render(); },
    });
    render();
  }
  function stopAndCheck(m, j) {
    if (stopListening) { stopListening(); stopListening = null; ui.listening = false; }
    setTimeout(() => check(m, j), 300); // let the last words arrive
  }
  function voiceBar(m, j) {
    const x = m.list[m.i];
    if (voiceOn() && m.spokenFor !== m.i && !m.feedback) {
      m.spokenFor = m.i;
      setTimeout(() => speak(`${x.isFollowUp ? 'Follow-up. ' : ''}${x.q}`, { lang: voiceLang() }).then(() => {
        // Hands-free: start listening as soon as the question has been read
        if (handsFree() && ui.mock === m && !m.feedback && !stopListening && m.list[m.i] === x) toggleListen(m, j);
      }), 200);
    }
    return h('div', { class: 'voice-bar' },
      h('label', { class: 'small check' }, h('input', { type: 'checkbox', checked: voiceOn(), onchange: (e) => { ctx.state.settings.prepVoice = e.target.checked; save(); if (!e.target.checked) stopSpeaking(); render(); } }), ' Voice mode: hear each question and the feedback, and answer by speaking'),
      voiceOn() && canListen() && h('label', { class: 'small check' }, h('input', { type: 'checkbox', checked: !!ctx.state.settings.prepHandsFree, onchange: (e) => { ctx.state.settings.prepHandsFree = e.target.checked; save(); render(); } }), ' Hands-free: listen by itself, check after 4 seconds of silence, ask follow-ups, then go to the next question'),
      voiceOn() && h('select', { 'aria-label': 'Speaking language', onchange: (e) => { ctx.state.settings.prepVoiceLang = e.target.value; save(); } },
        [['en-IN', 'English (India)'], ['en-US', 'English (US)'], ['hi-IN', 'Hindi / Hinglish']].map(([v, t]) => h('option', { value: v, selected: voiceLang() === v }, t))),
      !m.feedback && canListen() && h('button', { class: ui.listening ? 'mic on' : 'mic', 'aria-pressed': String(!!ui.listening), onclick: () => toggleListen(m, j) }, ui.listening ? '■ Stop' : '🎤 Speak my answer'),
      !m.feedback && ui.listening && h('button', { onclick: () => stopAndCheck(m, j) }, 'Stop and check'),
      canSpeak() && h('button', { class: 'ghost sm', onclick: () => speak(m.feedback ? feedbackSpeech(m.feedback) : x.q, { lang: voiceLang() }) }, m.feedback ? '🔊 Hear feedback' : '🔊 Hear question'),
      !canListen() && h('p', { class: 'small muted' }, 'Speaking your answer works in Chrome or Edge. In other browsers, use the microphone on your phone keyboard.'),
      ui.voiceError && h('p', { class: 'small why', role: 'alert' }, ui.voiceError),
      ui.listening && h('p', { class: 'small listening', role: 'status' }, 'Listening… speak your answer. Pauses are fine.'),
      h('p', { class: 'small muted' }, 'Your voice is turned into text by your browser (Chrome uses Google\'s speech service for this). Only the text of your answer is checked; the AI never gets your voice.'));
  }

  function record(m) {
    const x = m.list[m.i];
    if (!x || !m.feedback) return;
    m.results.push({ q: x.q, skill: x.skill, score: m.feedback.score, answer: m.answer.slice(0, 3000), strengths: m.feedback.strengths, improve: m.feedback.improve, expected: m.feedback.expected, ai: m.feedback.ai });
    if (L().practised) L().practised[qKey(x.skill, x.q)] = dayKey();
  }
  function finish(m) {
    m.i = m.list.length; m.answer = ''; m.feedback = null;
    const sum = sessionSummary(m.results);
    if (sum && !m.saved) { m.saved = true; P().history = [...(P().history || []), { at: new Date().toISOString(), target: m.target, avg: sum.avg, answered: sum.answered, weakest: sum.weakest }].slice(-50); }
  }
  function next(m) {
    record(m);
    m.i++; m.answer = ''; m.feedback = null; m.at = Date.now();
    if (m.i >= m.list.length) finish(m);
    save(); render();
  }
  function end(m) { record(m); finish(m); save(); render(); }

  function feedbackView(f) {
    return h('div', { class: 'feedback' },
      h('div', { class: 'bar' }, h('h3', {}, `Score: ${f.score}/10`), h('span', { class: 'chip' }, f.ai ? '✦ AI feedback' : 'Quick check')),
      f.verdict && h('p', {}, f.verdict),
      f.strengths?.length > 0 && h('div', { class: 'fb good' }, h('b', {}, '✓ What you did well'), h('ul', { class: 'list' }, f.strengths.map((s) => h('li', {}, s)))),
      f.improve?.length > 0 && h('div', { class: 'fb fix' }, h('b', {}, '! Where to improve, and how'),
        h('ul', { class: 'list' }, f.improve.map((s) => h('li', {}, h('span', {}, s.issue), s.fix && h('div', { class: 'small' }, `How: ${s.fix}`))))),
      f.expected && h('div', { class: 'fb exp' }, h('b', {}, f.ai ? '★ A strong answer would be' : '★ A strong answer covers'), h('p', { class: 'pre' }, f.expected)),
      f.followUp && h('p', { class: 'small' }, h('b', {}, 'Likely follow-up: '), f.followUp),
      !f.ai && h('p', { class: 'muted small' }, 'Quick check compares your answer with the key points. Add a free AI key in Settings for a full review and a model answer.'));
  }

  function mockCard(j) {
    const m = ui.mock;
    if (!m) return null;
    if (m.i >= m.list.length) {
      const sum = sessionSummary(m.results);
      return h('div', { class: 'card mock' }, h('h3', {}, 'Mock interview finished'),
        sum ? [
          h('div', { class: 'stats' }, stat('Average score', `${sum.avg}/10`), stat('Answered', sum.answered), stat('Result', sum.level)),
          sum.weakest.length > 0 && h('p', {}, h('b', {}, 'Practise next: '), sum.weakest.join(', ')),
          h('details', { class: 'card' }, h('summary', {}, 'Review every answer'),
            m.results.map((r, i) => h('div', { class: 'review' }, h('b', {}, `${i + 1}. ${r.q}`), h('div', { class: 'small' }, `Score ${r.score}/10 · ${r.skill}`),
              r.improve?.length > 0 && h('ul', { class: 'list small' }, r.improve.map((s) => h('li', {}, `${s.issue}${s.fix ? ` → ${s.fix}` : ''}`))),
              r.expected && h('details', {}, h('summary', { class: 'small' }, 'Expected answer'), h('p', { class: 'pre small' }, r.expected))))),
          h('button', { class: 'ghost sm', onclick: () => copyText(m.results.map((r, i) => `${i + 1}. ${r.q}\nScore: ${r.score}/10\nMy answer: ${r.answer}\nImprove: ${(r.improve || []).map((s) => `${s.issue}${s.fix ? ` (${s.fix})` : ''}`).join('; ')}\nExpected: ${r.expected}`).join('\n\n'), 'Report copied') }, 'Copy full report'),
        ] : h('p', {}, 'No answers were checked.'),
        h('div', { class: 'row' }, h('button', { onclick: () => startMock(j, m.list) }, 'Try again'), h('button', { class: 'ghost', onclick: () => { ui.mock = null; render(); } }, 'Close')));
    }
    const x = m.list[m.i];
    const ta = h('textarea', { id: 'mock-answer', rows: 7, maxlength: 6000, placeholder: 'Type your answer, or tap the microphone on your phone keyboard and speak it.', 'aria-label': 'Your answer', disabled: !!m.feedback, oninput: (e) => { m.answer = e.target.value; } });
    ta.value = m.answer;
    return h('div', { class: 'card mock' },
      h('div', { class: 'bar' }, h('div', { class: 'small muted' }, `Question ${m.i + 1} of ${m.list.length} · ${x.skill}`), h('div', { class: 'timer', id: 'mock-timer' }, '02:00')),
      h('p', { class: 'mock-q' }, x.q),
      x.why && h('p', { class: 'muted small' }, x.why),
      voiceBar(m, j),
      ta,
      m.feedback && feedbackView(m.feedback),
      h('div', { class: 'row wrap' },
        !m.feedback && h('button', { disabled: !!ui.busy, onclick: () => check(m, j) }, ui.busy === 'grade' ? 'Checking…' : 'Check my answer'),
        m.feedback && h('button', { onclick: () => { stopSpeaking(); next(m); } }, m.i + 1 < m.list.length ? 'Next question' : 'Finish'),
        m.feedback && h('button', { class: 'ghost', onclick: () => { m.feedback = null; render(); } }, 'Edit and re-check'),
        !m.feedback && h('button', { class: 'ghost sm', onclick: () => { m.feedback = { ...scoreAnswer('', x.cover), score: 0, expected: scoreAnswer('', x.cover).expected.join('\n'), strengths: [], improve: [], ai: false }; render(); } }, 'Show expected answer'),
        h('button', { class: 'ghost sm', onclick: () => { stopSpeaking(); if (stopListening) { stopListening(); stopListening = null; ui.listening = false; } end(m); } }, 'End')));
  }

  // ---------- Progress across sessions ----------
  function progressCard() {
    const t = prepTrend(P().history || []);
    if (!t.length) return null;
    const max = 10;
    return h('div', { class: 'card' }, h('h3', {}, 'Your mock interview progress'),
      h('div', { class: 'trend', role: 'img', 'aria-label': `Last scores: ${t.map((x) => x.avg).join(', ')} out of 10` },
        t.map((x) => h('div', { class: 'trend-row', title: x.target },
          h('span', { class: 'small muted' }, new Date(x.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })),
          h('div', { class: 'meter' }, h('div', { class: 'meter-fill', 'data-pct': Math.round((x.avg / max) * 100) }), h('span', {}, `${x.avg}/10 · ${x.target}`))))),
      h('p', { class: 'muted small' }, `Average of the last ${t.length} session${t.length > 1 ? 's' : ''}: ${Math.round((t.reduce((s, x) => s + x.avg, 0) / t.length) * 10) / 10}/10`));
  }

  // ---------- All companies in the tracker ----------
  function companiesCard(all) {
    let list = companyDirectory(all, { profileSkills: ctx.state.profile?.skills || [] });
    if (!list.length) return null;
    const q = ui.compQ.trim().toLowerCase();
    if (q) list = list.filter((c) => c.name.toLowerCase().includes(q));
    list = sortCompanies(list, ui.compSort);
    const search = h('input', { type: 'search', placeholder: 'Find a company', 'aria-label': 'Find a company', value: ui.compQ, oninput: (e) => { ui.compQ = e.target.value; render(); setTimeout(() => { const el = document.querySelector('.companies input[type=search]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); } });
    return h('details', { class: 'card companies', open: ui.showCompanies, ontoggle: (e) => { ui.showCompanies = e.target.open; } },
      h('summary', {}, h('b', {}, 'All companies in your list'), h('span', { class: 'muted small' }, ` · ${list.length}`)),
      h('div', { class: 'grid2' }, search, h('select', { 'aria-label': 'Sort companies', onchange: (e) => { ui.compSort = e.target.value; render(); } }, Object.entries(COMPANY_SORTS).map(([v, t]) => h('option', { value: v, selected: ui.compSort === v }, t)))),
      h('ul', { class: 'list' }, list.slice(0, 80).map((c) => h('li', { class: 'comp-row' }, companyLogo(c.name, 'sm'),
        h('a', { href: `#prep/${encodeURIComponent(c.bestId)}` }, c.name),
        h('span', { class: 'muted small' }, [`${c.open} open`, `best ${c.bestScore}%`, c.pay && fmtPay(c.pay), c.type, c.recent ? `${c.recent} new this month` : '', c.reply ? `replied ${c.reply.replied}/${c.reply.applied}` : ''].filter(Boolean).join(' · ')),
        c.danger && h('span', { class: 'chip warn' }, 'Scam signs')))));
  }

  return function viewPrep(arg) {
    const all = jobs();
    if (arg !== undefined && arg !== ui.target) { if (ui.mock && ui.mock.jobId !== (arg || '')) ui.mock = null; ui.target = arg || ''; }
    const j = ui.target ? ctx.state.jobs[ui.target] : null;
    if (ui.target && !j) ui.target = '';
    return [
      h('div', { class: 'card' }, h('h2', {}, 'Interview prep'),
        h('p', { class: 'muted small' }, 'Company details, questions from your CV and a mock interview with feedback on every answer: what went well, what to fix and how, and what a strong answer sounds like.'),
        targetPicker(all)),
      !ui.mock && aiPrepCard(j),
      ui.mock ? mockCard(j) : null,
      j && companyCard(j, all),
      !ui.mock && questionsCard(j),
      progressCard(),
      h('details', { class: 'card' }, h('summary', {}, 'Questions to ask the interviewer'), h('ul', { class: 'list' }, ASK_THEM.map((q) => h('li', {}, q)))),
      companiesCard(all),
    ];
  };
}

// Compact company card for the job page, with a link to the full Interview page
export function companyMini(ctx, j) {
  const { h, jobs } = ctx;
  const state = ctx.state;
  const c = companySnapshot(j, jobs(), { profileSkills: state.profile?.skills || [] });
  if (!c) return null;
  const danger = c.flags.some((f) => f.level === 'danger');
  return h('div', { class: 'card' },
    h('div', { class: 'bar' }, h('h3', {}, `About ${c.name}`), h('a', { class: 'btn sm', href: `#prep/${encodeURIComponent(j.id)}` }, 'Prepare and mock interview →')),
    c.flags.length > 0 && h('div', { class: `banner ${danger ? 'bad' : 'warn'}`, role: 'alert' }, h('b', {}, danger ? 'Careful: possible scam signs. ' : 'Worth checking: '), c.flags.map((f) => f.text).join(' ')),
    c.agency && h('p', { class: 'small why' }, c.agency.why),
    h('div', { class: 'chips' },
      c.type && h('span', { class: 'chip' }, c.type),
      c.hiring && h('span', { class: 'chip' }, c.hiring),
      c.openings > 1 && h('span', { class: 'chip' }, `${c.openings} jobs in your list`),
      c.payVerdict && h('span', { class: `chip ${c.payVerdict === 'above' ? 'ok' : c.payVerdict === 'below' ? 'warn' : ''}` }, { above: 'Pays above market', below: 'Pays below market', similar: 'Market-rate pay' }[c.payVerdict]),
      c.reply && h('span', { class: 'chip' }, `Replied to you ${c.reply.replied}/${c.reply.applied}${c.reply.avgDays !== null ? ` in ~${c.reply.avgDays}d` : ''}`)));
}

// Start time of the question on screen, for the live answer timer (null when no question is open)
export const prepTimerStart = () => (ui.mock && ui.mock.i < ui.mock.list.length && !ui.mock.feedback ? ui.mock.at : null);
