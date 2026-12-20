// Opening, Tactics and Strategy ratings on the Game Review summary (src/classification/skillRatings.js).
// Checked on the 34 games of tests/fixtures/chesscom-reviewed.json, not on one example (docs/testing.md).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installBrowserShims } from './helpers/nodeWorker.mjs';
installBrowserShims();
const { Chess } = await import('../libs/chess.js');
const { MoveClassifier, Classification } = await import('../src/classification/MoveClassifier.js');
const { GamePhase } = await import('../src/classification/GamePhase.js');
const { skillRatings, isTacticalPosition, openingEndFromPhases, MIN_MOVES } = await import('../src/classification/skillRatings.js');

let passed = 0;
function test(name, fn) { try { fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } }

const data = JSON.parse(fs.readFileSync(new URL('./fixtures/chesscom-reviewed.json', import.meta.url), 'utf8'));
const toLine = ([id, uciMove, score, type, hist]) => ({ id, uciMove, score, type, pv: [uciMove], depth: hist[0]?.[0],
    history: hist.map(([depth, s]) => ({ depth, score: s, type: 'cp' })) });
function analyse(game) {
    const c = new Chess();
    const moves = game.sans.split(' ').map((san, i) => {
        const mv = c.move(san);
        return { move: mv.san, fen: c.fen(), uciMove: mv.from + mv.to + (mv.promotion || ''), lines: game.lines[i].map(toLine) };
    });
    moves[0].classification = Classification.THEORY;
    for (let i = 1; i < moves.length; i++) MoveClassifier.classifyMove(moves[i], moves[i - 1], moves.slice(0, i + 1).map(m => m.move));
    return moves;
}

test('a best move that captures or checks makes the position tactical; a quiet one with a small gap does not', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    assert.equal(isTacticalPosition(fen, [{ id: 1, uciMove: 'e4d5', score: 40, type: 'cp' }, { id: 2, uciMove: 'b1c3', score: 20, type: 'cp' }]), true);
    assert.equal(isTacticalPosition(fen, [{ id: 1, uciMove: 'b1c3', score: 30, type: 'cp' }, { id: 2, uciMove: 'g1f3', score: 20, type: 'cp' }]), false);
    // only one good move: 200 centipawns ahead of the second
    assert.equal(isTacticalPosition(fen, [{ id: 1, uciMove: 'b1c3', score: 230, type: 'cp' }, { id: 2, uciMove: 'g1f3', score: 30, type: 'cp' }]), true);
    assert.equal(isTacticalPosition(fen, []), false);
});

test('opening moves are rated apart from the rest; small groups get no number', () => {
    const quiet = (fen, cp) => ({ fen, lines: [{ id: 1, uciMove: 'a2a3', score: 0, type: 'cp' }], centipawnLoss: cp });
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const moves = Array.from({ length: 6 }, (_, i) => quiet(fen, i < 2 ? 0 : 100));
    const r = skillRatings(moves, { openingEnd: 2, ratings: [1500, 1500] });
    assert.equal(r.white.opening, null, 'one opening move each: no rating');
    assert.ok(r.white.strategy > 0 && r.white.strategy < 1500, `strategy ${r.white.strategy} below the player's 1500 after 100 cp a move`);
    assert.equal(r.white.counts.strategy, 2);
    assert.equal(r.white.tactics, null);
});

test('on 34 reviewed games every player gets sane ratings, and they move with how well each part was played', () => {
    let rated = 0, checks = 0, agree = 0;
    for (const g of data.games) {
        const moves = analyse(g);
        const openingEnd = openingEndFromPhases(GamePhase.getPhases(moves.map(m => m.move)));
        const r = skillRatings(moves, { openingEnd, startLines: [{ id: 1, uciMove: 'e2e4', score: 20, type: 'cp' }], ratings: g.ratings });
        for (const [s, side] of [[0, 'white'], [1, 'black']]) {
            for (const part of ['opening', 'tactics', 'strategy']) {
                const v = r[side][part];
                if (r[side].counts[part] < MIN_MOVES) { assert.equal(v, null); continue; }
                assert.ok(Number.isInteger(v) && v > 0 && v < 4000, `${side} ${part}: ${v}`);
                rated++;
            }
            // the part played with the lower average loss never gets the lower rating
            if (r[side].tactics !== null && r[side].strategy !== null) {
                const sum = { tactics: [0, 0], strategy: [0, 0] };
                moves.forEach((m, i) => {
                    if (i % 2 !== s || i < openingEnd) return;
                    const fenBefore = i === 0 ? null : moves[i - 1].fen;
                    const part = isTacticalPosition(fenBefore, i === 0 ? [] : moves[i - 1].lines) ? 'tactics' : 'strategy';
                    sum[part][0] += Math.max(0, m.centipawnLoss || 0); sum[part][1]++;
                });
                const lt = sum.tactics[0] / sum.tactics[1], ls = sum.strategy[0] / sum.strategy[1];
                checks++;
                if (Math.abs(lt - ls) < 1 || (lt < ls) === (r[side].tactics >= r[side].strategy)) agree++;
            }
        }
    }
    assert.ok(rated >= 120, `${rated} ratings given over 68 players`);
    assert.equal(agree, checks);
});

test('titled players rate higher than club players in every part, on average', () => {
    const mean = (band, part) => {
        const v = [];
        for (const g of data.games.filter(x => x.band.startsWith(band))) {
            const moves = analyse(g);
            const r = skillRatings(moves, { openingEnd: openingEndFromPhases(GamePhase.getPhases(moves.map(m => m.move))), ratings: [null, null] });
            for (const side of ['white', 'black']) if (r[side][part] !== null) v.push(r[side][part]);
        }
        return v.reduce((a, b) => a + b, 0) / v.length;
    };
    for (const part of ['opening', 'tactics', 'strategy']) {
        const club = mean('club', part), titled = mean('titled', part);
        assert.ok(titled > club, `${part}: titled ${titled.toFixed(0)} vs club ${club.toFixed(0)}`);
    }
});

console.log(`skillratings: ${passed} passed`);
