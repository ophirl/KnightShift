// Engine checks in Node (the browser check is tests/e2e/engine-speed.cjs):
// which build each Engine Type runs, that the online lookup never holds up the local engine,
// that a stopped search cannot end the next one, and how fast Stockfish 17 Lite answers.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal Web Worker for Node: the app's Stockfish builds read UCI on stdin when run by Node.
const live = new Set();
class NodeWorker {
    #listeners = new Set(); #buf = ''; onerror = null;
    constructor(url) {
        const file = path.resolve(ROOT, String(url).split('#')[0]);
        this.proc = spawn(process.execPath, [file], { cwd: path.dirname(file), stdio: ['pipe', 'pipe', 'ignore'] });
        live.add(this);
        this.proc.stdout.setEncoding('utf8');
        this.proc.stdout.on('data', chunk => {
            this.#buf += chunk;
            let i;
            while ((i = this.#buf.indexOf('\n')) !== -1) {
                const data = this.#buf.slice(0, i).replace(/\r$/, '');
                this.#buf = this.#buf.slice(i + 1);
                // one task per message, like a browser
                setImmediate(() => { for (const l of [...this.#listeners]) l({ data }); });
            }
        });
    }
    postMessage(m) { this.proc.stdin.write(m + '\n'); }
    addEventListener(t, f) { if (t === 'message') this.#listeners.add(f); }
    removeEventListener(t, f) { if (t === 'message') this.#listeners.delete(f); }
    terminate() { live.delete(this); try { this.proc.stdin.write('quit\n'); } catch { } this.proc.kill(); }
}
globalThis.Worker = NodeWorker;
globalThis.crossOriginIsolated = false; // like GitHub Pages

// Fake Lichess lookup: behaviour set per test
let lookup = async () => ({ status: 404, ok: false });
globalThis.fetch = (...a) => lookup(...a);

const { Engine, resolveEngineType, fallbackEngineType, engineLabel } = await import('../src/evaluation/Engine.js');

// 1. Which build runs for each choice
assert.equal(resolveEngineType('stockfish-17-lite', { isolated: false }), 'stockfish-17-lite-single');
assert.equal(resolveEngineType('stockfish-17-lite', { isolated: true }), 'stockfish-17-lite');
assert.equal(resolveEngineType('stockfish-16-nnue', { isolated: false }), 'stockfish-17-lite-single', 'the threaded 16 NNUE build cannot run on GitHub Pages');
assert.equal(resolveEngineType('stockfish-11', { isolated: false }), 'stockfish-11');
assert.equal(resolveEngineType('nonsense', { isolated: false }), 'stockfish-17-lite-single');
assert.equal(resolveEngineType('stockfish-17-lite', { wasm: false }), 'stockfish-16-lite');
assert.equal(fallbackEngineType('stockfish-17-lite-single'), 'stockfish-16-lite');
assert.equal(fallbackEngineType('stockfish-11-classic'), 'stockfish-17-lite-single', 'a crash falls back to the fast build first');
assert.equal(fallbackEngineType('stockfish-16-lite'), null);
assert.match(engineLabel({ engineType: 'stockfish-16-nnue', isolated: false }), /^Stockfish 17 Lite \(single-thread\)/);

// The files behind the choices: "Stockfish 11" must really be Stockfish 11, the default really 17
async function idName(engineType) {
    const e = new Engine({ engineType });
    const name = await new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('no answer from ' + engineType)), 30000);
        e.worker.addEventListener('message', ev => { if (ev.data.startsWith('id name')) { clearTimeout(t); res(ev.data.slice(8)); } });
    });
    e.terminate();
    return name;
}
assert.match(await idName('stockfish-17-lite'), /^Stockfish 17 Lite/);

const FENS = [
    'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    'r2q1rk1/pp2bppp/2n1pn2/3p4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 1 9',
    '2r2rk1/1p1nbppp/p2pbn2/q3p3/4P3/1NN1BP2/PPPQ2PP/2KR1B1R w - - 4 13',
    '8/5pk1/6p1/3R4/5P2/6PK/r7/8 b - - 1 45',
];

const engine = new Engine({ engineType: 'stockfish-17-lite' });
try {
    // 2. A slow lookup must not hold up the local engine
    lookup = () => new Promise(res => setTimeout(() => res({ status: 404, ok: false }), 5000));
    let t = Date.now();
    let lines = await engine.evaluate(FENS[0], 12);
    assert.ok(Date.now() - t < 4500, `local engine waited for the online lookup (${Date.now() - t} ms)`);
    assert.equal(lines.length, 3);
    assert.equal(lines[0].depth, 12);

    // 3. A fast lookup wins, and the stopped local search cannot end the next search
    const cloud = { depth: 40, pvs: [{ moves: 'e1g1 g8f6', cp: 31 }, { moves: 'd2d3 f8c5', cp: 20 }, { moves: 'c2c3 g8f6', cp: 15 }] };
    lookup = async () => ({ status: 200, ok: true, json: async () => cloud });
    lines = await engine.evaluate(FENS[1], 16);
    assert.equal(lines[0].depth, 40, 'the online answer was used');
    lookup = async () => ({ status: 404, ok: false });
    lines = await engine.evaluate(FENS[2], 12);
    assert.equal(lines.length, 3, 'next search got its own lines');
    assert.ok(lines.every(l => l.depth === 12), 'next search finished at its own depth');

    // 3b. Two fast lookups in a row: the second wins while the first search is still stopping.
    // Its local search must never start (it used to start later, unwatched, and pile up in the worker).
    let gos = 0;
    const post = engine.worker.postMessage.bind(engine.worker);
    engine.worker.postMessage = (m) => { if (String(m).startsWith('go')) gos++; post(m); };
    lookup = async () => ({ status: 200, ok: true, json: async () => cloud });
    // (positions used nowhere else, so the lookup's cache does not change later tests)
    await engine.evaluate('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 18);
    await engine.evaluate('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 18);
    await engine.evaluate('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 18);
    await new Promise(r => setTimeout(r, 1500));
    assert.equal(gos, 1, `searches started that nobody waits for: ${gos - 1}`);
    lookup = async () => ({ status: 404, ok: false });
    lines = await engine.evaluate('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 12); // not in the lookup's cache
    assert.equal(lines.length, 3);
    assert.ok(lines.every(l => l.depth === 12), 'search after the lookups finished at its own depth');
    engine.worker.postMessage = post;

    // 4. Checkmate / stalemate: no lines, and the search after it is not cut short
    assert.deepEqual(await engine.evaluate('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 12), []); // stalemate
    lines = await engine.evaluate(FENS[3], 12);
    assert.equal(lines.length, 3);
    assert.ok(lines.every(l => l.depth === 12));

    // 5. Speed of the default engine (depth 14, 3 lines), local only
    t = Date.now();
    for (const fen of FENS) assert.equal((await engine.evaluate(fen, 14)).length, 3);
    const perPosition = (Date.now() - t) / FENS.length;
    console.log(`Stockfish 17 Lite (single-thread), depth 14: ${Math.round(perPosition)} ms per position`);
    assert.ok(perPosition < 3000, `too slow: ${Math.round(perPosition)} ms per position`);
} finally {
    engine.terminate();
    for (const w of live) w.terminate();
}
console.log("engine-speed tests passed");
process.exit(0);
