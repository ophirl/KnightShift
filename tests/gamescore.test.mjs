// Game accuracy, average centipawn loss and estimated Elo (src/classification/gameScore.js).
import assert from 'node:assert/strict';
import { parseRating, gameAccuracy, averageCpl, eloFromAverageCpl, averageCplFromElo, estimateElo, whiteWinPercent, winDropAccuracy, accuracyFromWinPercents, reportAccuracy } from '../src/classification/gameScore.js';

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

// report accuracy: plain average of per-move accuracy from the drop in the chance of winning
assert.equal(whiteWinPercent({ type: 'cp', score: 0 }), 50);
assert.ok(whiteWinPercent({ type: 'cp', score: 300 }) > 65 && whiteWinPercent({ type: 'cp', score: 300 }) < 80);
assert.equal(whiteWinPercent({ type: 'mate', score: 3 }), whiteWinPercent({ type: 'cp', score: 5000 }));
assert.ok(winDropAccuracy(50, 50) > 99.9 && winDropAccuracy(50, 50) <= 100);
assert.ok(winDropAccuracy(80, 30) < 15);
assert.deepEqual(accuracyFromWinPercents([50]), { white: 0, black: 0 });
{
    // the same flawless play from both sides
    const even = accuracyFromWinPercents([50, 50, 50, 50, 50]);
    assert.ok(even.white > 0.99 && even.black > 0.99);
    // one big blunder among 25 moves costs about 4 points; small slips cost little each
    const wins = [50]; for (let i = 0; i < 40; i++) wins.push(50);
    wins.push(15); for (let i = 0; i < 9; i++) wins.push(15);
    const r = accuracyFromWinPercents(wins);
    assert.ok(winDropAccuracy(50, 15) < 1, 'losing a third of the game is a zero-accuracy move');
    assert.ok(r.white > 0.94 && r.white < 0.97, `white ${r.white}`);
    assert.ok(r.black > 0.99, 'Black made no mistakes');
    assert.ok(winDropAccuracy(50, 47) > 55 && winDropAccuracy(50, 47) < 65, `a 3% slip: ${winDropAccuracy(50, 47)}`);
}
{
    const L = (score, type = 'cp') => [{ id: 1, score, type }];
    const moves = [{ move: 'e4', lines: L(30) }, { move: 'f6', lines: L(400) }, { move: 'Qh5+', lines: L(420) }];
    const r = reportAccuracy(moves, L(20));
    assert.ok(r.white > 0.95 && r.black < r.white, JSON.stringify(r));
    // a mating move has no engine line afterwards: the mover gets full marks for it
    const mate = reportAccuracy([{ move: 'e4', lines: L(30) }, { move: 'f6', lines: L(1, 'mate') }, { move: 'Qh5#', lines: [] }], L(20));
    assert.ok(mate.white > 0.95, JSON.stringify(mate));
    assert.deepEqual(reportAccuracy([], L(20)), { white: 0, black: 0 });
    // moves without engine lines (an old saved report) fall back to the plain average
    const old = reportAccuracy([{ move: 'e4', moveAccuracy: 1 }, { move: 'e5', moveAccuracy: 0.5 }]);
    assert.deepEqual(old, { white: 1, black: 0.5 });
}

console.log('game score tests passed');
