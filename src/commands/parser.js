// Viewer command language: turns text into a list of plain command objects.
// Pure text processing (no DOM, no board), so it can be tested anywhere and
// reused unchanged when an in-app assistant produces commands later.
//
// Vocabulary (one command per line, or separated by ";"):
//   show <ply>                      jump to ply N on the main line (0 = start)
//   show 10. e6                     position after that game move (10... for Black)
//   show before 10. e6              position that move was played from
//   show fen <fen>                  display an arbitrary position
//   arrows <from><to>[,<from><to>]  e.g. arrows d4f5,e4e5
//                                   optional colour: arrows d4f5:blue,e4e5:red
//   highlight <sq>[,<sq>...]        e.g. highlight e4,d5
//   ghost <sq><piece>[,...]         translucent piece: letter = FEN style,
//                                   UPPERCASE white, lowercase black, e.g. ghost f5N
//   variation [red|blue] <moves>    draw SAN moves from the current position as
//                                   arrows, e.g. variation blue 12. Nf3 d5 13. c4
//   compare <played> [<better>]     the move played (red) and a better one (blue), both
//                                   named in SAN and drawn from the position the played
//                                   move was made from, e.g. compare 3... Bg4 3... Nf6;
//                                   a numbered game move is shown first if it isn't already
//   play <moves>                    step through the moves on the board, one every
//                                   ~1.5 s, starting from the shown position
//   clear                           remove arrows, highlights and ghosts
//
// If the text contains ``` fences, only the lines inside the fences are read,
// so a whole AI reply can be pasted. Blank lines and lines starting with # or //
// are ignored.

import { validateFen } from '../../libs/chess.js';

const SQ = '[a-h][1-8]';
const ARROW_RE = new RegExp(`^(${SQ})[-:>]?(${SQ})$`, 'i');
const SQUARE_RE = new RegExp(`^${SQ}$`, 'i');
// [before] <move number> "." (White) or "..." (Black) <move>
const MOVE_RE = /^(before\s+)?(\d+)\s*(\.\.\.|\u2026|\.)\s*([A-Za-z][A-Za-z0-9=+#!?-]*)$/i;
const GHOST_RE = new RegExp(`^(${SQ})([KQRBNPkqrbnp])$`);

/** Lines to read, as { line, text } (line numbers are 1-based, for error messages). */
function candidateLines(input) {
    const rows = String(input).replace(/\r/g, '').split('\n');
    const hasFence = rows.some(r => /^\s*```/.test(r));
    const out = [];
    let inside = false;
    rows.forEach((row, i) => {
        if (/^\s*```/.test(row)) { inside = !inside; return; }
        if (hasFence && !inside) return;
        row.split(';').forEach(part => out.push({ line: i + 1, text: part }));
    });
    return out;
}

function clean(text) {
    return text
        .replace(/^[\s>*\-`]+/, '')   // quote / bullet / backtick prefixes
        .replace(/[\s`]+$/, '')
        .trim();
}

function splitList(s) {
    return s.split(/[,\s]+/).map(t => t.trim()).filter(Boolean);
}

/** Normalises a FEN with missing trailing fields; returns null if unusable. */
export function normalizeFen(raw) {
    const parts = raw.trim().split(/\s+/);
    if (parts.length === 1) parts.push('w', '-', '-', '0', '1');
    else if (parts.length === 2) parts.push('-', '-', '0', '1');
    else if (parts.length === 3) parts.push('-', '0', '1');
    else if (parts.length === 4) parts.push('0', '1');
    else if (parts.length === 5) parts.push('1');
    const fen = parts.slice(0, 6).join(' ');
    const v = validateFen(fen);
    return v.ok ? fen : null;
}

/** Strips PGN decoration from a snippet and returns bare SAN tokens. */
export function snippetToSan(snippet) {
    return snippet
        .replace(/\{[^}]*\}/g, ' ')              // {comments}
        .replace(/\$\d+/g, ' ')                  // $NAGs
        .replace(/\d+\s*\.(\.\.)?/g, ' ')        // move numbers: 12.  12...
        .replace(/(^|\s)(1-0|0-1|1\/2-1\/2|\*)(?=\s|$)/g, ' ')
        .split(/\s+/)
        .map(t => t.replace(/[!?]+$/, ''))       // annotation marks Nf3!?
        .filter(Boolean);
}

/**
 * @param {string} input
 * @returns {{commands: Object[], errors: {line:number, text:string, message:string}[]}}
 */
