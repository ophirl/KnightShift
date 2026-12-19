// Re-runs KnightShift's engine on every game in tests/fixtures/chesscom-reviewed.json and rewrites its engine
// lines (Chess.com's accuracies, the moves and the bands stay as they are). Run it after changing the engine,
// its depth or how lines are read, then run node tests/chesscom-reviewed.test.mjs.
//   node tools/refresh-chesscom-fixture.mjs [depth]       (default 14, the app's default; takes a few minutes)
// To add games: append entries with band, ratings, result, chesscom.accuracy and sans (SAN moves joined by
// spaces, from a game Chess.com reviewed), give them lines: [], and run this script.
import fs from 'node:fs';
import { installBrowserShims, killAllEngines } from '../tests/helpers/nodeWorker.mjs';
installBrowserShims();
const { MoveEvaluator } = await import('../src/evaluation/MoveEvaluator.js');
const { Chess } = await import('../libs/chess.js');

const file = new URL('../tests/fixtures/chesscom-reviewed.json', import.meta.url);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const depth = Number(process.argv[2]) || 14;
const pack = l => [l.id, l.uciMove, l.score, l.type,
    (l.history || []).filter(h => h.type === 'cp').sort((a, b) => b.depth - a.depth).slice(0, 3).map(h => [h.depth, h.score])];

for (const [n, game] of data.games.entries()) {
    const c = new Chess();
    for (const san of game.sans.split(' ')) c.move(san);
    const history = c.history();
    c.reset();
    const moves = await MoveEvaluator.batchEvaluateMoves(c, history, () => {}, { engineDepth: depth, engineType: 'stockfish-17-lite', noCache: true });
    game.lines = moves.map(m => (m.lines || []).map(pack));
    console.log(`${n + 1}/${data.games.length} ${history.length} moves`);
}
fs.writeFileSync(file, JSON.stringify(data));
killAllEngines();
process.exit(0);
