import { onlineEval } from './OnlineEval.js';

const engines = {
    'stockfish-17-lite': {
        name: "Stockfish 17 Lite",
        path: "./src/engines/stockfish/stockfish-17-lite.js",
        threads: true,
    },
    // Same engine without threads: works on plain static hosts (GitHub Pages etc.)
    // that cannot enable cross-origin isolation, which the threaded build needs.
    'stockfish-17-lite-single': {
        name: "Stockfish 17 Lite (single-thread)",
        path: "./src/engines/stockfish/stockfish-17-lite-single.js",
    },
    'stockfish-16-nnue': {
        name: "Stockfish 16 NNUE",
        path: "./src/engines/stockfish/stockfish-nnue-16.js",
        threads: true,
    },
    // An old Stockfish compiled to plain JavaScript (no WebAssembly). Many times slower than the
    // others; kept only for browsers without WebAssembly. (It used to be offered twice in the
    // settings, as "Stockfish 16 Lite" and as "Stockfish 11": both were this same file.)
    'stockfish-16-lite': {
        name: "Old Stockfish (plain JavaScript, slow)",
        path: "./src/engines/stockfish/fallback-stockfish.js",
    },
    // Older hand-written evaluation, run locally only. Selecting it is the "classic" switch: no online
    // lookup (that cloud is newer), and the coach can read this engine's evaluation breakdown.
    'stockfish-11-classic': {
        name: "Stockfish 11 classic (local, with breakdown)",
        path: "./src/engines/stockfish/stockfish-11-classic.js#stockfish-11-classic.wasm",
        classic: true,
    },
    // Real Stockfish 11 (WebAssembly), same build as classic but with the online lookup like the others.
    'stockfish-11': {
        name: "Stockfish 11",
        path: "./src/engines/stockfish/stockfish-11-classic.js#stockfish-11-classic.wasm",
    }
}

const hasWasm = () => typeof WebAssembly === 'object';

/**
 * The engine that really runs for a chosen Engine Type. Threaded builds need cross-origin isolation,
 * which GitHub Pages cannot give, so they run as the single-thread Stockfish 17 Lite instead of
 * crashing (a crash used to drop the whole review onto the slow plain-JavaScript engine).
 */
export function resolveEngineType(engineType = 'stockfish-17-lite', { isolated = true, wasm = true } = {}) {
    let type = engines[engineType] ? engineType : 'stockfish-17-lite';
    if (!wasm) return 'stockfish-16-lite';
    if (engines[type].threads && !isolated) type = 'stockfish-17-lite-single';
    return type;
}

/** Fallback order after a crash: the fast single-thread build first, the plain-JavaScript one last. */
export function fallbackEngineType(current) {
    if (current !== 'stockfish-17-lite-single' && current !== 'stockfish-16-lite' && hasWasm()) return 'stockfish-17-lite-single';
    if (current !== 'stockfish-16-lite') return 'stockfish-16-lite';
    return null;
}

const isIsolated = () => typeof crossOriginIsolated === 'undefined' || !!crossOriginIsolated;

/**
 * One short line telling which engine analyses the game (shown on the page and in saved transcripts).
 * Mirrors the choices Engine makes: threaded builds become single-thread 17 Lite without
 * cross-origin isolation, and classic mode never asks the online lookup.
 */
export function engineLabel({ engineType = 'stockfish-17-lite', online = true, isolated = true } = {}) {
    const e = engines[resolveEngineType(engineType, { isolated })];
    const lookup = e.classic ? 'online lookup off (classic mode)' : online ? 'online lookup (Lichess cloud) on' : 'online lookup off';
    return `${e.name} · ${lookup}`;
}

export class Engine {
    currentDepth = 0;
    multiPV = 3;
    busy = false;
    currentResolve = null;
    currentReject = null;
    // A search that was stopped but whose closing "bestmove" has not arrived yet.
    // The next search waits for it, so that a late "bestmove" cannot end the new search.
    stopping = null;
    activeHandler = null;
    retrySearch = null;

    constructor({ engineType = 'stockfish-17-lite' } = {}) {
        this.engineType = resolveEngineType(engineType, { isolated: isIsolated(), wasm: hasWasm() });
        this.#start(this.engineType);
    }

