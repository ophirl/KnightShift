// Run with: node tests/lineplayer.test.mjs
// Lines shown Chess.com-style (owner's screen recording, 2026-12-19): the steps of many kinds of line.
import assert from 'node:assert/strict';
import { buildSteps, stepLabel, lineCaption, stepTarget } from '../src/commands/LinePlayer.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// A line to mate: labels, check and mate on the last move, the checked king's square
const mate = buildSteps(START, ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']);
assert.deepEqual(mate.map(s => stepLabel(s)), ['1. e4', '1… e5', '2. Qh5', '2… Nc6', '3. Bc4', '3… Nf6', '4. Qxf7#']);
assert.equal(stepLabel(mate[1], true), 'e5', 'a Black move after White\'s needs no number');
assert.deepEqual(mate.slice(0, 6).map(s => s.check), [false, false, false, false, false, false]);
assert.equal(mate[6].check && mate[6].mate, true);
assert.equal(mate[6].king, 'e8');
assert.equal(mate[6].before, mate[5].fen, 'each step starts where the one before ended');
assert.equal(mate[0].before, START);

// Engine lines come as UCI moves (with promotion) and give the same steps
const uci = buildSteps(START, ['e2e4', 'e7e5', 'g1f3']);
assert.deepEqual(uci.map(s => s.san), ['e4', 'e5', 'Nf3']);

// A line that starts with Black to move, a check that is not mate, castling
const black = buildSteps('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3', ['Bc5', 'O-O', 'Nf6', 'Ng5', 'O-O', 'Bxf7+']);
assert.equal(stepLabel(black[0]), '3… Bc5');
assert.equal(black[1].castle, true);
assert.equal(black[1].from + black[1].to, 'e1g1');
assert.equal(black[5].check, true);
assert.equal(black[5].mate, false);
assert.equal(black[5].king, 'g8');

// Promotion and en passant
const promo = buildSteps('8/P6k/8/8/8/8/8/K7 w - - 0 1', ['a8=Q']);
assert.equal(promo[0].promotion, 'q');
assert.equal(promo[0].to, 'a8');
const promoUci = buildSteps('8/P6k/8/8/8/8/8/K7 w - - 0 1', ['a7a8n']);
assert.equal(promoUci[0].san, 'a8=N');
const ep = buildSteps('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', ['f5', 'exf6']);
assert.equal(ep[1].move.flags.includes('e'), true, 'en passant is kept on the step so Back can undo it');

// An illegal move is refused before anything is shown
assert.throws(() => buildSteps(START, ['e4', 'Ke7', 'Ke2']), /not a legal move/);
assert.throws(() => buildSteps(START, ['e5']), /"e5" is not a legal move/);

// The banner's words
assert.equal(lineCaption('better', -1, mate), 'Best line · start');
assert.equal(lineCaption('better', 2, mate), 'Best line · 3 of 7');
assert.equal(lineCaption('coach', 0, mate), 'Line · 1 of 7');
assert.equal(lineCaption('coach', 6, mate), 'Line · checkmate');

// Back and Forward: Back from the start returns to the game, Forward stops at the end
assert.equal(stepTarget(-1, 3, -1), 'exit');
assert.equal(stepTarget(-1, 3, 1), 0);
assert.equal(stepTarget(0, 3, -1), -1);
assert.equal(stepTarget(1, 3, 1), 2);
assert.equal(stepTarget(2, 3, 1), null);
assert.equal(stepTarget(2, 3, -1), 1);

console.log('line player tests passed');
