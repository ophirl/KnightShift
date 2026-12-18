// Move labels (MoveClassifier.classifyMove) on real positions with chosen engine scores.
// Scores are from White's view, like the engine wrapper produces them.
import assert from 'node:assert/strict';
import { Chess } from '../libs/chess.js';
import { MoveClassifier, Classification } from '../src/classification/MoveClassifier.js';

let passed = 0;
function test(name, fn) {
    try { fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; }
}

/** Plays SAN moves from a FEN (or the start) and returns {prev, move} records shaped like MoveEvaluator's. */
function play(sans, fen) {
    const c = fen ? new Chess(fen) : new Chess();
    const prevFen = c.fen();
    let mv;
    for (const s of sans) mv = c.move(s);
    return { prevFen, fen: c.fen(), san: mv.san, uci: mv.from + mv.to + (mv.promotion || '') };
}
const line = (id, score, type = 'cp', uciMove = 'a2a3') => ({ id, score, type, uciMove, pv: [uciMove], depth: 14 });

/** Classifies the last of `sans`. prevLines = lines of the position before it, lines = after it. */
function classify({ sans, fen, prevLines, lines, prevClass = Classification.PERFECT, history }) {
    const p = play(sans, fen);
    const previous = { fen: p.prevFen, lines: prevLines, classification: prevClass };
    const move = { fen: p.fen, move: p.san, uciMove: p.uci, lines };
    const cls = MoveClassifier.classifyMove(move, previous, history || sans);
    return { cls, move };
}

test('the engine\'s top move is perfect with full accuracy', () => {
    const { cls, move } = classify({ sans: ['e4', 'c5', 'Nf3'], prevLines: [line(1, 30, 'cp', 'g1f3'), line(2, 25)], lines: [line(1, 32), line(2, 20)] });
    assert.equal(cls.type, 'perfect');
    assert.equal(move.centipawnLoss >= 0, true);
});

test('dropping 4 pawns in an equal position is a blunder', () => {
    const { cls, move } = classify({ sans: ['e4', 'c5', 'Qh5'], prevLines: [line(1, 30, 'cp', 'g1f3'), line(2, 25)], lines: [line(1, -400), line(2, -420)] });
    assert.equal(cls.type, 'blunder');
    assert.ok(move.moveAccuracy < 0.35, `accuracy ${move.moveAccuracy}`);
    assert.ok(move.centipawnLoss >= 400);
});

test('a winning position thrown into a losing one stays a blunder (not "still winning")', () => {
    const { cls, move } = classify({ sans: ['e4', 'c5', 'Qh5'], prevLines: [line(1, 900, 'cp', 'g1f3'), line(2, 850)], lines: [line(1, -900), line(2, -950)] });
    assert.equal(cls.type, 'blunder');
    assert.notEqual(move.commentType, 'still_winning');
});

test('Black is judged from Black\'s side', () => {
    // after 1.e4 Black to move; Black plays a move that hands White +500
    const { cls } = classify({ sans: ['e4', 'f6'], prevLines: [line(1, 30, 'cp', 'c7c5'), line(2, 35)], lines: [line(1, 500), line(2, 480)] });
    assert.equal(cls.type, 'blunder');
    const good = classify({ sans: ['e4', 'f6'], prevLines: [line(1, 30, 'cp', 'c7c5'), line(2, 35)], lines: [line(1, 40), line(2, 45)] });
    assert.ok(['excellent', 'good', 'perfect'].includes(good.cls.type), good.cls.type);
});

test('allowing mate in one from an equal game is a blunder', () => {
    // 1.f3 e5 2.g4?? Qh4#
    const { cls, move } = classify({ sans: ['f3', 'e5', 'g4'], prevLines: [line(1, -60, 'cp', 'e2e4'), line(2, -70)], lines: [line(1, -1, 'mate', 'd8h4'), line(2, -300)] });
    assert.equal(cls.type, 'blunder');
    assert.equal(move.centipawnLoss, 300);
});

test('allowing a mate when already completely lost is not a blunder', () => {
    const { cls } = classify({ sans: ['f3', 'e5', 'g4'], prevLines: [line(1, -2500, 'cp', 'e2e4'), line(2, -2600)], lines: [line(1, -1, 'mate', 'd8h4'), line(2, -3000)] });
    assert.notEqual(cls.type, 'blunder');
});