    #start(type) {
        this.engineType = type;
        this.engine = engines[type];
        this.worker = new Worker(this.engine.path);
        this.worker.postMessage("uci");
        this.worker.postMessage(`setoption name MultiPV value ${this.multiPV}`);
        this.worker.onerror = this.handleError.bind(this);
    }

    // Method to abort current evaluation
    abort() {
        if (!this.worker) return;
        this.worker.postMessage('stop');
        if (this.activeHandler) {
            const worker = this.worker;
            worker.removeEventListener("message", this.activeHandler);
            this.activeHandler = null;
            this.stopping = new Promise(done => {
                const finish = () => { worker.removeEventListener("message", onMessage); clearTimeout(timer); done(); };
                const onMessage = (event) => {
                    if (typeof event.data === 'string' && event.data.startsWith("bestmove")) finish();
                };
                const timer = setTimeout(finish, 5000);
                worker.addEventListener("message", onMessage);
            }).then(() => { this.stopping = null; });
        }
        this.retrySearch = null;
        clearTimeout(this.searchTimer);
        if (this.currentResolve) {
            this.currentResolve([]);
            this.currentResolve = null;
            this.currentReject = null;
        }
        this.busy = false;
    }
    
    // Properly terminate worker
    terminate() {
        this.abort();
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
    }
    
    handleError(err) {
        console.log("Engine error", err);
        if (this.activeHandler && this.worker) this.worker.removeEventListener("message", this.activeHandler);
        this.activeHandler = null;
        this.stopping = null;
        clearTimeout(this.searchTimer);
        const retry = this.retrySearch, reject = this.currentReject;
        this.retrySearch = null;
        this.currentResolve = null;
        this.currentReject = null;
        this.busy = false;
        this.fallbackToAlternativeEngine();
        // A crash during a search: run that search again on the fallback engine
        if (retry && this.worker) retry();
        else if (reject) reject(err);
        return true; // Prevent the error from propagating
    }
    
    fallbackToAlternativeEngine() {
        if (this.worker) {
            try { this.worker.terminate(); } catch (err) { console.log("Error terminating worker:", err); }
            this.worker = null;
        }
        let next = fallbackEngineType(this.engineType);
        while (next) {
            try {
                console.log("Falling back to", engines[next].name);
                this.#start(next);
                return;
            } catch (err) {
                console.log("Error creating fallback worker:", err);
                next = fallbackEngineType(next);
            }
        }
        console.log("All engine attempts failed");
        this.worker = null;
    }

    interpret(uciOutputLines, fen, targetDepth) {
        const lines = [];
        const outputs = uciOutputLines.filter(uciOutput => uciOutput.startsWith("info depth"));
        for (const output of outputs) {
            // Extract depth, MultiPV line ID and evaluation from search message
            const id = parseInt(output.match(/(?:multipv )(\d+)/)?.[1]);
            const depth = parseInt(output.match(/(?:depth )(\d+)/)?.[1]);
            const uciMove = output.match(/(?: pv )(.+?)(?= |$)/)?.[1];
            
            if (!id || !depth || !uciMove || depth != targetDepth || lines.some(line => line.id == id)) continue;

            // Invert score for black since stockfish is negamax instead of minimax
            const negamaxScore = parseInt(output.match(/(?:(?:cp )|(?:mate ))([\d-]+)/)?.[1] || "0");
            const score = fen.includes(" b ") ? -negamaxScore : negamaxScore;
            const type = output.includes(" cp ") ? "cp" : "mate";
            const pv = output.match(/.*pv\s+(.*)$/)?.[1].split(" ")

            lines.push({ id, uciMove, depth, score, type, pv });
        }

        // Scores of each line at the last few depths, for the stability rule (newest output comes first)
        for (const line of lines) {
            const seen = new Map();
            for (const output of outputs) {
                if (parseInt(output.match(/(?:multipv )(\d+)/)?.[1]) !== line.id) continue;
                const d = parseInt(output.match(/(?:depth )(\d+)/)?.[1]);
                if (!d || d > targetDepth || d < targetDepth - 4 || seen.has(d)) continue;
                const neg = parseInt(output.match(/(?:(?:cp )|(?:mate ))([\d-]+)/)?.[1] || "0");
                seen.set(d, { depth: d, score: fen.includes(" b ") ? -neg : neg, type: output.includes(" cp ") ? "cp" : "mate" });
            }
            line.history = [...seen.values()].sort((a, b) => b.depth - a.depth);
        }

        return lines;
    }

    /**
     * Lines for a position at targetDepth. The online lookup (Lichess cloud) and the local engine
     * start together: whichever answers first is used, so a slow or busy lookup never keeps the
     * engine idle (it used to wait up to 6 seconds per position, two lookups at a time).
     */
    async evaluate(fen, targetDepth, verbose = false, progressCallback = null, fallen = 0) {
        this.busy = true;
        const report = (p) => { if (typeof progressCallback === 'function') progressCallback(p); };

        const askOnline = fallen === 0 && !this.engine.classic;
        if (!askOnline) return this.#local(fen, targetDepth, verbose, report, fallen);

        let localDone = false;
        const ticket = { cancelled: false };
        const local = this.#local(fen, targetDepth, verbose, report, fallen, ticket)
            .then(lines => { localDone = true; return lines; });
        const online = onlineEval.lines(fen, targetDepth, this.multiPV).catch(() => null);
        const first = await Promise.race([local.then(lines => ({ local: lines })), online.then(lines => ({ online: lines }))]);
        if ('local' in first) return first.local;
        if (!first.online) return local;
        // The lookup won: stop the local search (its "bestmove" is awaited before the next search).
        // If the local search has not started yet (it waits for an earlier stop), it must not start.
        ticket.cancelled = true;
        if (!localDone) this.abort();
        local.catch(() => {});
        report({ depth: targetDepth, targetDepth, percent: 100 });
        this.busy = false;
        return first.online;
    }

    async #local(fen, targetDepth, verbose, report, fallen, ticket = null) {
        this.busy = true;
        this.currentDepth = 0;

        if (!this.worker) {
            try {
                this.#start(this.engineType);
            } catch (err) {
                console.log("Error creating worker:", err);
                this.fallbackToAlternativeEngine();
                if (!this.worker || fallen >= 2) { this.busy = false; return []; }
                return this.#local(fen, targetDepth, verbose, report, fallen + 1);
            }
        }

        while (this.stopping) await this.stopping;
        if (ticket?.cancelled) return [];
        this.busy = true;

        try {
            this.worker.postMessage(`position fen ${fen}`);
            this.worker.postMessage(`go depth ${targetDepth}`);
        } catch (err) {
            console.log("Error sending commands to worker:", err);
            this.fallbackToAlternativeEngine();
            if (!this.worker || fallen >= 2) { this.busy = false; return []; }
            return this.#local(fen, targetDepth, verbose, report, fallen + 1);
        }

        const messages = [];
        const worker = this.worker;

        return new Promise((resolve, reject) => {
            this.currentResolve = resolve;
            this.currentReject = reject;
            this.retrySearch = fallen < 2 ? () => { clearTimeout(timer); this.#local(fen, targetDepth, verbose, report, fallen + 1, ticket).then(resolve, reject); } : null;
            let timer = null;
            
            const messageHandler = (event) => {
                try {
                    const message = event.data;
                    if (typeof message !== 'string') return;
                    messages.unshift(message);

                    if (verbose) console.log(message);

                    const latestDepth = parseInt(message.match(/(?:depth )(\d+)/)?.[1] || "0");
                    if (latestDepth > this.currentDepth) {
                        this.currentDepth = latestDepth;
                        report({ depth: this.currentDepth, targetDepth, percent: Math.round((this.currentDepth / targetDepth) * 100) });
                    }

                    // "bestmove" ends every search, also in checkmate or stalemate (there Stockfish
                    // prints "info depth 0 ..." first, then "bestmove (none)").
                    if (message.startsWith("bestmove")) {
                        const lines = this.interpret(messages, fen, targetDepth);
                        report({ depth: targetDepth, targetDepth, percent: 100 });
                        worker.removeEventListener("message", messageHandler);
                        clearTimeout(timer);
                        if (this.activeHandler === messageHandler) this.activeHandler = null;
                        if (this.currentResolve === resolve) {
                            this.retrySearch = null;
                            this.busy = false;
                            this.currentResolve = null;
                            this.currentReject = null;
                        }
                        resolve(lines);
                    }
                } catch (err) {
                    console.log("Error handling message:", err);
                    worker.removeEventListener("message", messageHandler);
                    this.handleError(err);
                }
            };

            this.activeHandler = messageHandler;
            worker.addEventListener("message", messageHandler);
            
            // Safety net in case the engine gets stuck: try the next engine, then give up
            timer = setTimeout(() => {
                if (this.currentResolve !== resolve) return;
                console.warn("Engine evaluation timed out, falling back");
                worker.removeEventListener("message", messageHandler);
                this.activeHandler = null;
                this.retrySearch = null;
                this.currentResolve = null;
                this.currentReject = null;
                if (fallen < 2) {
                    this.fallbackToAlternativeEngine();
                    this.#local(fen, targetDepth, verbose, report, fallen + 1, ticket).then(resolve, reject);
                } else {
                    this.busy = false;
                    resolve([]);
                }
            }, 30000 * targetDepth); // timeout depends on depth
            this.searchTimer = timer;
        });
    }
}