export function parseCommands(input) {
    const commands = [];
    const errors = [];
    for (const { line, text: rawText } of candidateLines(input || '')) {
        const text = clean(rawText);
        if (!text || text.startsWith('#') || text.startsWith('//')) continue;
        const m = /^(\S+)\s*(.*)$/.exec(text);
        const word = m[1].toLowerCase();
        const rest = m[2].trim();
        const fail = message => errors.push({ line, text, message });

        switch (word) {
            case 'show': {
                const f = /^fen\s+(.+)$/i.exec(rest);
                if (f) {
                    const fen = normalizeFen(f[1]);
                    if (!fen) fail('not a valid FEN');
                    else commands.push({ cmd: 'show_fen', fen, line, text });
                } else if (MOVE_RE.test(rest)) {
                    const [, before, n, dots, san] = MOVE_RE.exec(rest);
                    commands.push({ cmd: 'show', move: { n: Number(n), black: dots !== '.', san, before: !!before }, line, text });
                } else if (/^\d+$/.test(rest)) {
                    commands.push({ cmd: 'show', ply: parseInt(rest, 10), line, text });
                } else {
                    fail('use "show 10. e6", "show before 10. e6" or "show fen <fen>"');
                }
                break;
            }
            case 'arrows': case 'arrow': {
                const toks = splitList(rest);
                const arrows = [];
                let bad = null;
                for (const t of toks) {
                    const [pair, color] = t.split(/[/=]|:(?=(?:red|blue)$)/i);
                    const a = ARROW_RE.exec(pair);
                    if (!a || a[1].toLowerCase() === a[2].toLowerCase()) { bad = t; break; }
                    if (color && !/^(red|blue)$/i.test(color)) { bad = t; break; }
                    arrows.push({ from: a[1].toLowerCase(), to: a[2].toLowerCase(), ...(color ? { color: color.toLowerCase() } : {}) });
                }
                if (!toks.length) fail('no arrows given, e.g. arrows d4f5,e4e5');
                else if (bad) fail(`"${bad}" is not an arrow like d4f5`);
                else commands.push({ cmd: 'arrows', arrows, line, text });
                break;
            }
            case 'highlight': case 'highlights': {
                const toks = splitList(rest);
                const bad = toks.find(t => !SQUARE_RE.test(t));
                if (!toks.length) fail('no squares given, e.g. highlight e4,d5');
                else if (bad) fail(`"${bad}" is not a square like e4`);
                else commands.push({ cmd: 'highlight', squares: toks.map(t => t.toLowerCase()), line, text });
                break;
            }
            case 'ghost': case 'ghosts': {
                const toks = splitList(rest);
                const ghosts = [];
                let bad = null;
                for (const t of toks) {
                    const g = GHOST_RE.exec(t);
                    if (!g) { bad = t; break; }
                    ghosts.push({
                        square: g[1].toLowerCase(),
                        color: g[2] === g[2].toUpperCase() ? 'w' : 'b',
                        type: g[2].toLowerCase(),
                    });
                }
                if (!toks.length) fail('no ghost given, e.g. ghost f5N');
                else if (bad) fail(`"${bad}" is not a ghost like f5N (white knight) or c6n (black knight)`);
                else commands.push({ cmd: 'ghost', ghosts, line, text });
                break;
            }
            case 'variation': {
                if (/[()]/.test(rest)) { fail('nested variations in parentheses are not supported'); break; }
                const c = /^(red|blue)\s+/i.exec(rest);
                const moves = snippetToSan(c ? rest.slice(c[0].length) : rest);
                if (!moves.length) fail('no moves given, e.g. variation Nf3 d5 c4');
                else commands.push({ cmd: 'variation', moves, ...(c ? { color: c[1].toLowerCase() } : {}), line, text });
                break;
            }
            case 'compare': {
                // names the moves instead of squares, so the coach can't draw an arrow from the wrong square
                // (live coach test 2026-12-19: "arrows g8g4" for Bg4)
                const moves = snippetToSan(rest.replace(/\b(red|blue)\b/gi, ' '));
                if (!moves.length || moves.length > 2) fail('use "compare <move played> <better move>", e.g. compare 3... Bg4 3... Nf6');
                else {
                    // "compare 11. Bg5 ..." names a game move: the app goes to it first (live test 2026-12-19:
                    // compare of a move two plies back from the shown position was rejected)
                    const ref = /^\s*(\d+)\s*(\.\.\.|\.)\s*(\S+)/.exec(rest.replace(/\b(red|blue)\b/gi, ' '));
                    commands.push({ cmd: 'compare', played: moves[0], ...(moves[1] ? { better: moves[1] } : {}),
                        ...(ref ? { playedRef: { n: Number(ref[1]), black: ref[2] !== '.', san: ref[3] } } : {}), line, text });
                }
                break;
            }
            case 'play': {
                if (/[()]/.test(rest)) { fail('nested variations in parentheses are not supported'); break; }
                const moves = snippetToSan(rest);
                if (!moves.length) fail('no moves given, e.g. play Nf3 d5 c4');
                else commands.push({ cmd: 'play', moves, line, text });
                break;
            }
            case 'clear':
                commands.push({ cmd: 'clear', line, text });
                break;
            default:
                fail(`unknown command "${m[1]}"`);
        }
    }
    return { commands, errors };
}
