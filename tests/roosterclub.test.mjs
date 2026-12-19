// Run with: node tests/roosterclub.test.mjs
import assert from 'node:assert/strict';
import { isEmptyClock, graphHomeFor } from '../src/components/board/RoosterClub.js';

// A game without clock times shows "--:--": that clock is hidden
assert.equal(isEmptyClock('--:--'), true);
assert.equal(isEmptyClock(' -:-- '), true);
assert.equal(isEmptyClock(''), true);
assert.equal(isEmptyClock('3:05'), false);
assert.equal(isEmptyClock('0:09.4'), false);

// The evaluation graph sits under the board on the phone's Review tab, else on the Report tab
assert.equal(graphHomeFor('coach', true), 'board');
assert.equal(graphHomeFor(undefined, true), 'board');
assert.equal(graphHomeFor('summary', true), 'report');
assert.equal(graphHomeFor('games', true), 'report');
assert.equal(graphHomeFor('coach', false), 'report', 'wide screens keep the graph on the Report tab');
console.log('rooster club tests passed');
