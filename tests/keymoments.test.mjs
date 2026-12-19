// Run with: node tests/keymoments.test.mjs
import assert from 'node:assert/strict';
import { KeyMoments } from '../src/components/moves/KeyMoments.js';

// A small move tree: root, then moves with stored classifications
const mainline = [
    { id: 'root' },
    { id: 'a', classification: 'best' },
    { id: 'b', classification: 'mistake' },
    { id: 'c', classification: 'good' },
    { id: 'd', classification: 'blunder' },
    { id: 'e', classification: 'brilliant' },
];
const tree = { mainline, currentNode: mainline[0], getNodeIndex: n => mainline.indexOf(n) };

assert.deepEqual(KeyMoments.list(tree).map(n => n.id), ['b', 'd', 'e']);
assert.equal(KeyMoments.next(tree).id, 'b');
tree.currentNode = mainline[2];
assert.equal(KeyMoments.next(tree).id, 'd', 'next after the current move');
tree.currentNode = mainline[5];
assert.equal(KeyMoments.next(tree).id, 'b', 'wraps to the first');
assert.equal(KeyMoments.next({ mainline: [{ id: 'root' }], currentNode: null, getNodeIndex: () => 0 }), null);

assert.equal(KeyMoments.summaryLabel(3), 'Next key moment (3 in this game)');
assert.equal(KeyMoments.summaryLabel(1), 'Go to the key moment');
console.log('key moments tests passed');
