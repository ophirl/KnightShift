// Optional online evaluation: asks the Lichess cloud-eval service (Stockfish results Lichess has
// already computed, usually at depth 30+) for a position. Returns lines in the same shape the local
// engine produces, or null when the position is unknown / the service is busy, in which case the
// caller uses the local engine. Only the board position (FEN) is sent, never names or keys.

const URL_BASE = 'https://lichess.org/api/cloud-eval';
const TIMEOUT_MS = 6000;
const MAX_IN_FLIGHT = 2;
const COOLDOWN_MS = 60000;

/** Lichess answer -> local engine line format. Scores are from White's view, like the local engine's. */
export function convertCloudEval(resp, minDepth = 0) {
    if (!resp || !Array.isArray(resp.pvs) || !resp.pvs.length) return null;
    const depth = Number(resp.depth) || 0;
    if (depth < minDepth) return null;
    const lines = [];
    resp.pvs.forEach((pv, i) => {
        const pvMoves = String(pv.moves || '').split(' ').filter(Boolean);
        if (!pvMoves.length) return;
        const isMate = typeof pv.mate === 'number';
        const score = isMate ? pv.mate : pv.cp;
        if (typeof score !== 'number') return;
        lines.push({ id: i + 1, uciMove: pvMoves[0], depth, score, type: isMate ? 'mate' : 'cp', pv: pvMoves });
    });
    return lines.length ? lines : null;
}

export class OnlineEval {
    #fetch; #enabledFn; #inFlight = 0; #waiters = []; #pausedUntil = 0; #cache = new Map();
    stats = { hits: 0, misses: 0, errors: 0 };

    constructor({ fetchImpl, enabled } = {}) {
        this.#fetch = fetchImpl || ((...a) => fetch(...a));
        this.#enabledFn = enabled || (() => true);
    }

    setEnabledFn(fn) { this.#enabledFn = fn; }
    get enabled() { try { return !!this.#enabledFn(); } catch { return false; } }

    async #slot() {
        if (this.#inFlight < MAX_IN_FLIGHT) { this.#inFlight++; return; }
        await new Promise(res => this.#waiters.push(res));
        this.#inFlight++;
    }
    #release() { this.#inFlight--; const next = this.#waiters.shift(); if (next) next(); }

    /** Lines for this position at (at least) targetDepth, or null. Never throws. */
    async lines(fen, targetDepth, multiPV = 3, now = Date.now()) {
        if (!this.enabled || now < this.#pausedUntil) return null;
        const key = `${fen}|${multiPV}`;
        if (this.#cache.has(key)) return convertCloudEval(this.#cache.get(key), targetDepth);
        await this.#slot();
        const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ac ? setTimeout(() => ac.abort(), TIMEOUT_MS) : null;
        try {
            const r = await this.#fetch(`${URL_BASE}?fen=${encodeURIComponent(fen)}&multiPv=${multiPV}`, { signal: ac ? ac.signal : undefined });
            if (r.status === 429) { this.#pausedUntil = Date.now() + COOLDOWN_MS; this.stats.errors++; return null; }
            if (r.status === 404) { this.stats.misses++; return null; }
            if (!r.ok) { this.stats.errors++; return null; }
            const j = await r.json();
            this.#cache.set(key, j);
            const lines = convertCloudEval(j, targetDepth);
            if (lines) this.stats.hits++; else this.stats.misses++;
            return lines;
        } catch { this.stats.errors++; return null; }
        finally { if (timer) clearTimeout(timer); this.#release(); }
    }
}

/** Shared instance used by the engine wrapper. */
export const onlineEval = new OnlineEval();
