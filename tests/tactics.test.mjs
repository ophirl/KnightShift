// Run with: node tests/tactics.test.mjs
import assert from 'node:assert/strict';
import { Chess } from '../libs/chess.js';
import { tacticFacts } from '../src/analysis/tactics.js';
const t = fen => tacticFacts(new Chess(fen));

// pin to the king
let r = t('4k3/3n4/8/1B6/8/8/8/4K3 w - - 0 1');
assert.deepEqual(r.pins.map(p => [p.by, p.pinned, p.to, p.absolute]), [['bishop b5', 'knight d7', 'king e8', true]]);
// skewer: queen in front of a rook
r = t('4r1k1/3q4/8/1B6/8/8/8/4K3 w - - 0 1');
assert.deepEqual(r.skewers.map(s => [s.by, s.front, s.behind]), [['bishop b5', 'queen d7', 'rook e8']]);
assert.equal(r.pins.length, 0);
// knight fork available: Nf7 hits queen d8 and rook h8
r = t('k2q3r/8/8/4N3/8/8/8/4K3 w - - 0 1');
const f = r.forks_available_to_side_to_move.find(x => x.move === 'Nf7');
assert.ok(f && f.targets.includes('queen d8') && f.targets.includes('rook h8'));
// fork already on the board
r = t('k2q3r/5N2/8/8/8/8/8/4K3 b - - 0 1');
assert.ok(r.forks_on_board_now.some(x => x.by === 'knight f7' && x.targets.length === 2));
// discovered check by moving the knight off the e-file
r = t('4k3/8/8/8/4N3/8/8/4RK2 w - - 0 1');
assert.ok(r.discovered_attacks_available.some(d => d.move === 'Nc5+' && d.check && d.uncovers === 'rook e1' && d.target === 'king e8'));
// back rank
r = t('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1');
assert.deepEqual(r.back_rank_weak, { white: false, black: true });
// open files
r = t('r3k3/pppp1ppp/8/8/8/8/PPPP1PPP/R3K3 w - - 0 1');
assert.deepEqual(r.files.open, ['e']);
assert.deepEqual(r.files.rooks_and_queens_on_open_files, { white: [], black: [] });
// quiet start position has nothing
r = t('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
assert.deepEqual([r.pins, r.skewers, r.forks_on_board_now, r.forks_available_to_side_to_move, r.discovered_attacks_available], [[], [], [], [], []]);
console.log('ok');
