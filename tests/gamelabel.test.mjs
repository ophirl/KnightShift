// Run with: node tests/gamelabel.test.mjs
import assert from 'node:assert/strict';
import { gameLabel, resultWord, timeWord, shortDate, gameMeta, moveCount } from '../src/components/games/gameLabel.js';

assert.equal(gameLabel('win', 'GM_dmitrij', 3157, 'blitz'), 'Won against GM_dmitrij (3157), Blitz');
assert.equal(gameLabel('loss', 'caedrel99', '869', 'rapid'), 'Lost against caedrel99 (869), Rapid');
assert.equal(gameLabel('draw', 'wonderfultime', 3262, 'bullet'), 'Draw with wonderfultime (3262), Bullet');
assert.equal(gameLabel('weird', '', '', undefined), 'Game against unknown player, Other time control');
assert.equal(gameLabel('win', 'B', 0, 'rapid'), 'Won against B, Rapid', 'a PGN without ratings has no "(0)"');
assert.equal(gameLabel('loss', 'B', '?', 'blitz'), 'Lost against B, Blitz');
assert.equal(resultWord('win'), 'Won');
assert.equal(timeWord('daily'), 'Daily');
// Row dates: games were listed with no date at all, so a game from today and one from March looked alike
const now = new Date(2026, 11, 19, 18, 0);
const sec = d => d.getTime() / 1000;
assert.equal(shortDate(sec(new Date(2026, 11, 19, 9, 30)), now), 'Today');
assert.equal(shortDate(sec(new Date(2026, 11, 18, 23, 59)), now), 'Yesterday');
assert.equal(shortDate(sec(new Date(2026, 11, 2, 12)), now), 'Dec 2');
assert.equal(shortDate(sec(new Date(2025, 2, 3, 12)), now), 'Mar 3, 2025');
for (const bad of [undefined, null, 0, 'x', -5]) assert.equal(shortDate(bad, now), '');
const pgn = '[White "A"]\n[TimeControl "600"]\n\n1. e4 {[%clk 0:09:59]} 1... e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
assert.equal(moveCount(pgn), 4);
assert.equal(moveCount('e4 e5 Nf3'), 2);
assert.equal(moveCount(undefined), 0);
assert.equal(gameMeta({ timeControl: 'rapid', time: 600000, isWhite: true, moves: 4, accuracy: '-' }), 'Rapid 10 min · White · 4 moves');
assert.equal(gameMeta({ timeControl: 'other', time: 0, isWhite: false, moves: 0, accuracy: '81.2' }), 'Black · 81.2%');
console.log('game label tests passed');
