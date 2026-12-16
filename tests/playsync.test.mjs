// Run with: node tests/playsync.test.mjs
import assert from 'node:assert/strict';
import { planPlaySync } from '../src/assistant/playSync.js';

// Real reply from transcript 2026-12-16T1602, as the coach speaks it (sentences in order)
const sentences = [
    'Sorry, it went by fast.', "I'll play it again from the position before 15.", 'h5.', 'The moves are: 15.',
    'bishop takes g6, queen b6, 16.', 'bishop d3, knight d7, 17.', 'knight g3, knight takes e5, 18.', 'f takes e5, f6.', 'You end up only slightly worse.',
];
const steps = [{ to: 'g6' }, { to: 'b6' }, { to: 'd3' }, { to: 'd7' }, { to: 'g3' }, { to: 'e5' }, { to: 'e5' }, { to: 'f6' }];
assert.deepEqual(planPlaySync(sentences, steps), [4, 4, 5, 5, 6, 6, 7, 7]);
// the earlier mention of h5 does not confuse it; a line that is not spoken gives null
assert.equal(planPlaySync(['Nothing about the line here.'], steps), null);
// castling and a missing move
assert.deepEqual(planPlaySync(['He castles kingside, then knight c6.'], [{ castle: true }, { to: 'c6' }]), [0, 0]);
assert.deepEqual(planPlaySync(['e4 then later nothing', 'c5 comes next'], [{ to: 'e4' }, { to: 'e5' }, { to: 'c5' }], 14).length, 3);
console.log('playsync tests passed');
