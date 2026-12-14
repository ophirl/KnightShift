import assert from 'node:assert/strict';
import { winPercent, expectedPointsLoss, labelForLoss, moveAccuracy } from '../src/classification/winChance.js';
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
console.log('ok');
