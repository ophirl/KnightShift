// Games that start from a set-up position ([FEN] in the PGN). Every game of the Chess.com set is cut in two places,
// once with White and once with Black to move, and the rest is reviewed as its own set-up game. It must get exactly the
// labels, facts, accuracy and move numbers that the same moves get in the whole game. The engine lines come from the
// fixture through the app's cache, so this runs the real analyzeGame without an engine.
// Run with: node tests/setupposition.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installBrowserShims } from './helpers/nodeWorker.mjs';
installBrowserShims();
const { Chess } = await import('../libs/chess.js');
const { MoveEvaluator } = await import('../src/evaluation/MoveEvaluator.js');
const { evalCache, cacheKey } = await import('../src/evaluation/EvalCache.js');
const { onlineEval } = await import('../src/evaluation/OnlineEval.js');
const { accuracyFromWinPercents, whiteWinPercent, ACCURACY_DECAY } = await import('../src/classification/gameScore.js');
const { buildDossier, validateDossier, dossierToMarkdown } = await import('../src/analysis/dossier.js');
const { MoveTree } = await import('../src/components/moves/MoveTree.js');
const { KeyMoments } = await import('../src/components/moves/KeyMoments.js');
const { isNormalStart, moveAt } = await import('../src/utils/startPosition.js');

const SETTINGS = { engineDepth: 14, engineType: 'stockfish-17-lite' };
const data = JSON.parse(fs.readFileSync(new URL('./fixtures/chesscom-reviewed.json', import.meta.url), 'utf8'));
const toLine = ([id, uciMove, score, type, hist]) => ({ id, uciMove, score, type, pv: [uciMove], depth: hist[0]?.[0],
    history: hist.map(([depth, s]) => ({ depth, score: s, type: 'cp' })) });
const pgnFrom = (fen, sans) => {
    const c = new Chess(fen);
    sans.forEach(s => c.move(s));
    return c.pgn();
};
const review = pgn => MoveEvaluator.analyzeGame({ pgn }, null, SETTINGS);
const labels = moves => moves.map(m => m.classification.type);
const best = m => (m.lines || []).find(l => l.id === 1);

let cuts = 0, blackFirst = 0;
for (const g of data.games) {
    const sans = g.sans.split(' ');
    const c = new Chess(), fens = [c.fen()];
    sans.forEach((san, i) => {
        c.move(san); fens.push(c.fen());
        evalCache.set(cacheKey(c.fen(), { ...SETTINGS, depth: 14, online: onlineEval.enabled }), g.lines[i].map(toLine), 'Stockfish');
    });
    // a position after mate has no lines: keep the test off the engine
    const end = best({ lines: g.lines[sans.length - 1].map(toLine) }) ? sans.length : sans.length - 1;
    const whole = await review(pgnFrom(undefined, sans.slice(0, end)));
    const outOfBook = labels(whole.moves).findIndex(t => t !== 'theory');
    for (const cut of [outOfBook, outOfBook + 1]) {
        if (cut < 1 || cut + 4 > end) continue;
        const name = `${g.sans.slice(0, 30)}... cut at ply ${cut}`;
        const pgn = pgnFrom(fens[cut], sans.slice(cut, end));
        const part = await review(pgn);
        cuts++;
        const white = moveAt(fens[cut]).white;
        if (!white) blackFirst++;

        assert.deepEqual(labels(part.moves), labels(whole.moves).slice(cut), `labels, ${name}`);
        const strip = p => ({ ...p, ply: 0 });
        assert.deepEqual(part.facts.plies.map(strip).slice(1), whole.facts.plies.slice(cut + 1).map(strip), `facts, ${name}`);
        const wins = [whole.moves[cut - 1], ...whole.moves.slice(cut)].map(m => whiteWinPercent(best(m)));
        const acc = accuracyFromWinPercents(wins, ACCURACY_DECAY, white);
        assert.deepEqual([part.white.accuracy, part.black.accuracy], [acc.white, acc.black], `accuracy, ${name}`);
        assert.equal(part.facts.opening.name, null, 'no opening name for a set-up position');

        // move numbers and sides on screen and in the coach's dossier
        const tree = new MoveTree(), full = new MoveTree();
        tree.buildFromPGN(pgn); full.buildFromPGN(pgnFrom(undefined, sans.slice(0, end)));
        assert.deepEqual(tree.mainline.slice(1).map(n => n.moveNumber), full.mainline.slice(cut + 1).map(n => n.moveNumber), `numbers, ${name}`);
        MoveEvaluator.applyClassificationsToMoveTree(tree, part.moves);
        MoveEvaluator.applyClassificationsToMoveTree(full, whole.moves);
        assert.ok(tree.mainline.slice(1).every(n => n.classification), `every move has its label, ${name}`);
        const where = (t, from) => KeyMoments.path(t).filter(k => k.index > from).map(k => [k.moveNo, k.side, k.san]);
        assert.deepEqual(where(tree, 0), where(full, cut), `key moments, ${name}`);
        const d = buildDossier({ pgn, facts: part.facts, engineLabel: 'Stockfish 17 Lite', depth: 14 });
        assert.deepEqual(validateDossier(d), []);
        const wholeSwings = buildDossier({ pgn: '', facts: whole.facts, engineLabel: 'x', depth: 14 }).swings.filter(s => s.ply > cut);
        assert.deepEqual(d.swings.map(s => [s.move_number, s.side, s.move_san]), wholeSwings.map(s => [s.move_number, s.side, s.move_san]), `swings, ${name}`);
        const md = dossierToMarkdown(d), first = moveAt(fens[cut]);
        assert.ok(md.includes(`\n${first.number}${first.white ? '.' : '...'} ${sans[cut]} (`), `move list starts at ${first.number}, ${name}`);
        assert.ok(md.includes(`ply 1 = ${white ? 'White' : 'Black'}'s first move`));
    }
}
assert.ok(cuts >= 60 && blackFirst >= 25, `${cuts} cuts, ${blackFirst} with Black first`);

// the same chess.js object reads a normal game after a set-up one (it used to keep the set-up position)
const chess = new Chess(), tree = new MoveTree();
tree.buildFromPGN('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 7"]\n\n7... Kd7 8. Kd2 *', chess);
assert.ok(!isNormalStart(tree.mainline[0].fen));
assert.deepEqual(tree.mainline.slice(1).map(n => n.moveNumber), [7.5, 8]);
tree.buildFromPGN('1. e4 e5 *', chess);
assert.ok(isNormalStart(tree.mainline[0].fen));
assert.deepEqual(tree.mainline.slice(1).map(n => n.san), ['e4', 'e5']);
console.log(`set-up position tests passed (${cuts} cut games, ${blackFirst} with Black to move first)`);
