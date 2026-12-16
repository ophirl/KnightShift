// Optional online evaluation: asks the Lichess cloud-eval service (Stockfish results Lichess has
// already computed, usually at depth 30+) for a position. Returns lines in the same shape the local
// engine produces, or null when the position is unknown / the service is busy, in which case the
// caller uses the local engine. Only the board position (FEN) is sent, never names or keys.

const URL_BASE = 'https://lichess.org/api/cloud-eval';
const TIMEOUT_MS = 6000;
const MAX_IN_FLIGHT = 2;
const COOLDOWN_MS = 60000;

const CASTLE_FIX = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };

/** Lichess may write castling as "king takes own rook" (e1h1); the app and the local engine use e1g1. */
export function normalizeCastling(moves, fen) {
    if (!fen) return moves;
    // Track only where the kings are; that is enough to tell castling from a rook move e1-h1.
    const board = {};
    let rank = 8, file = 0;
    for (const ch of fen.split(' ')[0]) {
        if (ch === '/') { rank--; file = 0; continue; }
        if (/\d/.test(ch)) { file += Number(ch); continue; }
        board['abcdefgh'[file] + rank] = ch; file++;
    }
    return moves.map(m => {
        const from = m.slice(0, 2), to = m.slice(2, 4);
        const piece = board[from];
        const fixed = (piece === 'K' || piece === 'k') && CASTLE_FIX[m] ? CASTLE_FIX[m] : m;
        // keep the king map current (enough for later castling moves in the same line)
        const moved = board[from];
        delete board[from];
        board[fixed.slice(2, 4)] = moved;
        return fixed;
    });
}

/** Lichess answer -> local engine line format. Scores are from White's view, like the local engine's. */
export function convertCloudEval(resp, minDepth = 0, fen = null) {
    if (!resp || !Array.isArray(resp.pvs) || !resp.pvs.length) return null;
    const depth = Number(resp.depth) || 0;
    if (depth < minDepth) return null;
    const lines = [];
    resp.pvs.forEach((pv, i) => {
        const pvMoves = normalizeCastling(String(pv.moves || '').split(' ').filter(Boolean), fen);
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
        if (this.#cache.has(key)) return convertCloudEval(this.#cache.get(key), targetDepth, fen);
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
            const lines = convertCloudEval(j, targetDepth, fen);
            if (lines) this.stats.hits++; else this.stats.misses++;
            return lines;
        } catch { this.stats.errors++; return null; }
        finally { if (timer) clearTimeout(timer); this.#release(); }
    }
}

/** Shared instance used by the engine wrapper. */
export const onlineEval = new OnlineEval();
