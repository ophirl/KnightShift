// Builds exactly what the coach is sent for one question, without a browser or an API key:
// the system prompt (rules + dossier) and the user message (board line, engine lines, question).
// Used to try prompt changes offline and to grade replies with tests/coach/grade.mjs.
//
//   node tools/coach-fixture.mjs GAME.pgn [user_side] > fixture.json      analyse once (slow: the real engine)
//   node tools/coach-fixture.mjs --ask fixture.json PLY "question"         print system + user message as JSON
import { readFileSync } from 'node:fs';

const [, , a1, a2, a3, a4] = process.argv;

if (a1 === '--ask') {
    const fx = JSON.parse(readFileSync(a2, 'utf8'));
    const { buildSystem, userMessage } = await import('../src/assistant/prompt.js');
    const { dossierToMarkdown, buildDossier } = await import('../src/analysis/dossier.js');
    const { engineLinesText } = await import('../src/assistant/engineLines.js');
    const ply = Number(a3);
    const d = buildDossier({ pgn: fx.pgn, facts: fx.facts, engineLabel: fx.engineLabel, depth: fx.depth, userSide: fx.userSide, generatedAt: '2026-12-18T00:00:00Z' });
    const p = fx.facts.plies[ply];
    const system = buildSystem(dossierToMarkdown(d, { verbose: true }), '', false).map(b => b.text).join('\n\n');
    const user = userMessage(a4, { ply, san: p.move_san, fen: p.fen }, engineLinesText(p.fen, fx.lines[ply])).content;
    console.log(JSON.stringify({ system, user }, null, 1));
} else {
    const { installBrowserShims, killAllEngines } = await import('../tests/helpers/nodeWorker.mjs');
    installBrowserShims();
    const { MoveEvaluator } = await import('../src/evaluation/MoveEvaluator.js');
    const pgn = readFileSync(a1, 'utf8');
    const settings = { engineDepth: 14, engineType: 'stockfish-17-lite' };
    const r = await MoveEvaluator.analyzeGame({ pgn, white: { elo: 'Unrated' }, black: { elo: 'Unrated' } }, null, settings);
    const lines = [MoveEvaluator.startPositionEvaluation?.lines || [], ...r.moves.map(m => m.lines || [])];
    console.log(JSON.stringify({ pgn, userSide: a2 || null, engineLabel: 'Stockfish 17 Lite', depth: 14, facts: r.facts, lines }));
    killAllEngines();
    process.exit(0);
}
