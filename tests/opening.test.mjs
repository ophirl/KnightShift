// Run with: node tests/opening.test.mjs
import assert from 'node:assert/strict';
import { openingBook, canonicalSans } from '../src/analysis/openingBook.js';

let r = openingBook(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
assert.match(r.name, /Ruy Lopez/);
assert.equal(r.left_book_at, null);
assert.deepEqual(r.book_next_moves, ['Bxc6', 'Ba4']);

// the game left the listed lines at 3...Bf5 (ply 6)
r = openingBook(['d4', 'd5', 'Nc3', 'Nf6', 'Bf4', 'Bf5', 'e3', 'a6']);
assert.equal(r.in_book_through_ply, 5);
assert.deepEqual(r.left_book_at, { ply: 6, move: '3... Bf5' });
assert.deepEqual(r.book_next_moves, ['e6', 'g6']);
assert.match(r.name, /Rapport-Jobava/);

// canonical SANs from text with move numbers; errors name the move
assert.deepEqual(canonicalSans('1. e4 e5 2. Nf3').sans, ['e4', 'e5', 'Nf3']);
assert.match(canonicalSans('1. e4 e9').error, /e9/);
assert.deepEqual(openingBook([]).left_book_at, null);
console.log('opening tests passed');
