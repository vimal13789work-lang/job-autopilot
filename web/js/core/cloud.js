// Online mode: pure helpers (no network). Only a small "primary" summary ever leaves the device:
// skills, job titles, cities, search keywords and years of experience. Never the CV file or its text,
// never contact details, jobs, notes or API keys.

export const LIMITS = { list: 60, item: 80 };

const cleanList = (v) => [...new Set((Array.isArray(v) ? v : []).filter((s) => typeof s === 'string').map((s) => s.trim().slice(0, LIMITS.item)).filter(Boolean))].slice(0, LIMITS.list);

export function primaryData(state) {
  const years = Number(state?.profile?.totalYears ?? state?.answers?.totalYears);
  return {
    skills: cleanList(state?.profile?.skills),
    titles: cleanList(state?.profile?.titles),
    locations: cleanList(state?.settings?.locations),
    keywords: cleanList(state?.settings?.keywords),
    totalYears: Number.isInteger(years) && years >= 0 && years <= 60 ? years : null,
  };
}

// Firestore REST encoding of the summary (arrays of strings, one integer, a server timestamp is set by the caller)
export function toCloudFields(p) {
  const arr = (list) => ({ arrayValue: { values: list.map((s) => ({ stringValue: s })) } });
  const f = { skills: arr(p.skills), titles: arr(p.titles), locations: arr(p.locations), keywords: arr(p.keywords) };
  if (p.totalYears !== null) f.totalYears = { integerValue: String(p.totalYears) };
  return f;
}

export function fromCloudDoc(doc) {
  const f = doc?.fields || {};
  const list = (k) => cleanList((f[k]?.arrayValue?.values || []).map((v) => v.stringValue));
  const y = Number(f.totalYears?.integerValue);
  return { skills: list('skills'), titles: list('titles'), locations: list('locations'), keywords: list('keywords'), totalYears: Number.isInteger(y) ? y : null, updatedAt: f.updatedAt?.timestampValue || null };
}

// Google sign-in by redirect (no Google script is loaded into the app). Google sends an ID token back
// in the address fragment, which Firebase Authentication then exchanges for a Firebase session.
export function googleAuthUrl({ clientId, redirectUri, nonce, state }) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'id_token', scope: 'openid email profile', nonce, state, prompt: 'select_account' });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export function parseAuthFragment(hash) {
  const s = String(hash || '').replace(/^#/, '');
  if (!/(^|&)(id_token|error)=/.test(s)) return null;
  const p = new URLSearchParams(s);
  return { idToken: p.get('id_token') || '', state: p.get('state') || '', error: p.get('error') || '' };
}

export const randomToken = (bytes = 16) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
