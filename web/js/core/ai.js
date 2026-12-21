// Optional AI help using the user's own free API key (Google Gemini or Groq).
// The key stays on the device; requests go straight from the browser to the provider.
// No AI key = the app still works with its built-in questions and offline answer check.
import { redact } from './prep.js';

export const AI_PROVIDERS = {
  gemini: {
    label: 'Google Gemini (free tier)',
    keyUrl: 'https://aistudio.google.com/apikey',
    models: ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'],
    host: 'https://generativelanguage.googleapis.com',
  },
  groq: {
    label: 'Groq (free tier, very fast)',
    keyUrl: 'https://console.groq.com/keys',
    models: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'llama-3.1-8b-instant'],
    host: 'https://api.groq.com',
  },
};

// Any printable key is tried; the AI service itself says whether it is valid (key formats change)
export const aiReady = (ai) => !!(ai && AI_PROVIDERS[ai.provider] && /^[\x21-\x7e]{10,300}$/.test(ai.key || ''));
const modelOf = (ai) => (/^[\w./:-]{3,80}$/.test(ai.model || '') ? ai.model : AI_PROVIDERS[ai.provider].models[0]);

// Models sometimes wrap JSON in ``` fences or add a sentence around it
export function parseJson(text) {
  const t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* fall through */ }
  const s = t.indexOf('{'); const e = t.lastIndexOf('}');
  if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch { /* fall through */ } }
  throw new Error('The AI reply was not in the expected format. Try again.');
}

export function buildRequest(ai, system, user) {
  const model = modelOf(ai);
  if (ai.provider === 'gemini') {
    return {
      url: `${AI_PROVIDERS.gemini.host}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      init: { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': ai.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.4, responseMimeType: 'application/json', maxOutputTokens: 4096 } }) },
      read: (j) => j?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '',
    };
  }
  return {
    url: `${AI_PROVIDERS.groq.host}/openai/v1/chat/completions`,
    init: { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ai.key}` },
      body: JSON.stringify({ model, temperature: 0.4, max_tokens: 4096, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) },
    read: (j) => j?.choices?.[0]?.message?.content || '',
  };
}