test('having a forced mate and then getting mated is a blunder, however long the mate', () => {
    for (const n of [1, 3, 5, 9]) {
        const { cls } = classify({ sans: ['e4', 'c5', 'Qh5'], prevLines: [line(1, 3, 'mate', 'g1f3'), line(2, 2, 'mate')], lines: [line(1, -n, 'mate'), line(2, -n - 1, 'mate')] });
        assert.equal(cls.type, 'blunder', `mated in ${n}`);
    }
});

test('keeping a forced mate is fine', () => {
    const { cls } = classify({ sans: ['e4', 'c5', 'Qh5'], prevLines: [line(1, 3, 'mate', 'g1f3'), line(2, 4, 'mate')], lines: [line(1, 2, 'mate'), line(2, 3, 'mate')] });
    assert.ok(['perfect', 'excellent', 'great', 'brilliant'].includes(cls.type), cls.type);
});

test('giving checkmate is perfect', () => {
    const { cls } = classify({ sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'], prevLines: [line(1, 1, 'mate', 'h5f7'), line(2, 300)], lines: [] });
    assert.equal(cls.type, 'perfect');
});

test('stalemating while winning is a miss; while losing it is fine', () => {
    const fen = '7k/8/6K1/8/8/8/5Q2/8 w - - 0 1';
    const won = classify({ fen, sans: ['Qf7'], prevLines: [line(1, 2, 'mate', 'f2f8'), line(2, 3, 'mate')], lines: [] });
    assert.equal(won.cls.type, 'miss');
    const lost = classify({ fen, sans: ['Qf7'], prevLines: [line(1, -600, 'cp', 'f2f8'), line(2, -700)], lines: [] });
    assert.equal(lost.cls.type, 'perfect');
});

test('a move with only one legal option before it is forced', () => {
    const { cls } = classify({ sans: ['e4', 'c5', 'Nf3'], prevLines: [line(1, 30, 'cp', 'g1f3')], lines: [line(1, 32), line(2, 20)] });
    assert.equal(cls.type, 'forced');
});

test('accuracy is still worked out when the reply is forced (no second line after the move)', () => {
    const { cls, move } = classify({ sans: ['e4', 'c5', 'Qh5'], prevLines: [line(1, 30, 'cp', 'g1f3'), line(2, 25)], lines: [line(1, -150)] });
    assert.equal(cls.type, 'mistake');
    assert.ok(Number.isFinite(move.moveAccuracy), 'moveAccuracy set');
});

test('centipawn loss is never negative (the position can look better after a move)', () => {
    const { move } = classify({ sans: ['e4', 'c5', 'Nf3'], prevLines: [line(1, 30, 'cp', 'g1f3'), line(2, 25)], lines: [line(1, 140), line(2, 120)] });
    assert.ok(move.centipawnLoss >= 0, String(move.centipawnLoss));
});

test('a promotion that matches the engine\'s best move counts as the best move', () => {
    const fen = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    const { cls, move } = classify({ fen, sans: ['e8=Q'], prevLines: [line(1, 900, 'cp', 'e7e8q'), line(2, 500, 'cp', 'e7e8r')], lines: [line(1, 905), line(2, 880)] });
    assert.equal(move.uciMove, 'e7e8q');
    assert.ok(['perfect', 'great'].includes(cls.type), cls.type);
});

test('opening book: only moves whose whole line is in the book are theory', () => {
    // 1.e4 e5 2.Qh5 Nc6 3.Bc4 is book; 3...Nf6?? is not (Scholar's mate)
    assert.equal(MoveClassifier.isInOpeningTheory(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4']), true);
    assert.equal(MoveClassifier.isInOpeningTheory(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']), false);
    const { cls } = classify({
        sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6'], prevClass: Classification.THEORY,
        prevLines: [line(1, -20, 'cp', 'g7g6'), line(2, -10)], lines: [line(1, 1, 'mate', 'h5f7'), line(2, 300)],
    });
    assert.equal(cls.type, 'blunder');
    const book = classify({
        sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4'], prevClass: Classification.THEORY,
        prevLines: [line(1, -20, 'cp', 'f1c4'), line(2, -30)], lines: [line(1, -17), line(2, -25)],
    });
    assert.equal(book.cls.type, 'theory');
});

console.log(`classifier tests passed (${passed})`);
