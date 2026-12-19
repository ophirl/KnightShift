// Run with: node tests/phonelayout.test.mjs
import assert from 'node:assert/strict';
import { boardFit, panelUpFor, MIN_BOARD_SHARE, tabletScale, TABLET_MAX_SCALE, TABLET_MIN_SCALE } from '../src/components/board/PhoneLayout.js';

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
// Upright tablet 768x950: the 80% board pushed the tab buttons under the move buttons; now it shrinks
const t = { viewportHeight: 950, viewportWidth: 768, boardTop: 215, after: 100, bottomBars: 66 };
const sc = tabletScale(t);
assert.ok(sc < TABLET_MAX_SCALE, 'board shrinks');
assert.ok(t.boardTop + (sc * 768) / 100 + t.after <= t.viewportHeight - t.bottomBars, 'tabs end above the move buttons');
// A tall tablet keeps the normal size, and a squeezed one never goes below the floor
assert.equal(tabletScale({ ...t, viewportHeight: 1366, viewportWidth: 1024 }), TABLET_MAX_SCALE);
assert.equal(tabletScale({ ...t, viewportHeight: 700 }), TABLET_MIN_SCALE);
assert.equal(tabletScale({ ...t, viewportWidth: 0 }), TABLET_MAX_SCALE);
console.log('phone layout tests passed');
