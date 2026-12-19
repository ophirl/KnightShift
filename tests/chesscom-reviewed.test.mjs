// Generalisation check: accuracy and move labels against Chess.com's own Game Review on many games, not one.
// tests/fixtures/chesscom-reviewed.json holds games Chess.com reviewed (its accuracy for each player) with
// KnightShift's engine lines after every move, so this runs in a second without an engine. It re-runs the app's
// classification and report accuracy and checks the error over the whole set and over each rating band.
// A fix found on one game must keep these numbers (see docs/testing.md). Rebuild the engine lines with
// node tools/refresh-chesscom-fixture.mjs after changing the engine or its depth.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installBrowserShims } from './helpers/nodeWorker.mjs';
installBrowserShims();
const { Chess } = await import('../libs/chess.js');
const { MoveClassifier, Classification } = await import('../src/classification/MoveClassifier.js');
const { reportAccuracy } = await import('../src/classification/gameScore.js');

const data = JSON.parse(fs.readFileSync(new URL('./fixtures/chesscom-reviewed.json', import.meta.url), 'utf8'));
const toLine = ([id, uciMove, score, type, hist]) => ({ id, uciMove, score, type, pv: [uciMove], depth: hist[0]?.[0],
    history: hist.map(([depth, s]) => ({ depth, score: s, type: 'cp' })) });

/** Rebuilds the analysed moves of one fixture game and runs the app's classification on them. */
export function analyse(game) {
    const c = new Chess();
    const sans = game.sans.split(' ');
    const moves = sans.map((san, i) => {
        const mv = c.move(san);
        return { move: mv.san, fen: c.fen(), uciMove: mv.from + mv.to + (mv.promotion || ''), lines: game.lines[i].map(toLine) };
    });
    moves[0].classification = Classification.THEORY;
    for (let i = 1; i < moves.length; i++) MoveClassifier.classifyMove(moves[i], moves[i - 1], moves.slice(0, i + 1).map(m => m.move));
    const acc = reportAccuracy(moves, [{ id: 1, score: 20, type: 'cp' }]);
    return { moves, accuracy: [100 * acc.white, 100 * acc.black] };
}

const rows = data.games.map(g => ({ game: g, ...analyse(g) }));
const errors = band => rows.filter(r => !band || r.game.band.startsWith(band))
    .flatMap(r => [0, 1].map(s => r.accuracy[s] - r.game.chesscom.accuracy[s]));
const mae = e => e.reduce((a, b) => a + Math.abs(b), 0) / e.length;
const bias = e => e.reduce((a, b) => a + b, 0) / e.length;

let passed = 0;
function test(name, fn) { try { fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } }

test('the set covers more than one rating band and many games', () => {
    assert.ok(rows.length >= 30, `${rows.length} games`);
    assert.ok(errors('club').length >= 40 && errors('titled').length >= 16);
});

// Measured 2026-12-19: 4.9 points off per player on average, bias -0.1; club 5.1 (bias +1.6), titled 4.6 (bias -4.0:
// strong players come out a little low here, likely because depth 14 sees small slips that deeper engines forgive).
test('accuracy stays close to Chess.com over the whole set', () => {
    const e = errors();
    assert.ok(mae(e) <= 6, `mean error ${mae(e).toFixed(2)} points`);
    assert.ok(Math.abs(bias(e)) <= 3, `bias ${bias(e).toFixed(2)} points`);
    const within10 = e.filter(x => Math.abs(x) <= 10).length / e.length;
    assert.ok(within10 >= 0.85, `${(100 * within10).toFixed(0)}% of players within 10 points`);
});

test('accuracy holds on each rating band, not only on average', () => {
    for (const band of ['club', 'titled']) {
        const e = errors(band);
        assert.ok(mae(e) <= 7, `${band}: mean error ${mae(e).toFixed(2)}`);
        assert.ok(Math.abs(bias(e)) <= 5, `${band}: bias ${bias(e).toFixed(2)}`);
    }
});

test('the better player by Chess.com is the better player here too, in almost every game', () => {
    const decided = rows.filter(r => Math.abs(r.game.chesscom.accuracy[0] - r.game.chesscom.accuracy[1]) >= 8);
    const agree = decided.filter(r => Math.sign(r.accuracy[0] - r.accuracy[1]) === Math.sign(r.game.chesscom.accuracy[0] - r.game.chesscom.accuracy[1]));
    assert.ok(agree.length / decided.length >= 0.85, `${agree.length} of ${decided.length}`);
});

test('Brilliant stays rare and Great stays occasional', () => {
    const all = rows.flatMap(r => r.moves.map(m => m.classification.type));
    const count = t => all.filter(x => x === t).length;
    assert.ok(count('brilliant') <= 4, `${count('brilliant')} brilliant moves in ${rows.length} games`);
    assert.ok(count('great') / rows.length <= 2, `${count('great')} great moves in ${rows.length} games`);
    // "Best" is only the engine's top move, so many good moves are Excellent
    assert.ok(count('excellent') >= count('perfect') * 0.5, `excellent ${count('excellent')} vs best ${count('perfect')}`);
});

test('the screenshot game: no Brilliant, accuracy within 6 points of Chess.com', () => {
    const r = rows.find(x => x.game.note);
    assert.ok(r.moves.every(m => m.classification.type !== 'brilliant'));
    r.accuracy.forEach((a, s) => assert.ok(Math.abs(a - r.game.chesscom.accuracy[s]) <= 6, `${a.toFixed(1)} vs ${r.game.chesscom.accuracy[s]}`));
});

console.log(`chess.com reviewed games: ${passed} checks passed; mean error ${mae(errors()).toFixed(2)} (club ${mae(errors('club')).toFixed(2)}, titled ${mae(errors('titled')).toFixed(2)}), bias ${bias(errors()).toFixed(2)}`);
