import assert from 'node:assert/strict';
import { winPercent, expectedPointsLoss, labelForLoss, moveAccuracy, stableLoss } from '../src/classification/winChance.js';
assert.equal(winPercent(0, false), 50);
assert.ok(winPercent(100, false) > 50 && winPercent(100, true) < 50);
// the same pawn costs less when already winning big than in an equal game
assert.ok(expectedPointsLoss(0, -100, false) > expectedPointsLoss(800, 700, false));
assert.equal(expectedPointsLoss(50, 80, false), 0);
assert.equal(labelForLoss(0), 'perfect');
assert.equal(labelForLoss(0.015), 'excellent');
assert.equal(labelForLoss(0.04), 'good');
assert.equal(labelForLoss(0.08), 'inaccuracy');
assert.equal(labelForLoss(0.15), 'mistake');
assert.equal(labelForLoss(0.3), 'blunder');
assert.ok(moveAccuracy(0) > 0.99 && moveAccuracy(0.5) < 0.1 && moveAccuracy(0.05) > moveAccuracy(0.1));
// stability: judged over the last three depths; the mildest verdict wins
const L = (...scores) => ({ history: scores.map((s, i) => ({ depth: 14 - i, score: s, type: 'cp' })) });
// white moves: before +200 at every depth; after: +190 (fine), then -300, -300 (looks bad only on shallower depths)
let st = stableLoss(L(200, 200, 200), L(190, -300, -300), null, false);
assert.equal(st.stable, false);
assert.ok(['perfect', 'excellent', 'good'].includes(st.label), st.label);
// consistent blunder at all three depths stays a blunder
st = stableLoss(L(200, 200, 200), L(-300, -300, -300), null, false);
assert.equal(st.label, 'blunder');
assert.equal(st.stable, true);
// fewer than two shared depths -> null (online results fall back to the single score)
assert.equal(stableLoss({ history: [{ depth: 30, score: 10, type: 'cp' }] }, L(0, 0, 0), null, false), null);
assert.equal(stableLoss({}, {}, null, false), null);
console.log('ok');
