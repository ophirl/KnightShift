// Run with: node tests/stagechip.test.mjs
// The chip in the coach bubble shows what a move did to the evaluation (StageHeader.changeFor).
import assert from 'node:assert/strict';
import { StageHeader } from '../src/components/moves/StageHeader.js';

const w = (evalScore, classification = 'good') => ({ moveNumber: 5, evalScore, evalType: 'cp', classification });
const b = (evalScore, classification = 'good') => ({ moveNumber: 5.5, evalScore, evalType: 'cp', classification });
const root = s => ({ id: 'x', evalScore: s, evalType: 'cp' });

// ordinary changes
assert.deepEqual(StageHeader.changeFor(w(-50), root(100)), { text: '-1.50', kind: 'loss', cp: -150 });
assert.equal(StageHeader.changeFor(b(-50), root(100)).text, '+1.50', 'Black gains when White\'s score drops');
assert.equal(StageHeader.changeFor(w(102), root(100)).kind, 'even');

// a decided position: a swing of thousands is capped at ten pawns each side
// (screenshot 2026-12-23: "Ra5 excellent -48.15"; Black's move, White's score 4815 higher before)
const c = StageHeader.changeFor(b(4500, 'excellent'), root(-315));
assert.ok(Math.abs(c.cp) <= 2000, `change is capped, got ${c.cp}`);
assert.equal(StageHeader.changeFor(w(4000, 'excellent'), root(3000)).kind, 'even', 'decided stays decided: no change');
assert.equal(StageHeader.changeFor(b(-3000, 'excellent'), root(-4800)).kind, 'even');

// mate in the line: plain score as before
assert.equal(StageHeader.changeFor({ ...w(3), evalType: 'mate' }, root(100)), null);
console.log('stage chip tests passed');
