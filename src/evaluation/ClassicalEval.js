// Classic Stockfish 11 (hand-written evaluation) run locally ONLY to read its "eval" breakdown:
// material, imbalance, pawns, knights, bishops, rooks, queens, mobility, king safety, threats,
// passed pawns, space (middlegame / endgame, per side). The current engine stays the judge; this is
// for explaining WHY. Only the board position goes to the worker (nothing leaves the phone).

export const CLASSIC_PATH = './src/engines/stockfish/stockfish-11-classic.js#stockfish-11-classic.wasm';

const num = s => (/^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null);

/**
 * Parses the text printed by Stockfish 11's `eval` command (one string per line) into
 * { terms: { pawns: { white: [mg, eg], black: [mg, eg], total: [mg, eg] }, ... }, total: [mg, eg], final }.
 * Values are in pawns; positive favours White. Missing values ("----") are left out.
 */
export function parseEvalTrace(lines) {
    const terms = {};
    let final = null, inCheck = false;
    for (const raw of lines) {
        const line = String(raw);
        const m = line.match(/^\s*([A-Za-z][A-Za-z ]*?)\s*\|\s*(\S+)\s+(\S+)\s*\|\s*(\S+)\s+(\S+)\s*\|\s*(\S+)\s+(\S+)\s*$/);
        if (m && m[1] !== 'Term') {
            const pair = (a, b) => (num(a) === null || num(b) === null ? undefined : [num(a), num(b)]);
            const t = {};
            const white = pair(m[2], m[3]), black = pair(m[4], m[5]), total = pair(m[6], m[7]);
            if (white) t.white = white;
            if (black) t.black = black;
            if (total) t.total = total;
            terms[m[1].trim().toLowerCase().replace(/\s+/g, '_')] = t;
        }
        const f = line.match(/Total evaluation:\s*(-?\d+(\.\d+)?)/);
        if (f) final = Number(f[1]);
        if (/Total evaluation:\s*none/i.test(line)) inCheck = true;
    }
    const total = terms.total && terms.total.total;
    delete terms.total;
    return { terms, total: total || null, final, in_check: inCheck };
}

/** Compact object for the coach: units and sign convention included so nothing is guessed. */
export function classicalForCoach(parsed) {
    if (!parsed || !Object.keys(parsed.terms).length) return null;
    return {
        engine: 'Stockfish 11 classical evaluation (older, hand-written terms)',
        units: 'pawns; positive favours White; each pair is [middlegame, endgame]',
        terms: parsed.terms,
        total: parsed.total,
        final_white_side: parsed.final,
    };
}

export class ClassicalEval {
    constructor(makeWorker = () => new Worker(CLASSIC_PATH)) {
        this.makeWorker = makeWorker;
        this.worker = null;
        this.chain = Promise.resolve();
    }

    /** Resolves to the parsed breakdown, or null if the engine could not produce one. */
    trace(fen, timeoutMs = 8000) {
        const run = () => new Promise(resolve => {
            let w;
            try { w = this.worker ||= this.makeWorker(); } catch { return resolve(null); }
            const lines = [];
            const done = v => { clearTimeout(timer); w.removeEventListener('message', on); resolve(v); };
            const on = e => {
                const line = String(e.data);
                lines.push(line);
                if (/Total evaluation:/.test(line)) done(parseEvalTrace(lines));
            };
            const timer = setTimeout(() => { this.terminate(); done(null); }, timeoutMs);
            w.addEventListener('message', on);
            w.postMessage('uci');
            w.postMessage(`position fen ${fen}`);
            w.postMessage('eval');
        });
        this.chain = this.chain.then(run, run);
        return this.chain;
    }

    terminate() { try { this.worker && this.worker.terminate(); } catch { /* ignore */ } this.worker = null; }
}