const ERRORS = { 400: 'The AI service rejected the request. Check the model name in Settings.', 401: 'The AI key is not valid. Check it in Settings.', 403: 'The AI key is not allowed to use this model.', 404: 'Model not found. Pick another model in Settings.', 429: 'Free AI limit reached for now. Wait a minute and try again.', 503: 'The AI service is busy right now. Try again in a minute.' };
// Busy or temporary errors: worth waiting and retrying (and then trying another free model)
const RETRY = new Set([500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function once(ai, system, user, fetchImpl, timeoutMs) {
  const { url, init, read } = buildRequest(ai, system, user);
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl && setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try { res = await fetchImpl(url, { ...init, signal: ctrl?.signal, referrerPolicy: 'no-referrer', credentials: 'omit' }); } catch (e) {
    const err = new Error(e?.name === 'AbortError' ? 'The AI took too long to answer. Try again.' : 'Could not reach the AI service. Check your internet.');
    err.retry = e?.name === 'AbortError';
    throw err;
  } finally { if (timer) clearTimeout(timer); }
  if (!res.ok) {
    const err = new Error(ERRORS[res.status] || `AI service error (${res.status}).`);
    err.status = res.status;
    err.retry = RETRY.has(res.status);
    throw err;
  }
  return parseJson(read(await res.json()));
}

// Asks the AI. When the service is busy (500/502/503/504 or a timeout) it waits and tries again
// (1 s, then 3 s), then tries the provider's other free models, before giving up.
export async function askAI(ai, system, user, { fetchImpl = globalThis.fetch, timeoutMs = 45000, waits = [1000, 3000] } = {}) {
  if (!aiReady(ai)) throw new Error('Add a free AI key under Settings → AI help first.');
  const first = modelOf(ai);
  const models = [first, ...AI_PROVIDERS[ai.provider].models.filter((m) => m !== first)];
  let last;
  for (const model of models) {
    for (let attempt = 0; attempt <= waits.length; attempt++) {
      try { return await once({ ...ai, model }, system, user, fetchImpl, timeoutMs); } catch (e) {
        last = e;
        if (!e.retry) {
          // A model this key cannot use: try the next model; anything else (bad key, limit): stop
          if ((e.status === 404 || e.status === 403) && model !== models.at(-1)) break;
          throw e;
        }
        if (attempt < waits.length) await sleep(waits[attempt]);
      }
    }
  }
  throw last;
}

// ---------- Prompts ----------
const clip = (s, n) => String(s || '').slice(0, n);
const SYS = 'You are a senior technical interviewer and career coach for the Indian job market. Be specific, honest and practical. Reply ONLY with JSON matching the schema given. Never invent facts about the candidate.';

export function questionsPrompt({ profile = {}, job = null, round = 'mixed', level = 'medium', n = 8 }) {
  return [SYS, [
    `Create ${n} interview questions for this candidate${job ? ' and this job' : ''}.`,
    `Round: ${round} (technical = skills and CV projects, hr = behavioural and HR, mixed = both). Difficulty: ${level}.`,
    'Base the questions on the candidate\'s tech stack and experience level. If a job is given, focus on skills that are in both the stack and the job, and include one question on a skill the job needs that the stack lacks.',
    'Schema: {"questions":[{"q":"question","skill":"skill or HR","why":"why an interviewer asks this, one line","cover":"comma-separated points a strong answer covers"}]}',
    // Privacy: only the tech stack and years of experience are sent. Never the CV text, name, contact
    // details, education, employers or projects.
    `Candidate: ${profile.totalYears ?? '?'} years of experience; tech stack: ${(profile.skills || []).slice(0, 40).join(', ') || 'not given'}.`,
    job ? `Job: ${job.title} at ${job.company}\n${clip(job.description, 5000)}` : '',
  ].filter(Boolean).join('\n\n')];
}

export function gradePrompt({ question, cover, answer, job = null, profile = {} }) {
  return [SYS, [
    'Evaluate the candidate answer to this interview question like a real interviewer would.',
    'Schema: {"score":0-10,"verdict":"one line","strengths":["what was good, specific"],"improve":[{"issue":"what is wrong or missing","fix":"exactly how to fix it"}],"expected":"a model answer the candidate could say, 120-220 words, first person, using their background where possible","followUp":"one follow-up question the interviewer would likely ask next"}',
    `Question: ${clip(question, 600)}`,
    cover ? `Points a strong answer covers: ${clip(cover, 600)}` : '',
    job ? `Role: ${job.title} at ${job.company}` : '',
    `Candidate background: ${profile.totalYears ?? '?'} years; skills: ${(profile.skills || []).slice(0, 25).join(', ')}.`,
    `Answer:\n${clip(redact(answer, [profile.name]), 4000) || '(no answer given)'}`,
  ].filter(Boolean).join('\n\n')];
}

export function companyPrompt({ company, job = null }) {
  return [SYS, [
    `Give a short briefing on the employer "${clip(company, 100)}" to help a candidate prepare for an interview in India.`,
    'Use only well-known public knowledge. If you do not know this company, set "known" to false and keep the other fields general advice for this kind of role. Never make up numbers or reviews.',
    'Schema: {"known":true,"about":"2-3 lines: what the company does","type":"IT services | product | startup | consulting | other","culture":["2-4 points employees commonly mention"],"process":["typical interview rounds in order"],"focus":["topics they are known to ask about"],"tips":["3-5 practical preparation tips"],"askThem":["2-3 smart questions to ask the interviewer"]}',
    job ? `Role applied for: ${job.title}\n${clip(job.description, 3000)}` : '',
  ].filter(Boolean).join('\n\n')];
}

// Clean up and limit whatever the model returns before it is shown or stored
const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const arr = (v, n, m) => (Array.isArray(v) ? v : []).map((x) => str(x, m)).filter(Boolean).slice(0, n);

export function cleanQuestions(j, n = 10) {
  return (Array.isArray(j?.questions) ? j.questions : []).map((x) => ({ q: str(x?.q, 400), skill: str(x?.skill, 40) || 'General', why: str(x?.why, 200), cover: str(x?.cover, 400), kind: 'ai' }))
    .filter((x) => x.q.length > 8).slice(0, n).map((x) => ({ ...x, id: `ai:${x.skill}:${x.q}`.slice(0, 200) }));
}
export function cleanGrade(j) {
  const score = Math.max(0, Math.min(10, Math.round(Number(j?.score) || 0)));
  return {
    score, verdict: str(j?.verdict, 200),
    strengths: arr(j?.strengths, 6, 300),
    improve: (Array.isArray(j?.improve) ? j.improve : []).map((x) => (typeof x === 'string' ? { issue: str(x, 300), fix: '' } : { issue: str(x?.issue, 300), fix: str(x?.fix, 400) })).filter((x) => x.issue).slice(0, 6),
    expected: str(j?.expected, 2000),
    followUp: str(j?.followUp, 300),
    ai: true,
  };
}
export function cleanCompany(j) {
  return {
    known: j?.known !== false, about: str(j?.about, 500), type: str(j?.type, 40),
    culture: arr(j?.culture, 4, 200), process: arr(j?.process, 6, 160), focus: arr(j?.focus, 8, 120), tips: arr(j?.tips, 5, 240), askThem: arr(j?.askThem, 3, 200),
  };
}

// Cover letter: only the public job listing, the tech stack and years of experience are sent.
// The AI writes [Your name] and the app fills in the real name and contacts on the device.
export function coverPrompt({ job, profile = {}, tone = 'formal' }) {
  return ['You write short, honest cover letters for job applications in India. Reply only with JSON.', [
    `Write a ${tone === 'short' ? '90-120 word' : '160-220 word'} cover letter for this job.`,
    'Use only the skills and experience given. Do not invent employers, projects, numbers or degrees. Sign off with "[Your name]". Do not write any address, phone number or email.',
    'Schema: {"letter":"the full letter text"}',
    `Candidate: ${profile.totalYears ?? '?'} years of experience; tech stack: ${(profile.skills || []).slice(0, 40).join(', ') || 'not given'}.`,
    `Job: ${clip(job.title, 200)} at ${clip(job.company || 'the company', 120)}\n${clip(job.description, 5000)}`,
  ].join('\n\n')];
}
export function cleanCover(r, profile = {}, answers = {}) {
  let t = String(r?.letter || (typeof r === 'string' ? r : '')).trim().slice(0, 4000);
  if (!t) return '';
  const name = profile.name || '';
  const contact = [profile.email, profile.phone || answers.phone].filter(Boolean).join(' | ');
  t = t.replace(/\[your name\]/gi, name || '[Your name]');
  return contact && name ? `${t}\n${contact}` : t;
}
