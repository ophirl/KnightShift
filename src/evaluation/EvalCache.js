/**
 * Remembers the engine's lines for each analysed position on this phone, so the same game gives the
 * same report every time it is opened (and opens faster the second time).
 *
 * Why: each position goes to the local engine (depth 14) and the online lookup (Lichess cloud,
 * usually depth 30+) at the same time, and whichever answers first is used. Which one wins depends on
 * the network, so two loads of one game mixed different answers and showed different accuracies
 * (independent test 2026-12-19: 96.0 / 93.1, then 90.9 / 86.4 for the same Lichess game).
 *
 * Only positions (FEN) and engine lines are kept, in localStorage, never names, keys or games.
 */
export const STORAGE_KEY = 'centichess.evalCache.v1';
export const MAX_ENTRIES = 3000;

/** One key per position and the settings that change the answer. */
export function cacheKey(fen, { engineType = 'stockfish-17-lite', depth = 14, online = true, multiPV = 3 } = {}) {
    return `${engineType}|d${depth}|pv${multiPV}|${online ? 'on' : 'off'}|${fen}`;
}

function defaultStorage() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

export class EvalCache {
    #storage; #map = null; #dirty = false; #max;

    constructor({ storage, max = MAX_ENTRIES } = {}) {
        this.#storage = storage === undefined ? defaultStorage() : storage;
        this.#max = max;
    }

    #load() {
        if (this.#map) return this.#map;
        this.#map = new Map();
        try {
            const raw = this.#storage?.getItem(STORAGE_KEY);
            const list = raw ? JSON.parse(raw) : [];
            if (Array.isArray(list)) for (const [k, v] of list) if (typeof k === 'string' && v && Array.isArray(v.l)) this.#map.set(k, v);
        } catch { this.#map = new Map(); }
        return this.#map;
    }

    /** { lines, engine } stored for this key, or null. A hit counts as recent use. */
    get(key) {
        const map = this.#load();
        if (!map.has(key)) return null;
        const v = map.get(key);
        map.delete(key); map.set(key, v);   // most recently used last
        return { lines: v.l.map(l => ({ ...l })), engine: v.e || 'Stockfish' };
    }

    /** Remember non-empty lines and which engine gave them; the oldest entries go first past the limit. */
    set(key, lines, engine = '') {
        if (!Array.isArray(lines) || !lines.length) return;
        const map = this.#load();
        map.delete(key);
        map.set(key, { l: lines.map(l => ({ ...l })), e: String(engine || '') });
        while (map.size > this.#max) map.delete(map.keys().next().value);
        this.#dirty = true;
    }

    /** Writes to storage once (after a whole game, not per position). Halves the list if storage is full. */
    save() {
        if (!this.#dirty || !this.#storage || !this.#map) return;
        let list = [...this.#map.entries()];
        while (list.length) {
            try { this.#storage.setItem(STORAGE_KEY, JSON.stringify(list)); this.#dirty = false; return; }
            catch { list = list.slice(Math.floor(list.length / 2)); }
        }
    }

    get size() { return this.#load().size; }
}

/** Shared instance used by the game analysis. */
export const evalCache = new EvalCache();
