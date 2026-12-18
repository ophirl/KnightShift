// Game accuracy, average centipawn loss and estimated Elo (src/classification/gameScore.js).
import assert from 'node:assert/strict';
import { parseRating, gameAccuracy, averageCpl, eloFromAverageCpl, averageCplFromElo, estimateElo } from '../src/classification/gameScore.js';

// ratings from PGN headers
assert.equal(parseRating('1500'), 1500);
assert.equal(parseRating(' 2210 '), 2210);
assert.equal(parseRating(1800), 1800);
for (const bad of ['?', '-', '', 'Unrated', undefined, null, 'abc', '0', 0, '99999']) assert.equal(parseRating(bad), null, String(bad));

// accuracy: plain average, never NaN
const acc = a => ({ moveAccuracy: a });
assert.equal(gameAccuracy([]), 0);
assert.equal(gameAccuracy(undefined), 0);
assert.equal(gameAccuracy([acc(1), acc(0.5)]), 0.75);
assert.equal(gameAccuracy([{ classification: { accuracy: 0.2 } }, acc(1)]), 0.6);
assert.equal(gameAccuracy([{}]), 0, 'a move with no number counts as 0, not NaN');

// average centipawn loss: an undefined value must not wipe the running total
const cpl = c => ({ centipawnLoss: c });
assert.equal(averageCpl([cpl(100), cpl(undefined), cpl(50)]), 50);
assert.equal(averageCpl([cpl(100), cpl(-606)]), 50, 'negative losses count as 0');
assert.equal(averageCpl([]), 0);

// the two Elo curves are inverses of each other (both in centipawns)
for (const elo of [800, 1200, 1500, 2000]) {
    const back = eloFromAverageCpl(averageCplFromElo(elo));
    assert.ok(Math.abs(back - elo) < 250, `elo ${elo} -> cpl ${averageCplFromElo(elo).toFixed(1)} -> ${back.toFixed(0)}`);
}
assert.ok(eloFromAverageCpl(0) > eloFromAverageCpl(100));
assert.ok(eloFromAverageCpl(100) > eloFromAverageCpl(250));

// estimated Elo is always a finite number, whatever the headers say
for (const [r, b] of [['Unrated', 'Unrated'], ['?', '?'], [undefined, undefined], ['-', '1500'], ['1500', '?']]) {
    const e = estimateElo(40, r, b);
    assert.ok(Number.isFinite(e) && e > 100 && e < 3500, `${r}/${b} -> ${e}`);
}
// unrated: comes from the centipawn loss alone
assert.equal(Math.round(estimateElo(40, 'Unrated', 'Unrated')), Math.round(eloFromAverageCpl(40)));
// rated: playing as expected for the rating keeps it; better raises it, worse lowers it
assert.ok(Math.abs(estimateElo(averageCplFromElo(1500), '1500') - 1500) < 1);
assert.ok(estimateElo(5, '1500') > 1500);
assert.ok(estimateElo(150, '1500') < 1500);
// a typical club game (40 cp average) at 1500 should not land far from 1500
const typical = estimateElo(40, '1500');
assert.ok(typical > 1300 && typical < 1700, `typical ${typical}`);
// the opponent's rating is used when the player has none
assert.equal(estimateElo(40, '?', '1800'), estimateElo(40, '1800'));

console.log('game score tests passed');
