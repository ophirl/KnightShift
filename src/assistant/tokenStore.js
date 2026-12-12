// Optional "remember on this phone" for the NOTES token only (never the Anthropic key).
// Off by default. The token is meant to be limited to the private notes repository, and the
// Coach refuses to store one that could also change the app's code.

const KEY = 'centichess.notesToken';

export const tokenStore = {
    get() { try { return localStorage.getItem(KEY) || null; } catch { return null; } },
    set(t) { try { localStorage.setItem(KEY, String(t)); return true; } catch { return false; } },
    clear() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } },
};
