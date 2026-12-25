// The coach's notebook: one Markdown file (notes.md) in a PRIVATE GitHub repo (centichess-notes).
// With a token the notes are read and written there. Without a token the coach falls back to the
// old public file served with the site (read only). The token lives in this object's private field;
// the Coach may keep a copy on the device only if the person opts in (see tokenStore.js).

export const NOTES_PATH = 'coach-memory/notes.md';   // legacy public notebook (read only fallback)
export const NOTES_REPO_NAME = 'centichess-notes';
export const NOTES_FILE = 'notes.md';
export const MAX_NOTE_CHARS = 300;
export const MAX_FILE_CHARS = 20000;
const API = 'https://api.github.com';

/** { owner, repo } from the page address (user.github.io/repo/), with a fallback. */
export function repoFromLocation(loc = globalThis.location) {
    try {
        const m = /^([a-z0-9-]+)\.github\.io$/i.exec(loc.hostname);
        const repo = loc.pathname.split('/').filter(Boolean)[0];
        if (m && repo && !repo.includes('.')) return { owner: m[1], repo };
    } catch { /* fall through */ }
    return { owner: 'ophirl', repo: 'KnightShift' };
}

export function validateNote(note) {
    const t = String(note || '').replace(/\s+/g, ' ').trim();
    if (!t) return { error: 'The note is empty.' };
    if (t.length > MAX_NOTE_CHARS) return { error: `Note too long (max ${MAX_NOTE_CHARS} characters). Make it shorter.` };
    if (/sk-ant-|ghp_|gho_|ghs_|github_pat_/i.test(t)) return { error: 'Notes must never contain keys or tokens.' };
    return { note: t };
}

export function appendToText(text, note, date = new Date().toISOString().slice(0, 10)) {
    const base = text && text.trim() ? text.replace(/\s+$/, '') + '\n' : '# Coach notes\n\nNotes the coach saved for itself. Edit or delete lines freely.\n\n';
    const out = `${base}- ${date}: ${note}\n`;
    if (out.length > MAX_FILE_CHARS) return { error: 'The notebook is full. Ask the person to tidy notes.md in the notes repository on GitHub.' };
    return { text: out };
}

const b64 = s => { const bytes = new TextEncoder().encode(s); let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin); };
const unb64 = s => { const bin = atob(s.replace(/\s/g, '')); return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))); };

export class Memory {
    #token = null;
    #fetch;
    #repo;
    text = '';
    sha = null;

    #appRepo;
    constructor({ fetchImpl, repo, notesRepo } = {}) {
        this.#fetch = fetchImpl || ((...a) => fetch(...a));
        this.#appRepo = repo || repoFromLocation();
        this.#repo = notesRepo || { owner: this.#appRepo.owner, repo: NOTES_REPO_NAME };
    }

    get notesRepoName() { return `${this.#repo.owner}/${this.#repo.repo}`; }

