// Opening book lookup over the bundled ECO line tree (src/data/openings.js): the opening's name, how long
// the game stayed on a listed line, and which moves the book lists next. No statistics: the tree holds
// named lines only, so a move missing from it is "not listed", not necessarily a mistake.
import { Chess } from '../../libs/chess.js';
import { chessOpeningTree } from '../data/openings.js';

const MAX_LISTED = 8;

/** Plays `moves` (SAN, with or without move numbers) from the start and returns the canonical SAN list, or an error. */
export function canonicalSans(moves) {
    const chess = new Chess();
    const out = [];
    const toks = String(moves || '').replace(/\d+\s*\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean);
    for (const san of toks) {
        let m = null;
        try { m = chess.move(san); } catch { m = null; }
        if (!m) return { error: `Illegal or unreadable move "${san}" after ${out.join(' ') || 'the starting position'}.` };
        out.push(m.san);
    }
    return { sans: out };
}

const label = (sans, i) => `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'} ${sans[i]}`;

/**
 * sans: the moves from the starting position. Returns
 * { name, eco, named_through_ply, in_book_through_ply, left_book_at, book_next_moves, game_length_plies }.
 */
export function openingBook(sans, tree = chessOpeningTree) {
    let node = tree, named = { name: null, eco: null, ply: 0 }, k = 0;
    for (const san of sans) {
        const next = node[san];
        if (!next || san === '_metadata') break;
        node = next; k++;
        if (node._metadata) named = { name: node._metadata.name, eco: node._metadata.eco, ply: k };
    }
    const options = Object.keys(node).filter(x => x !== '_metadata');
    const left = k < sans.length ? { ply: k + 1, move: label(sans, k) } : null;
    return {
        name: named.name, eco: named.eco, named_through_ply: named.ply,
        in_book_through_ply: k, game_length_plies: sans.length,
        left_book_at: left,
        book_next_moves: options.slice(0, MAX_LISTED),
        note: 'Book = bundled ECO line list (names only, no win rates). A move that is not listed is not necessarily a mistake; check it with evaluate_position.',
    };
}
