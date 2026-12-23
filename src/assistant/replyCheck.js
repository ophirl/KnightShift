// Grades one coach reply the way the owner judges it: short, on point, plain chess talk in one even
// manner, nothing preachy, and every move it names drawn on the board (and nothing drawn that it
// does not name). Pure functions, no browser APIs: used by the unit tests on saved replies, by the
// live coach tests (tests/coach/run.py) and by the offline prompt rounds (tests/coach/grade.mjs).
import { parseCommands } from '../commands/parser.js';
import { replyWordLimit, namedSquares, blockSquares, BOARD_SENTENCE_WORDS } from './prompt.js';

export const TARGET_WORDS = 45;     // the prompt asks for about 40; more than this is a fail
export const MAX_SENTENCES = 4;     // the prompt asks for three

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
    'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth',
    'nineteenth', 'twentieth'];

// Each rule: a name the owner would recognise, and the patterns that break it.
const STYLE = [
    ['engine talk', [
        /\b(the )?engines?\b/i, /\bstockfish\b/i, /\bevaluat(e|es|ed|ion|ions)\b/i, /\bevals?\b/i, /\bcentipawns?\b/i,
        /\bdepth\b/i, /\bmeasured\b/i, /\b(by )?the numbers\b/i, /\bthe data\b/i, /\bdossier\b/i, /\bswing list\b/i,
        /\b(cost|costs|costing|lost|loses|losing|worth|swing of|dropped)\s+(you\s+)?(about\s+|around\s+|roughly\s+)?\d+(\.\d+)?\s+pawns?\b/i,
        /(^|\s)[+-]\d+\.\d+\b/, /\b\d+\.\d+\s+pawns?\b/i, /\btop line\b/i, /\bengine line\b/i,
        // a score said in words (transcripts 2026-12-19T1308 and T1721)
        /\bpawns?(?:'s)?\s+(?:of|in)\s+(?:your\s+|the\s+|his\s+|her\s+|white's\s+|black's\s+)?(?:advantage|value|lead|edge)\b/i,
        /\b(?:swing|cost|costs|worth|ahead|behind|lead)\b[^.?!]{0,30}\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+|a|half a)(?: and a half)?\s+pawns?\b(?! up| down| more| less| ahead)/i,
        // "lost a pawn" is material; "lost about four pawns" or "gave back two and a half pawns" is a score
        /\b(?:lost|gave (?:up|back))\s+(?:about|around|roughly|nearly|almost|over|more than)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+|a|half a)(?: and a half)?\s+pawns?\b/i,
        /\b(?:lost|gave (?:up|back))\b[^.?!]{0,30}\b(?:and a half|half a)\s+pawns?\b/i]],
    ['preachy', [
        /\balways\b/i, /\bremember to\b/i, /\bmake sure (to|you)\b/i, /\bask yourself\b/i, /\bthe lesson\b/i,
        /\bbefore (any|every|each) (move|capture|check)\b/i, /\bblunder[- ]check\b/i, /\bhabit\b/i, /\bthinking routine\b/i,
        /\byou (should|must) (always|never)\b/i, /\bkey takeaway\b/i]],
    ['hedging or thinking aloud', [
        /\bI think\b/i, /\bI'?m not sure\b/i, /\bI am not sure\b/i, /\bI haven'?t checked\b/i, /\blet me check\b/i,
        /\bI took\b.{0,60}\bto mean\b/i, /\bif so\b/i, /\bI believe\b/i, /\bI guess\b/i, /\bit seems\b/i,
        /\bI'?ll (mark|draw|show)\b.{0,30}\bnow\b/i,
        // reporting the checking itself (transcript 2026-12-22: "the other tries I checked", "I found")
        /\bI(?:'ve| have)? (?:checked|found|tried|looked at|ran)\b/i, /\b(?:the )?other tries\b/i]],
    ['apology or filler', [
        /\bsorry\b/i, /\bapologi[sz]e\b/i, /\b(great|good) question\b/i, /\babsolutely\b/i, /\bcertainly\b/i,
        /\bhere'?s the (summary|thing)\b/i, /\bthat was confusing\b/i, /!/]],
    ['formatting', [/[*#`_]{1,}\w/, /^\s*[-•]\s/m, /\bFEN\b/]],
];

const words = t => (String(t).trim().match(/\S+/g) || []).length;

/** Sentences, keeping "26." / "26..." with the move after them. */
export function sentencesOf(text) {
    const out = []; let carry = '';
    for (const piece of String(text).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/)) {
        const s = carry + piece;
        if (/(^|\s)\d+\.{1,3}$/.test(s)) { carry = s + ' '; continue; }
        carry = ''; if (s.trim()) out.push(s.trim());
    }
    if (carry.trim()) out.push(carry.trim());
    return out;
}

/** Move numbers of game moves named in the text ("26... Rxd4", "move 18", "Black's ninth move"). */
function moveNumbers(text) {
    const nums = new Set();
    for (const m of text.matchAll(/\b(\d{1,3})\s*\.{1,3}\s*(?=[KQRBNO]|[a-h]x?[a-h]?[1-8])/g)) nums.add(+m[1]);
    for (const m of text.matchAll(/\bmove\s+(\d{1,3})\b/gi)) nums.add(+m[1]);
    for (const m of text.matchAll(new RegExp(`\\b(${ORDINALS.join('|')})\\s+move\\b`, 'gi'))) nums.add(ORDINALS.indexOf(m[1].toLowerCase()) + 1);
    for (const m of text.matchAll(/\b(\d{1,3})(st|nd|rd|th)\s+move\b/gi)) nums.add(+m[1]);
    return [...nums];
}

/** Tone, length and focus problems. Returns [{ rule, detail }]; empty means it passes. */
export function styleIssues(text) {
    const t = String(text || '').trim();
    const issues = [];
    if (!t) return [{ rule: 'no reply', detail: 'empty' }];
    const n = words(t);
    const limit = replyWordLimit(t) > TARGET_WORDS ? replyWordLimit(t) : TARGET_WORDS;   // a line of moves may run longer
    if (n > limit) issues.push({ rule: 'too long', detail: `${n} words (target about ${limit === TARGET_WORDS ? 40 : limit})` });
    const sents = sentencesOf(t);
    if (sents.length > MAX_SENTENCES) issues.push({ rule: 'too long', detail: `${sents.length} sentences (target three)` });
    if (t.split(/\n\s*\n/).length > 1) issues.push({ rule: 'too long', detail: 'more than one paragraph' });
    if ((t.match(/\?/g) || []).length > 1) issues.push({ rule: 'off point', detail: 'more than one question or offer' });
    // an offer to show another move says what happened there (transcript 2026-12-19T1721)
    const bare = t.match(/\bwant to see (?:it|move \d+|move \w+)(?: next)?\s*\?/i);
    if (bare) issues.push({ rule: 'off point', detail: `bare offer "${bare[0]}" (say what happens there)` });
    for (const [rule, pats] of STYLE) {
        for (const p of pats) {
            const m = t.match(p);
            if (m) { issues.push({ rule, detail: `"${m[0].trim()}"` }); break; }
        }
    }
    // One game move per reply. Its punishing reply (the next move number) is part of it, and a closing
    // question may name one more move to look at next.
    const last = sents.length && /\?\s*$/.test(sents[sents.length - 1]) ? sents[sents.length - 1] : '';
    const body = last ? t.slice(0, t.lastIndexOf(last)) : t;
    const nums = moveNumbers(body).sort((a, b) => a - b);
    if (nums.length > 2 || (nums.length === 2 && nums[1] - nums[0] > 1)) {
        issues.push({ rule: 'off point', detail: `talks about several game moves (${nums.join(', ')})` });
    }
    return issues;
}

const PIECE = '(?:knight|bishop|rook|queen|king|pawn)';
const SQ = '([a-h][1-8])';

/** Destination squares of the moves the text names (spoken or written), outside a closing question. */
export function mentionedMoves(text) {
    const sents = sentencesOf(text);
    const body = sents.filter((s, i) => !(i === sents.length - 1 && /\?\s*$/.test(s))).join(' ');
    const dests = new Set();
    const spoken = new RegExp(`\\b${PIECE}(?:\\s+(?:on|from)\\s+[a-h][1-8])?\\s+(?:to|takes(?:\\s+on)?|captures(?:\\s+on)?|goes to|moves to|recaptures on|lands on)\\s+${SQ}`, 'gi');
    for (const m of body.matchAll(spoken)) dests.add(m[1].toLowerCase());
    for (const m of body.matchAll(/\b([a-h])\s+(?:pawn\s+)?takes(?:\s+on)?\s+([a-h][1-8])/gi)) dests.add(m[2].toLowerCase());
    for (const m of body.matchAll(/(?:^|[\s(])(?:\d+\.{1,3}\s*)?([KQRBN][a-h]?[1-8]?x?([a-h][1-8])|[a-h]x([a-h][1-8]))(?:=[QRBN])?[+#]?(?=[\s,.;:!?)]|$)/g)) dests.add((m[2] || m[3]).toLowerCase());
    for (const m of body.matchAll(/\b\d+\.{1,3}\s*([a-h][1-8])\b/g)) dests.add(m[1].toLowerCase());
    // "castles long" is a move; "a king that hasn't castled" is a state (live test 2026-12-19)
    if (/\bcastles\b|\bcastling (?:long|short|queenside|kingside)\b|\bO-O\b/i.test(body)) dests.add('castle');
    return [...dests];
}

const sanDest = san => {
    if (/^O-O(-O)?/.test(san)) return 'castle';
    const m = String(san).replace(/[+#!?]+$/, '').replace(/=[QRBN]$/i, '').match(/([a-h][1-8])$/);
    return m ? m[1] : null;
};

/** Squares the commands put on the board: arrow ends, variation and play moves, the shown move. */
export function drawnMoves(commandsText) {
    const { commands, errors } = parseCommands(commandsText || '');
    const dests = new Set(), colours = new Set(), arrowDests = new Set();
    let shown = false;
    for (const c of commands) {
        if (c.cmd === 'arrows') for (const a of c.arrows || []) { const to = (a.to || a.uci?.slice(2, 4) || '').toLowerCase(); if (to) { dests.add(to); arrowDests.add(to); } colours.add(a.color || 'gold'); }
        // a played line must be named move by move for its first three moves; later moves may be
        // summed up in words ("and the knight keeps checking"), the board steps through them as it talks
        if (c.cmd === 'variation' || c.cmd === 'play') { (c.moves || []).forEach((s, i) => { const d = sanDest(s); if (d) { dests.add(d); if (c.cmd === 'variation' || i < 3) arrowDests.add(d); } }); colours.add(c.color || 'gold'); }
        if (c.cmd === 'compare') for (const s of [c.played, c.better].filter(Boolean)) { const d = sanDest(s); if (d) { dests.add(d); arrowDests.add(d); } colours.add(c.better ? 'red' : 'blue'); if (c.better) colours.add('blue'); }
        // "show before 11. Qe4" sets up the position of that move, so "instead of queen to e4" is in step
        if (c.cmd === 'show') { shown = true; const d = c.move?.san ? sanDest(c.move.san) : null; if (d) dests.add(d); }
        if (c.cmd === 'highlight') for (const s of c.squares || []) dests.add(String(s).toLowerCase());
    }
    return { dests, arrowDests, colours, shown, errors: errors || [], count: commands.length };
}

/** Text and board out of step. Returns [{ rule, detail }]. */
export function boardSyncIssues(text, commandsText) {
    const issues = [];
    const said = mentionedMoves(text);
    const drawn = drawnMoves(commandsText);
    if (drawn.errors.length) issues.push({ rule: 'board', detail: `command rejected: ${drawn.errors.map(e => e.message || e).join('; ')}` });
    if (said.length && !drawn.count) issues.push({ rule: 'board', detail: `names a move (${said.join(', ')}) but shows nothing` });
    for (const d of said) if (drawn.count && !drawn.dests.has(d)) issues.push({ rule: 'board', detail: `names a move to ${d} that is not drawn` });
    const saidSet = new Set(said);
    for (const d of drawn.arrowDests) if (!saidSet.has(d) && !new RegExp(`\\b${d}\\b`, 'i').test(text)) issues.push({ rule: 'board', detail: `draws a move to ${d} it never mentions` });
    for (const c of ['red', 'blue']) if (new RegExp(`\\b${c} arrow`, 'i').test(text) && !drawn.colours.has(c)) issues.push({ rule: 'board', detail: `talks about a ${c} arrow that is not drawn` });
    return issues;
}

/** Everything at once: the reply text (without its viewer block) and the block's commands. */
export function gradeReply(text, commandsText = '') {
    let style = styleIssues(text);
    // the app keeps one more sentence past the limit when it names a move the board shows (limitReply)
    const sents = sentencesOf(text), last = sents[sents.length - 1] || '';
    const before = words(sents.slice(0, -1).join(' '));
    const board = blockSquares(commandsText);
    if (sents.length > 1 && before <= Math.max(TARGET_WORDS, replyWordLimit(text)) && words(text) <= Math.max(TARGET_WORDS, replyWordLimit(text)) + BOARD_SENTENCE_WORDS && [...namedSquares(last)].some(q => board.has(q)))
        style = style.filter(i => !(i.rule === 'too long' && /words/.test(i.detail)));
    return [...style, ...boardSyncIssues(text, commandsText)];
}
