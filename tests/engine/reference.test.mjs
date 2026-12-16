// Engine evaluations against known truths and against a second engine.
// Runs the app's own Stockfish builds under Node (see tests/helpers/nodeWorker.mjs). Online lookup is off
// except in the last block, where it is faked.
import assert from 'node:assert/strict';
import { installBrowserShims, killAllEngines } from '../helpers/nodeWorker.mjs';
installBrowserShims();
const { Chess } = await import('../../libs/chess.js');
const { Engine } = await import('../../src/evaluation/Engine.js');
const { OnlineEval } = await import('../../src/evaluation/OnlineEval.js');

const DEPTH = 12;
const fenAfter = (sans, fen) => { const c = fen ? new Chess(fen) : new Chess(); sans.forEach(s => c.move(s)); return c.fen(); };
const mover = fen => fen.split(' ')[1] === 'w' ? 1 : -1;   // +1 when White moves: scores are White's view
const top = lines => lines.find(l => l.id === 1);
const timed = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout: ${what}`)), ms))]);

const POSITIONS = {
    start: new Chess().fen(),
    whiteMatesIn1: fenAfter(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']),            // Qxf7#
    blackMatesIn1: fenAfter(['f3', 'e5', 'g4']),                                   // Qh4#
    whiteUpQueen: '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1',
    blackUpQueenBlackToMove: '4k3/3q4/8/8/8/8/8/4K3 b - - 0 1',
    blackUpQueenWhiteToMove: '4k3/3q4/8/8/8/8/8/4K3 w - - 0 1',
    middlegame: 'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 9',  // Queen's Gambit, equal material
    endgameWin: '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1',
    promotion: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1',
    checkmated: fenAfter(['f3', 'e5', 'g4', 'Qh4']),
    stalemate: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',
};

let failures = 0;
async function check(name, fn) {
    try { await fn(); console.log('ok  ', name); }
    catch (e) { failures++; console.log('FAIL', name, '-', e.message); }
}

const sf17 = new Engine({ engineType: 'stockfish-17-lite' });
const sf16 = new Engine({ engineType: 'stockfish-16-nnue' });
assert.equal(sf17.engine.name, 'Stockfish 17 Lite (single-thread)', 'no cross-origin isolation -> single-thread build');
const evalWith = (e, fen, d = DEPTH) => timed(e.evaluate(fen, d), 60000, fen);

function checkLegal(fen, lines) {
    for (const l of lines) {
        const c = new Chess(fen);
        for (const uci of l.pv) {
            const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
            assert.ok(mv, `illegal ${uci} in line ${l.pv.join(' ')}`);
        }
        assert.equal(l.uciMove, l.pv[0]);
    }
}

await check('start position is roughly equal', async () => {
    const lines = await evalWith(sf17, POSITIONS.start);
    assert.equal(lines.length, 3);
    assert.ok(Math.abs(top(lines).score) < 80, `score ${top(lines).score}`);
    checkLegal(POSITIONS.start, lines);
});

await check('mate in one for White is found and has the right sign', async () => {
    const lines = await evalWith(sf17, POSITIONS.whiteMatesIn1);
    const top = lines.find(l => l.id === 1);
    assert.equal(top.type, 'mate'); assert.equal(top.score, 1); assert.equal(top.uciMove, 'h5f7');
});

await check('mate in one for Black is found and has the right sign', async () => {
    const lines = await evalWith(sf17, POSITIONS.blackMatesIn1);
    const top = lines.find(l => l.id === 1);
    assert.equal(top.type, 'mate'); assert.equal(top.score, -1); assert.equal(top.uciMove, 'd8h4');
});

await check('material advantage shows from White\'s view whoever is to move', async () => {
    const w = top(await evalWith(sf17, POSITIONS.whiteUpQueen));
    const b1 = top(await evalWith(sf17, POSITIONS.blackUpQueenBlackToMove));
    const b2 = top(await evalWith(sf17, POSITIONS.blackUpQueenWhiteToMove));
    assert.ok(w.type === 'mate' ? w.score > 0 : w.score > 600, `white up queen: ${w.type} ${w.score}`);
    for (const b of [b1, b2]) assert.ok(b.type === 'mate' ? b.score < 0 : b.score < -600, `black up queen: ${b.type} ${b.score}`);
});

await check('MultiPV lines are distinct, legal and ordered best first for the side to move', async () => {
    const fen = POSITIONS.middlegame;
    const lines = (await evalWith(sf17, fen)).sort((a, b) => a.id - b.id);
    assert.equal(lines.length, 3);
    assert.equal(new Set(lines.map(l => l.uciMove)).size, 3);
    checkLegal(fen, lines);
    const cp = lines.filter(l => l.type === 'cp').map(l => l.score * mover(fen));
    for (let i = 1; i < cp.length; i++) assert.ok(cp[i] <= cp[i - 1] + 5, `order ${cp}`);
    // the stability rule needs scores from earlier depths
    assert.ok(lines[0].history.length >= 2, 'history kept');
    assert.equal(lines[0].history[0].depth, DEPTH);
    assert.ok(lines.every(l => l.depth === DEPTH));
});

await check('a position with one legal move gives one line', async () => {
    const fen = '7k/8/8/8/8/8/6q1/7K w - - 0 1';
    assert.equal(new Chess(fen).moves().length, 1);
    const lines = await evalWith(sf17, fen);
    assert.equal(lines.length, 1);
    assert.equal(lines[0].uciMove, 'h1g2');
});

await check('promotion moves carry the piece letter', async () => {
    const lines = await evalWith(sf17, POSITIONS.promotion);
    const promo = lines.find(l => /^e7e8[qrbn]$/.test(l.uciMove));
    assert.ok(promo, `no promotion line with its piece letter: ${lines.map(l => l.uciMove)}`);
    checkLegal(POSITIONS.promotion, lines);
});

await check('checkmate and stalemate positions return no lines quickly instead of hanging', async () => {
    for (const fen of [POSITIONS.checkmated, POSITIONS.stalemate]) {
        const t = Date.now();
        const lines = await timed(sf17.evaluate(fen, DEPTH), 10000, fen);
        assert.deepEqual(lines, []);
        assert.ok(Date.now() - t < 5000);
    }
});

await check('the same position twice gives a consistent best move and nearly the same score', async () => {
    // not bit-identical: the engine's hash table keeps what earlier searches found,
    // so in a quiet position the best move may swap with a near-equal second choice
    const a = await evalWith(sf17, POSITIONS.middlegame);
    const b = await evalWith(sf17, POSITIONS.middlegame);
    assert.ok(a.some(l => l.uciMove === top(b).uciMove), `${top(b).uciMove} not among ${a.map(l => l.uciMove)}`);
    const t1 = top(await evalWith(sf17, POSITIONS.whiteMatesIn1));
    const t2 = top(await evalWith(sf17, POSITIONS.whiteMatesIn1));
    assert.equal(t1.uciMove, t2.uciMove);
    assert.ok(Math.abs(top(a).score - top(b).score) <= 30, `${top(a).score} vs ${top(b).score}`);
});

await check('Stockfish 17 and Stockfish 16 agree on who is better in clear positions', async () => {
    for (const key of ['whiteUpQueen', 'blackUpQueenBlackToMove', 'endgameWin', 'whiteMatesIn1', 'blackMatesIn1']) {
        const a = top(await evalWith(sf17, POSITIONS[key]));
        const b = top(await evalWith(sf16, POSITIONS[key]));
        const sign = l => Math.sign(l.type === 'mate' ? l.score : (Math.abs(l.score) < 50 ? 0 : l.score));
        assert.equal(sign(a), sign(b), `${key}: 17 says ${a.type} ${a.score}, 16 says ${b.type} ${b.score}`);
    }
});

await check('Stockfish 17 and Stockfish 16 stay within a pawn and a half on a Queen’s Gambit middlegame', async () => {
    const a = top(await evalWith(sf17, POSITIONS.middlegame, 14));
    const b = top(await evalWith(sf16, POSITIONS.middlegame, 14));
    assert.ok(a.type === 'cp' && b.type === 'cp', `17: ${a.type}, 16: ${b.type}`);
    assert.ok(Math.abs(a.score) < 250 && Math.abs(b.score) < 250, `17: ${a.score}, 16: ${b.score}`);
    assert.ok(Math.abs(a.score - b.score) <= 150, `17: ${a.score}, 16: ${b.score}`);
});

await check('after a checkmate or stalemate, the next position still gets a full answer', async () => {
    // Regression: the search used to end on "info depth 0", and the late "bestmove (none)"
    // then ended the next search at once with no lines.
    await evalWith(sf17, POSITIONS.stalemate);
    const lines = await evalWith(sf17, POSITIONS.whiteMatesIn1);
    assert.equal(top(lines)?.uciMove, 'h5f7');
});

await check('a stopped search does not leak into the next one', async () => {
    const pending = sf17.evaluate(POSITIONS.middlegame, 18);
    await new Promise(r => setTimeout(r, 100));
    sf17.abort();
    assert.deepEqual(await pending, []);
    const lines = await evalWith(sf17, POSITIONS.blackMatesIn1);
    assert.equal(top(lines)?.uciMove, 'd8h4');
    assert.equal(top(lines).type, 'mate');
    assert.equal(top(lines).depth >= DEPTH, true, `depth ${top(lines).depth}`);
});

await check('online results are used when deep enough, with castling in the normal form', async () => {
    const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5';
    const calls = [];
    const online = new OnlineEval({ fetchImpl: async url => { calls.push(url); return { ok: true, status: 200, json: async () => ({ depth: 36, pvs: [{ moves: 'e1h1 d7d6', cp: 41 }, { moves: 'c2c3 d7d6', cp: 35 }, { moves: 'b1c3 d7d6', cp: 30 }] }) }; } });
    const lines = await online.lines(fen, 14);
    assert.equal(calls.length, 1);
    assert.ok(!calls[0].includes('key') && calls[0].includes(encodeURIComponent(fen)), 'only the position is sent');
    assert.equal(lines[0].uciMove, 'e1g1');
    assert.equal(lines[0].depth, 36);
    // too shallow -> null, the local engine is used instead
    const shallow = new OnlineEval({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ depth: 8, pvs: [{ moves: 'c2c3', cp: 1 }] }) }) });
    assert.equal(await shallow.lines(fen, 14), null);
});

sf17.terminate(); sf16.terminate(); killAllEngines();
console.log(failures ? `${failures} engine reference check(s) FAILED` : 'engine reference tests passed');
process.exit(failures ? 1 : 0);
