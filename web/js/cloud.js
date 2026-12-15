// Online mode over REST (no SDK): Google sign-in through Firebase Authentication, then one Firestore
// document per user at users/{uid} holding only the primary summary from core/cloud.js.
// Firestore rules let each signed-in user read and write only their own document.
import { CONFIG } from './config.js';
import { tokenClaims } from './core/admin.js';
import { toCloudFields, fromCloudDoc, googleAuthUrl, randomToken } from './core/cloud.js';

const AUTH = 'https://identitytoolkit.googleapis.com/v1';
const TOKEN = 'https://securetoken.googleapis.com/v1/token';
const enc = encodeURIComponent;
const doc = (uid) => `https://firestore.googleapis.com/v1/projects/${CONFIG.firebaseProjectId}/databases/(default)/documents/users/${enc(uid)}`;
const KEY = 'ja-google-signin';

export const googleReady = () => !!(CONFIG.googleClientId && CONFIG.firebaseApiKey && CONFIG.firebaseProjectId);
// Always the site root, so the address registered in Google Cloud ("https://<site>/") matches every page.
const redirectUri = () => `${location.origin}/`;

async function call(url, { method = 'POST', body, form, idToken } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      headers: { ...(body ? { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' } : {}), ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
      body: body ? (form ? new URLSearchParams(body) : JSON.stringify(body)) : undefined,
    });
  } catch { throw new Error('Could not reach the server. Check your internet connection.'); }
  if (res.status === 404 && method === 'GET') return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(res.status === 403 ? 'Access denied by the server.' : `Request failed (${res.status}${data?.error?.message ? `: ${String(data.error.message).split(' ')[0]}` : ''})`);
  return data;
}

// Step 1: leave for Google's account picker
export function startGoogleSignIn() {
  if (!googleReady()) throw new Error('Google sign-in is not set up yet.');
  const nonce = randomToken(); const state = randomToken();
  try { sessionStorage.setItem(KEY, JSON.stringify({ nonce, state })); } catch { /* private mode: checked on return */ }
  location.assign(googleAuthUrl({ clientId: CONFIG.googleClientId, redirectUri: redirectUri(), nonce, state }));
}

// Step 2: back from Google with an ID token in the fragment. Returns the session to keep on this device.
export async function finishGoogleSignIn({ idToken, state }) {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  if (!saved || saved.state !== state) throw new Error('Sign-in was not started from this page. Please try again.');
  const claims = tokenClaims(idToken);
  if (claims.nonce !== saved.nonce || claims.aud !== CONFIG.googleClientId) throw new Error('Sign-in check failed. Please try again.');
  const d = await call(`${AUTH}/accounts:signInWithIdp?key=${enc(CONFIG.firebaseApiKey)}`, {
    body: { postBody: `id_token=${enc(idToken)}&providerId=google.com`, requestUri: redirectUri(), returnSecureToken: true, returnIdpCredential: false },
  });
  return { uid: d.localId, email: d.email || claims.email || '', name: d.displayName || claims.name || '', refreshToken: d.refreshToken, idToken: d.idToken, expiresAt: Date.now() + (Number(d.expiresIn) || 3600) * 1000 - 60000 };
}

async function idTokenFor(session) {
  if (session.idToken && Date.now() < session.expiresAt) return session.idToken;
  const d = await call(`${TOKEN}?key=${enc(CONFIG.firebaseApiKey)}`, { body: { grant_type: 'refresh_token', refresh_token: session.refreshToken }, form: true });
  session.idToken = d.id_token; session.refreshToken = d.refresh_token; session.expiresAt = Date.now() + (Number(d.expires_in) || 3600) * 1000 - 60000;
  return session.idToken;
}

export async function saveSummary(session, summary) {
  const root = `projects/${CONFIG.firebaseProjectId}/databases/(default)/documents`;
  const fields = toCloudFields(summary);
  // One write: replace the whole summary and let Firestore stamp the server time
  await call(`https://firestore.googleapis.com/v1/${root}:commit`, {
    body: { writes: [{ update: { name: `${root}/users/${session.uid}`, fields }, updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] }] },
    idToken: await idTokenFor(session),
  });
}

export async function loadSummary(session) {
  const d = await call(doc(session.uid), { method: 'GET', idToken: await idTokenFor(session) });
  return d ? fromCloudDoc(d) : null;
}

export async function deleteSummary(session) {
  await call(doc(session.uid), { method: 'DELETE', idToken: await idTokenFor(session) });
}
