// Whole-game analysis, run the same way the app runs it (MoveEvaluator.analyzeGame), with the app's own
// Stockfish under Node and online lookup off. Checks the things a player reads in the report:
// labels on known blunders, accuracy, counts, theory and the Elo estimate.
import assert from 'node:assert/strict';
import { installBrowserShims, killAllEngines } from '../helpers/nodeWorker.mjs';
installBrowserShims();
const { MoveEvaluator } = await import('../../src/evaluation/MoveEvaluator.js');

const DEPTH = 14;  // the app's default analysis depth
const SETTINGS = { engineDepth: DEPTH, engineType: 'stockfish-17-lite' };
const BAD = new Set(['mistake', 'blunder', 'miss']);

const GAMES = {
    scholars: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0',
    fools: '1. f3 e5 2. g4 Qh4# 0-1',
    opera: `[Event "Paris"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
    // White pushes a pawn to promotion against a lone king.
    promotion: '[SetUp "0"]\n\n1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 Bf5 6. Bc4 e6 7. Bd2 c6 8. Nd5 Qd8 9. Nxf6+ gxf6 *',
};

let failures = 0;
async function check(name, fn) {
    try { await fn(); console.log('ok  ', name); }
    catch (e) { failures++; console.log('FAIL', name, '-', e.message); }
}

const cache = new Map();
async function analyse(key, white = 'Unrated', black = 'Unrated') {
    const id = `${key}|${white}|${black}`;
    if (!cache.has(id)) {
        cache.set(id, await MoveEvaluator.analyzeGame({ pgn: GAMES[key], white: { elo: white }, black: { elo: black } }, null, SETTINGS));
    }
    return cache.get(id);
}

const label = m => m.classification?.type;
const byMove = (r, i) => r.moves[i];

function sane(r) {
    for (const side of ['white', 'black']) {
        const s = r[side];
        assert.ok(Number.isFinite(s.accuracy) && s.accuracy >= 0 && s.accuracy <= 1, `${side} accuracy ${s.accuracy}`);
        assert.ok(Number.isFinite(s.elo) && s.elo > 0 && s.elo < 4000, `${side} elo ${s.elo}`);
    }
    const whiteMoves = r.moves.filter((_, i) => i % 2 === 0).length;
    const blackMoves = r.moves.length - whiteMoves;
    const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
    assert.equal(sum(r.white.counts), whiteMoves, 'white counts add up to its moves');
    assert.equal(sum(r.black.counts), blackMoves, 'black counts add up to its moves');
    for (const [i, m] of r.moves.entries()) {
        assert.ok(m.classification, `move ${i + 1} has a label`);
        if (m.centipawnLoss !== undefined) assert.ok(m.centipawnLoss >= 0 && Number.isFinite(m.centipawnLoss), `move ${i + 1} cpl ${m.centipawnLoss}`);
    }
    // theory is a prefix: once a move leaves the book, no later move is theory again
    const firstOut = r.moves.findIndex(m => label(m) !== 'theory');
    if (firstOut !== -1) assert.ok(r.moves.slice(firstOut).every(m => label(m) !== 'theory'), 'theory comes back after the game left the book');
}

await check("Scholar's mate: the losing side's Nf6 is a blunder and the mate is the best move", async () => {
    const r = await analyse('scholars');
    sane(r);
    assert.equal(label(byMove(r, 5)), 'blunder', `3...Nf6 is ${label(byMove(r, 5))}`);
    assert.ok(!BAD.has(label(byMove(r, 6))), `4.Qxf7# is ${label(byMove(r, 6))}`);
    assert.ok(r.black.accuracy < r.white.accuracy, `black ${r.black.accuracy} vs white ${r.white.accuracy}`);
    assert.ok((r.black.counts.blunder || 0) >= 1);
});

await check("Fool's mate: g4 is a blunder and Qh4# is not", async () => {
    const r = await analyse('fools');
    sane(r);
    assert.equal(label(byMove(r, 2)), 'blunder', `2.g4 is ${label(byMove(r, 2))}`);
    assert.ok(!BAD.has(label(byMove(r, 3))), `2...Qh4# is ${label(byMove(r, 3))}`);
    assert.ok(r.white.accuracy < r.black.accuracy);
});

await check('Opera game: the loser has real mistakes and lower accuracy, the winner does not blunder', async () => {
    const r = await analyse('opera');
    sane(r);
    const blackBad = r.moves.filter((m, i) => i % 2 === 1 && BAD.has(label(m))).length;
    assert.ok(blackBad >= 1, `black bad moves: ${blackBad}`);
    assert.ok(r.black.accuracy < r.white.accuracy, `black ${r.black.accuracy} vs white ${r.white.accuracy}`);
    assert.ok(!r.white.counts.blunder, `white blunders: ${r.white.counts.blunder}`);
    // a sound opening stays book: 1.e4 e5 2.Nf3 d6 is the Philidor
    assert.deepEqual(r.moves.slice(0, 4).map(label), ['theory', 'theory', 'theory', 'theory']);
    // the final mate is never a mistake
    assert.ok(!BAD.has(label(r.moves.at(-1))), `17.Rd8# is ${label(r.moves.at(-1))}`);
});

await check('Opera game: Elo estimate follows the given ratings and is never 1400 by default', async () => {
    const rated = await analyse('opera', '2200', '?');
    sane(rated);
    assert.ok(Math.abs(rated.white.elo - 2200) < 600, `white ${rated.white.elo}`);
    const unrated = await analyse('opera');
    assert.notEqual(Math.round(unrated.white.elo), 1400);
    assert.notEqual(Math.round(unrated.black.elo), 1400);
});

await check('a game with captures and checks analyses without a gap', async () => {
    const r = await analyse('promotion');
    sane(r);
    for (const [i, m] of r.moves.entries()) assert.ok(m.lines?.length || label(m) === 'theory' || label(m) === 'forced', `move ${i + 1} has no engine lines`);
});

await check('an empty PGN gives an empty report instead of crashing', async () => {
    const r = await MoveEvaluator.analyzeGame({ pgn: '*', white: {}, black: {} }, null, SETTINGS);
    assert.deepEqual(r.moves, []);
    assert.equal(r.white.accuracy, 0);
});

killAllEngines();
if (failures) { console.log(`${failures} game analysis check(s) FAILED`); process.exit(1); }
console.log('game analysis tests passed');
process.exit(0);
