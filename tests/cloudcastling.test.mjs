// Online (Lichess cloud) results: castling written as "king takes rook" is turned into the normal form.
import assert from 'node:assert/strict';
import { convertCloudEval, normalizeCastling } from '../src/evaluation/OnlineEval.js';

const START_CASTLE = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5';
assert.deepEqual(normalizeCastling(['e1h1', 'e8h8', 'f1e1'], START_CASTLE), ['e1g1', 'e8g8', 'f1e1']);
assert.deepEqual(normalizeCastling(['e1a1'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), ['e1c1']);
// a rook on e1 going to h1 is a rook move, not castling
assert.deepEqual(normalizeCastling(['e1h1'], '4k3/8/8/8/8/8/8/K3R3 w - - 0 1'), ['e1h1']);
// already-normal castling is left alone, and without a FEN nothing changes
assert.deepEqual(normalizeCastling(['e1g1'], START_CASTLE), ['e1g1']);
assert.deepEqual(normalizeCastling(['e1h1'], null), ['e1h1']);

const lines = convertCloudEval({ depth: 40, pvs: [{ moves: 'e1h1 e8h8 c2c3', cp: 30 }, { moves: 'c2c3 e8h8', cp: 25 }] }, 20, START_CASTLE);
assert.equal(lines[0].uciMove, 'e1g1');
assert.deepEqual(lines[0].pv, ['e1g1', 'e8g8', 'c2c3']);
assert.deepEqual(lines[1].pv, ['c2c3', 'e8g8']);

console.log('cloud castling tests passed');
