// Run with: node tests/positional.test.mjs
import assert from 'node:assert/strict';
import { Chess } from '../libs/chess.js';
import { positionalFacts } from '../src/analysis/positional.js';
import { planFacts } from '../src/analysis/plans.js';
const P = fen => positionalFacts(new Chess(fen));
const L = fen => planFacts(new Chess(fen));

// knight on d5 guarded by e4, no black c/e pawn can attack it -> outpost
let r = P('4k3/p7/8/3N4/4P3/8/8/4K3 w - - 0 1');
assert.deepEqual(r.white.outposts, ['knight d5']);
// a black pawn on c7 can still attack d6/d5? c7 pawn guards d6 only after c6... c6 square guards d5 -> not an outpost
r = P('4k3/2p5/8/3N4/4P3/8/8/4K3 w - - 0 1');
assert.deepEqual(r.white.outposts, []);
// open outpost square
r = P('4k3/p7/8/8/4P3/8/8/3NK3 w - - 0 1');
assert.ok(r.white.outpost_squares_open.includes('d5'));
// rooks on open and semi-open files, seventh
r = P('4k3/R7/8/8/8/8/4P3/3RK3 w - - 0 1');
assert.deepEqual(r.white.rooks.map(x => [x.at, x.file, x.seventh]).sort(), [['a7', 'open', true], ['d1', 'open', false]]);
// bishop pair
r = P('4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1');
assert.equal(r.white.bishop_pair, true);
assert.equal(r.black.bishop_pair, false);
// plans: open file with no rook, evidence attached
let p = L('4k3/pp3ppp/8/8/8/8/PP3PPP/4K2R w K - 0 1');
assert.ok(p.white.some(x => /open/.test(x.plan) && x.evidence.length));
// every plan has evidence
for (const fen of ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '4k3/p7/8/3N4/4P3/8/8/4K3 w - - 0 1']) {
    const q = L(fen);
    for (const s of ['white', 'black']) for (const x of q[s]) assert.ok(x.plan && x.evidence.length);
}
// phase weighting: the same kind of plan ranks differently by phase
import { phaseOf } from '../src/analysis/plans.js';
assert.equal(phaseOf(new Chess()).phase, 'opening');
assert.equal(phaseOf(new Chess('4k3/p7/8/3N4/4P3/8/8/4K3 w - - 0 40')).phase, 'endgame');
let e = L('8/p7/8/8/4P3/8/8/4K2k w - - 0 40');
assert.equal(e.phase, 'endgame');
assert.ok(e.white.some(x => x.kind === 'kingwalk'));
assert.ok(!e.white.some(x => x.kind === 'development'));
const o = L('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
assert.equal(o.white[0].kind, 'development');
console.log('positional tests passed');
