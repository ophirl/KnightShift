// Reading the engine's UCI output (Engine.interpret): side to move, mate scores, MultiPV lines, depth history.
// Uses recorded output, no engine needed.
import assert from 'node:assert/strict';
import { Engine, engineLabel } from '../src/evaluation/Engine.js';

const interpret = (lines, fen, depth) => Engine.prototype.interpret.call({}, [...lines].reverse(), fen, depth);
const WHITE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1';
const BLACK = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

// the engine answers in "side to move" terms; the app keeps White's view
const out = [
    'info depth 13 seldepth 18 multipv 1 score cp 40 nodes 100 pv e7e5 g1f3',
    'info depth 14 seldepth 20 multipv 1 score cp 35 nodes 200 nps 1 hashfull 1 time 10 pv c7c5 g1f3 d7d6',
    'info depth 14 seldepth 20 multipv 2 score cp 20 nodes 200 pv e7e5 g1f3',
    'info depth 14 seldepth 20 multipv 3 score cp -15 nodes 200 pv e7e6 d2d4',
    'bestmove c7c5 ponder g1f3',
];
let lines = interpret(out, BLACK, 14);
assert.equal(lines.length, 3);
const l1 = lines.find(l => l.id === 1);
assert.equal(l1.uciMove, 'c7c5');
assert.equal(l1.score, -35, 'Black to move: +35 for Black is -35 for White');
assert.equal(l1.type, 'cp');
assert.deepEqual(l1.pv, ['c7c5', 'g1f3', 'd7d6']);
assert.equal(lines.find(l => l.id === 3).score, 15);
lines = interpret(out, WHITE, 14);
assert.equal(lines.find(l => l.id === 1).score, 35);

// only the requested depth makes the lines; earlier depths feed the history (newest first)
assert.deepEqual(l1.history.map(h => h.depth), [14, 13]);
assert.equal(l1.history[1].score, -40);

// mate scores keep their sign from White's view
lines = interpret(['info depth 10 seldepth 3 multipv 1 score mate 2 nodes 5 pv d8h4 g2g3 h4g3'], BLACK, 10);
assert.equal(lines[0].type, 'mate');
assert.equal(lines[0].score, -2, 'Black mates in 2 = mate -2 from White\'s view');
lines = interpret(['info depth 10 seldepth 3 multipv 1 score mate -1 nodes 5 pv e1e2'], WHITE, 10);
assert.equal(lines[0].score, -1, 'White gets mated in 1');
lines = interpret(['info depth 10 seldepth 3 multipv 1 score mate -1 nodes 5 pv e8e7'], BLACK, 10);
assert.equal(lines[0].score, 1, 'Black gets mated in 1 = +1 for White');

// lowerbound / upperbound and wdl fields do not confuse the parser
lines = interpret(['info depth 12 seldepth 15 multipv 1 score cp 55 lowerbound nodes 9 pv g1f3', 'info depth 12 seldepth 15 multipv 1 score cp 50 wdl 100 850 50 nodes 10 pv g1f3 g8f6'], WHITE, 12);
assert.equal(lines.length, 1);
assert.ok([50, 55].includes(lines[0].score));

// checkmate / stalemate on the board: the engine prints depth 0 and no pv -> no lines
assert.deepEqual(interpret(['info depth 0 score mate 0', 'bestmove (none)'], WHITE, 14), []);
assert.deepEqual(interpret(['info depth 0 score cp 0', 'bestmove (none)'], WHITE, 14), []);

// the label on the page and in transcripts names the engine really used
assert.match(engineLabel({ isolated: false }), /single-thread/);
assert.match(engineLabel({ engineType: 'stockfish-11-classic' }), /online lookup off \(classic mode\)/);
assert.match(engineLabel({ online: false }), /online lookup off/);

console.log('engine interpret tests passed');
