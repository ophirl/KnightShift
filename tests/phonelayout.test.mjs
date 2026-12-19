// Run with: node tests/phonelayout.test.mjs
import assert from 'node:assert/strict';
import { boardFit, panelUpFor, MIN_BOARD_SHARE } from '../src/components/board/PhoneLayout.js';

// 412x915 phone in full screen: plenty of room, the board stays full width (CSS caps it at 100vw - 16px)
assert.ok(boardFit({ viewportHeight: 915, viewportWidth: 412, boardTop: 260, below: 30, bottomBars: 136 }) >= 396);
// 360x640: the move buttons used to cover the bottom rows; now the board shrinks to what fits
const small = boardFit({ viewportHeight: 640, viewportWidth: 360, boardTop: 230, below: 30, bottomBars: 136 });
assert.equal(small, 640 - 136 - 230 - 30 - 6);
assert.ok(230 + small + 30 <= 640 - 136, 'board and its player bar end above the move buttons');
// never a postage stamp: at least 60% of the screen width
assert.equal(boardFit({ viewportHeight: 500, viewportWidth: 360, boardTop: 260, below: 30, bottomBars: 136 }), Math.round(360 * MIN_BOARD_SHARE));

// The panel goes up on every phone tab except the Coach, and never on wider screens
assert.equal(panelUpFor('coach', true), false);
for (const t of ['summary', 'games', 'settings']) assert.equal(panelUpFor(t, true), true);
assert.equal(panelUpFor('games', false), false);
assert.equal(panelUpFor(undefined, true), false);
console.log('phone layout tests passed');
