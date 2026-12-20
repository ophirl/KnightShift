// Keeps the owner's Claude key on this phone, locked with a PIN he chooses (his phone has no screen lock,
// so the phone's fingerprint and passkeys are not available). The key is stored only encrypted:
// AES-GCM with a key derived from the PIN by PBKDF2 (SHA-256, many rounds), so neither other pages on the
// same site nor anyone reading the phone's storage can use it without the PIN. The PIN itself is never stored.

export const LOCK_ITEM = 'centichess.coachKeyLocked';
const TRIES_ITEM = 'centichess.coachKeyTries';
export const ROUNDS = 400000;
export const PIN_RE = /^\d{4,8}$/;

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const subtle = () => globalThis.crypto?.subtle;

async function derive(pin, salt, rounds) {
    const base = await subtle().importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** True when this browser can lock a key (Web Crypto needs a secure page, which GitHub Pages is). */
export const canLock = () => !!subtle();

/** Encrypts the key with the PIN; returns the stored form (no plain key, no PIN). */
export async function lockKey(key, pin, rounds = ROUNDS) {
    if (!PIN_RE.test(pin)) throw new Error('PIN must be 4 to 8 digits');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, await derive(pin, salt, rounds), enc.encode(key));
    return { v: 1, rounds, len: pin.length, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

/** The key for this PIN, or null when the PIN is wrong. */
export async function unlockKey(blob, pin) {
    try {
        const plain = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) },
            await derive(pin, unb64(blob.salt), blob.rounds), unb64(blob.ct));
        return dec.decode(plain);
    } catch { return null; }
}

export function loadLocked(store = globalThis.localStorage) {
    try {
        const b = JSON.parse(store.getItem(LOCK_ITEM) || 'null');
        return b && b.v === 1 && b.ct && b.iv && b.salt && b.rounds ? b : null;
    } catch { return null; }
}
export function saveLocked(blob, store = globalThis.localStorage) {
    store.setItem(LOCK_ITEM, JSON.stringify(blob));
    store.removeItem(TRIES_ITEM);
}
export function forgetLocked(store = globalThis.localStorage) {
    try { store.removeItem(LOCK_ITEM); store.removeItem(TRIES_ITEM); } catch { /* private mode */ }
}

/**
 * Wrong PINs: after 5 in a row, each further try waits 30 s, doubling (kept across reloads).
 * Returns the seconds still to wait (0 = may try now).
 */
export function waitSeconds(now = Date.now(), store = globalThis.localStorage) {
    try {
        const t = JSON.parse(store.getItem(TRIES_ITEM) || 'null');
        return t && t.until > now ? Math.ceil((t.until - now) / 1000) : 0;
    } catch { return 0; }
}
export function noteWrong(now = Date.now(), store = globalThis.localStorage) {
    let t = { n: 0, until: 0 };
    try { t = JSON.parse(store.getItem(TRIES_ITEM) || 'null') || t; } catch { /* reset */ }
    t.n += 1;
    t.until = t.n >= 5 ? now + 30000 * 2 ** (t.n - 5) : 0;
    try { store.setItem(TRIES_ITEM, JSON.stringify(t)); } catch { /* private mode */ }
    return t;
}
export function noteRight(store = globalThis.localStorage) {
    try { store.removeItem(TRIES_ITEM); } catch { /* ignore */ }
}
