// Optional password lock. AES-256-GCM with a key derived by PBKDF2-SHA-256 (600k iterations).
// Uses the standard Web Crypto API (browser and Node 20+). The password is never stored.
const ITERATIONS = 600000;
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const b64 = {
  to: (buf) => {
    const u = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  },
  from: (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
};

export function randomBytes(n) { return globalThis.crypto.getRandomValues(new Uint8Array(n)); }

export async function deriveKey(password, salt, iterations = ITERATIONS) {
  const base = await subtle().importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptBytes(key, bytes) {
  const iv = randomBytes(12);
  const data = await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes);
  return { iv: b64.to(iv), data: b64.to(data) };
}

export async function decryptBytes(key, box) {
  const plain = await subtle().decrypt({ name: 'AES-GCM', iv: b64.from(box.iv) }, key, b64.from(box.data));
  return new Uint8Array(plain);
}

export const encryptJSON = (key, obj) => encryptBytes(key, enc.encode(JSON.stringify(obj)));
export const decryptJSON = async (key, box) => JSON.parse(dec.decode(await decryptBytes(key, box)));

export { ITERATIONS };
