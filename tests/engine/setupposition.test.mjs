// Reviews of games that start from a set-up position, with the real engine: endgames, middlegames, either side first.
import assert from 'node:assert/strict';
import { installBrowserShims, killAllEngines } from '../helpers/nodeWorker.mjs';
installBrowserShims();
const { MoveEvaluator } = await import('../../src/evaluation/MoveEvaluator.js');

const GAMES = {
    'king and pawn, White first': ['4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', '1. Kd2 Kd7 2. Kd3 Kd6 3. Kd4'],
    'king and pawn, Black first, move 40': ['8/8/4k3/8/4P3/4K3/8/8 b - - 0 40', '40... Ke5 41. Kd3 Kd6 42. Kd4'],
    'rook ending': ['8/5pk1/6p1/8/8/6P1/r4PK1/1R6 w - - 0 30', '30. Rb7 Ra5 31. Kf3 Rf5+ 32. Ke4'],
    'castling still allowed': ['r3k2r/pppq1ppp/2npbn2/4p3/4P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 9', '9. O-O O-O-O 10. Ng5'],
    'mate by Black on the first move': ['6k1/8/8/8/8/1r6/r7/6K1 b - - 0 1', '1... Rb1#'],
    'hanging queen': ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', '3. Nxe5 Qg5 4. Nxc6 Qxg2'],
};
for (const [name, [fen, moves]] of Object.entries(GAMES)) {
    const r = await MoveEvaluator.analyzeGame({ pgn: `[SetUp "1"]\n[FEN "${fen}"]\n\n${moves} *` }, null, { engineDepth: 10, engineType: 'stockfish-17-lite', noCache: true });
    assert.equal(r.start.fen, fen, name);
    assert.ok(r.start.lines.length, `${name}: the start position has engine lines`);
    assert.ok(r.facts, `${name}: facts are measured`);
    assert.equal(r.facts.plies.length, r.moves.length + 1, name);
    assert.ok(r.moves.every(m => m.classification && m.classification.type !== 'theory'), `${name}: labelled, never as theory`);
    for (const s of ['white', 'black']) assert.ok(r[s].accuracy >= 0 && r[s].accuracy <= 1, name);
    if (name.startsWith('mate')) assert.deepEqual([r.white.accuracy, r.black.accuracy > 0.99], [0, true], `${name}: ${r.black.accuracy}`);
    console.log('ok  ', name, r.moves.map(m => `${m.move} ${m.classification.type}`).join(', '));
}
killAllEngines();
process.exit(0);
