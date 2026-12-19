// Run with: node tests/progresslabel.test.mjs
import assert from 'node:assert/strict';
import { progressLabel } from '../src/components/report/SidebarOverlay.js';

// The thin analysis line at the top now says how far it is (the old "% complete" text had no place in the page)
assert.equal(progressLabel(0), '0%');
assert.equal(progressLabel(39.6), '40%');
assert.equal(progressLabel(140), '100%');
assert.equal(progressLabel(-3), '0%');
assert.equal(progressLabel(undefined), '');
console.log('progress label tests passed');