    /** True when the current token could also change the app's own repository (too powerful to keep on a device). */
    async tokenCanWriteApp() {
        if (!this.#token) return false;
        try {
            const r = await this.#fetch(`${API}/repos/${this.#appRepo.owner}/${this.#appRepo.repo}`, { headers: this.#headers() });
            if (!r.ok) return false;
            const j = await r.json();
            return !!(j.permissions && (j.permissions.push || j.permissions.admin));
        } catch { return false; }
    }

    get connected() { return !!this.#token; }
    setToken(t) { this.#token = String(t || '').trim() || null; }
    forgetToken() { this.#token = null; }

    #url() { return `${API}/repos/${this.#repo.owner}/${this.#repo.repo}/contents/${NOTES_FILE}`; }
    #headers() {
        return { Authorization: `Bearer ${this.#token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    }

    /** Loads the notes. Uses the API (fresh) when a token is set, otherwise the file served with the site. */
    async load() {
        try {
            if (this.#token) {
                const r = await this.#fetch(this.#url(), { headers: this.#headers() });
                if (r.status === 404) {
                    // the file may just not exist yet, or the whole repository may be missing
                    const repoR = await this.#fetch(`${API}/repos/${this.#repo.owner}/${this.#repo.repo}`, { headers: this.#headers() });
                    if (repoR.status === 404) return { ok: false, fatal: true, error: `The private repository ${this.notesRepoName} was not found (or the token cannot see it). Create it on GitHub and give the token access to it.` };
                    this.text = ''; this.sha = null; return { ok: true };
                }
                if (r.status === 401 || r.status === 403) return { ok: false, fatal: true, error: 'GitHub rejected the token (needs Contents: read and write for this repository).' };
                if (!r.ok) return { ok: false, error: `GitHub answered ${r.status}.` };
                const j = await r.json();
                this.text = unb64(j.content || ''); this.sha = j.sha || null;
                return { ok: true };
            }
            const r = await this.#fetch(`./${NOTES_PATH}`, { cache: 'no-cache' });
            this.text = r.ok ? await r.text() : '';
            this.sha = null;
            return { ok: true };
        } catch { return { ok: false, error: 'Could not reach GitHub.' }; }
    }

    /** Creates a new file under reports/ in the notes repository. Returns { ok, path } or { ok:false, error }. */
    async saveReport(path, markdown) {
        if (!this.#token) return { ok: false, error: 'Connect the notebook first (a GitHub token for the private notes repository).' };
        if (!/^reports\/[0-9TZ:-]+\.md$/.test(path)) return { ok: false, error: 'Bad report name.' };
        if (markdown.length > 100000) return { ok: false, error: 'The report is too large.' };
        const url = `${API}/repos/${this.#repo.owner}/${this.#repo.repo}/contents/${path}`;
        let r;
        try {
            r = await this.#fetch(url, { method: 'PUT', headers: { ...this.#headers(), 'content-type': 'application/json' }, body: JSON.stringify({ message: 'Coach report', content: b64(markdown) }) });
        } catch { return { ok: false, error: 'Could not reach GitHub.' }; }
        if (r.status === 401 || r.status === 403) return { ok: false, error: 'GitHub rejected the token (needs Contents: read and write for the notes repository).' };
        if (r.status === 404) return { ok: false, error: `The private repository ${this.notesRepoName} was not found.` };
        if (r.status === 422) return { ok: false, error: 'A report with that name already exists. Wait a minute and try again.' };
        if (!r.ok) return { ok: false, error: `GitHub answered ${r.status}.` };
        return { ok: true, path };
    }

    /** Appends one note and commits it. Returns { ok } or { ok:false, error }. */
    async save(rawNote) {
        if (!this.#token) return { ok: false, error: 'Memory is not connected. The person must add a GitHub token in the Coach tab.' };
        const v = validateNote(rawNote);
        if (v.error) return { ok: false, error: v.error };
        for (let attempt = 0; attempt < 2; attempt++) {
            const loaded = await this.load();           // fresh text + sha, so we never overwrite newer notes
            if (!loaded.ok) return loaded;
            const next = appendToText(this.text, v.note);
            if (next.error) return { ok: false, error: next.error };
            let r;
            try {
                r = await this.#fetch(this.#url(), {
                    method: 'PUT',
                    headers: { ...this.#headers(), 'content-type': 'application/json' },
                    body: JSON.stringify({ message: 'Coach note', content: b64(next.text), ...(this.sha ? { sha: this.sha } : {}) }),
                });
            } catch { return { ok: false, error: 'Could not reach GitHub.' }; }
            if (r.status === 409 || r.status === 422) continue; // someone else changed it: reload and retry
            if (r.status === 401 || r.status === 403) return { ok: false, error: 'GitHub rejected the token (needs Contents: read and write for this repository).' };
            if (!r.ok) return { ok: false, error: `GitHub answered ${r.status}.` };
            const j = await r.json().catch(() => ({}));
            this.text = next.text; this.sha = j.content?.sha || null;
            return { ok: true, note: v.note };
        }
        return { ok: false, error: 'The notebook changed while saving. Try again.' };
    }
}
