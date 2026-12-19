// Run with: node tests/keys.test.mjs
import assert from 'node:assert/strict';
import { isTypingTarget } from '../src/utils/keys.js';

// Typing a username with an "f" used to flip the board, and arrow keys in a field stepped the game
assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'text' }), true);
assert.equal(isTypingTarget({ tagName: 'input' }), true, 'an input with no type is a text field');
assert.equal(isTypingTarget({ tagName: 'TEXTAREA' }), true);
assert.equal(isTypingTarget({ tagName: 'SELECT' }), true);
assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
// Not typing: the page, buttons, switches
assert.equal(isTypingTarget({ tagName: 'BODY' }), false);
assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);
assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
assert.equal(isTypingTarget(null), false);
console.log('keys tests passed');
