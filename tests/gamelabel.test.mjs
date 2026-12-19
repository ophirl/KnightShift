// Run with: node tests/gamelabel.test.mjs
import assert from 'node:assert/strict';
import { gameLabel, resultWord, timeWord } from '../src/components/games/gameLabel.js';

assert.equal(gameLabel('win', 'GM_dmitrij', 3157, 'blitz'), 'Won against GM_dmitrij (3157), Blitz');
assert.equal(gameLabel('loss', 'caedrel99', '869', 'rapid'), 'Lost against caedrel99 (869), Rapid');
assert.equal(gameLabel('draw', 'wonderfultime', 3262, 'bullet'), 'Draw with wonderfultime (3262), Bullet');
assert.equal(gameLabel('weird', '', '', undefined), 'Game against unknown player, Other time control');
assert.equal(resultWord('win'), 'Won');
assert.equal(timeWord('daily'), 'Daily');
console.log('game label tests passed');
