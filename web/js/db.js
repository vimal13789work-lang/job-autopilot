// On-device storage. Everything lives in this browser's IndexedDB; nothing is sent to a server.
// Records: "meta" (never secret: lock flag + salt + verifier), "state" (app data), "cv" (original CV file).
// When a password is set, "state" and "cv" are encrypted with AES-256-GCM.
import { deriveKey, encryptJSON, decryptJSON, encryptBytes, decryptBytes, randomBytes, b64 } from './core/crypto.js';

const DB_NAME = 'job-autopilot';
const STORE = 'kv';
const VERIFIER = 'job-autopilot-ok';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const out = fn(store);
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage transaction aborted'));
  });
}

export class LocalDB {
  constructor() { this.db = null; this.key = null; this.meta = null; }

  async open() {
    this.db = await openDb();
    this.meta = (await tx(this.db, 'readonly', (s) => s.get('meta'))) || { locked: false, version: 1 };
    // Ask the browser not to evict our data under storage pressure
    try { await navigator.storage?.persist?.(); } catch { /* optional */ }
    return this.meta;
  }

  get locked() { return !!this.meta?.locked; }

  async unlock(password) {
    const key = await deriveKey(password, b64.from(this.meta.salt), this.meta.iterations);
    try {
      if ((await decryptJSON(key, this.meta.verifier)) !== VERIFIER) throw new Error();
    } catch { throw new Error('Wrong password'); }
    this.key = key;
  }

  async loadState() {
    const raw = await tx(this.db, 'readonly', (s) => s.get('state'));
    if (!raw) return null;
    return this.locked ? decryptJSON(this.key, raw) : raw;
  }

  async saveState(state) {
    const value = this.locked ? await encryptJSON(this.key, state) : state;
    await tx(this.db, 'readwrite', (s) => s.put(value, 'state'));
  }

  async loadCv() {
    const raw = await tx(this.db, 'readonly', (s) => s.get('cv'));
    if (!raw) return null;
    if (!this.locked) return raw;
    return { name: raw.name, type: raw.type, bytes: await decryptBytes(this.key, raw.box) };
  }

  async saveCv(cv) {
    const value = this.locked ? { name: cv.name, type: cv.type, box: await encryptBytes(this.key, cv.bytes) } : cv;
    await tx(this.db, 'readwrite', (s) => s.put(value, 'cv'));
  }

  // Set, change or remove (password = null) the lock, re-encrypting existing data
  async setPassword(password, state, cv) {
    if (password) {
      const salt = randomBytes(16);
      const { ITERATIONS } = await import('./core/crypto.js');
      this.key = await deriveKey(password, salt, ITERATIONS);
      this.meta = { ...this.meta, locked: true, salt: b64.to(salt), iterations: ITERATIONS, verifier: await encryptJSON(this.key, VERIFIER) };
    } else {
      this.key = null;
      this.meta = { version: 1, locked: false };
    }
    await tx(this.db, 'readwrite', (s) => s.put(this.meta, 'meta'));
    await this.saveState(state);
    if (cv) await this.saveCv(cv);
  }

  lock() { this.key = null; }

  async wipe() {
    await tx(this.db, 'readwrite', (s) => s.clear());
    this.meta = { locked: false, version: 1 };
    this.key = null;
  }
}

// ---------- Backup files ----------
// Plain backups are JSON; with a password the whole payload is encrypted.
export async function makeBackup(state, cv, password) {
  const payload = { app: 'job-autopilot', version: 1, createdAt: new Date().toISOString(), state, cv: cv ? { name: cv.name, type: cv.type, data: b64.to(cv.bytes) } : null };
  if (!password) return JSON.stringify(payload);
  const salt = randomBytes(16);
  const { ITERATIONS } = await import('./core/crypto.js');
  const key = await deriveKey(password, salt, ITERATIONS);
  return JSON.stringify({ app: 'job-autopilot', version: 1, encrypted: true, salt: b64.to(salt), iterations: ITERATIONS, box: await encryptJSON(key, payload) });
}

export async function readBackup(text, password) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('This is not a Job Autopilot backup file'); }
  if (obj?.app !== 'job-autopilot') throw new Error('This is not a Job Autopilot backup file');
  if (obj.encrypted) {
    if (!password) throw new Error('This backup is password-protected');
    const key = await deriveKey(password, b64.from(obj.salt), obj.iterations);
    try { obj = await decryptJSON(key, obj.box); } catch { throw new Error('Wrong backup password'); }
  }
  return { state: obj.state, cv: obj.cv ? { name: obj.cv.name, type: obj.cv.type, bytes: b64.from(obj.cv.data) } : null };
}
