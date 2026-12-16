// Layer 3: positional facts. Measured, never scored: every item can be re-derived
// by counting squares and pieces. (No library exists for this; Stockfish 17 gives
// no classical trace.) Definitions:
//  - outpost: a knight or bishop on the 4th-6th rank (own view) that is guarded by
//    a friendly pawn and that no enemy pawn can ever attack (no enemy pawn on an
//    adjacent file that is still behind that square).
//  - outpost_squares_open: empty squares meeting the same test.
//  - holes: squares on the 3rd-5th rank (own view), files b-g, that no friendly
//    pawn can ever guard and that an enemy piece currently attacks.
//  - rooks: on open file (no pawns) or semi-open file (no friendly pawns), on the 7th.
//  - bishop_pair, pawns_on_bishop_colour per bishop.
//  - center: number of attacks by each side on d4, e4, d5, e5; pawns standing there.
//  - space: squares on the enemy half that a friendly pawn attacks.
//  - least_active: the knight/bishop/rook with the fewest squares it can reach.
//  - development: knights/bishops still on their start squares; castled flag.
import { Chess } from '../../libs/chess.js';
import { modelBoard, attackersOf, VALUE } from './facts.js';

const FILES = 'abcdefgh';
const OTHER = { w: 'b', b: 'w' };
const NAMES = { n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king', p: 'pawn' };
const sq = (f, r) => FILES[f] + (r + 1);
const on = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
const KN = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const DI = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const OR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// rank relative to the side: 0 = own back rank
const rel = (c, r) => (c === 'w' ? r : 7 - r);

function reach(b, f, r, p) {
    let n = 0;
    const ok = (x, y) => on(x, y) && !(b[x][y] && b[x][y].c === p.c);
    if (p.t === 'n') { for (const [a, d] of KN) if (ok(f + a, r + d)) n++; return n; }
    const dirs = p.t === 'b' ? DI : p.t === 'r' ? OR : DI.concat(OR);
    for (const [a, d] of dirs) {
        let x = f + a, y = r + d;
        while (on(x, y)) {
            if (b[x][y]) { if (b[x][y].c !== p.c) n++; break; }
            n++; x += a; y += d;
        }
    }
    return n;
}

/** Can a pawn of `c` ever guard square (f,r)? True if one stands on an adjacent file at or behind it. */
function pawnCanGuard(b, c, f, r) {
    for (const df of [-1, 1]) {
        const x = f + df;
        if (x < 0 || x > 7) continue;
        for (let y = 0; y < 8; y++) {
            if (b[x][y] && b[x][y].t === 'p' && b[x][y].c === c && rel(c, y) < rel(c, r)) return true;
        }
    }
    return false;
}

function pawnGuards(b, c, f, r) {
    const y = c === 'w' ? r - 1 : r + 1;
    return [-1, 1].some(df => on(f + df, y) && b[f + df][y] && b[f + df][y].t === 'p' && b[f + df][y].c === c);
}

function sideFacts(b, c, castleRights) {
    const e = OTHER[c];
    const outposts = [], outpostOpen = [], holes = [], rooks = [], bishops = [], least = [];
    let minorsHome = 0, king = null, space = 0, pawnTotal = 0;
    const homeMinors = c === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'];
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
        const p = b[f][r];
        const rr = rel(c, r);
        // outposts and open outpost squares: relative ranks 4..6 (index 3..5), files b-g
        if (rr >= 3 && rr <= 5 && f >= 1 && f <= 6 && !pawnCanGuard(b, e, f, r) && pawnGuards(b, c, f, r)) {
            if (p && p.c === c && (p.t === 'n' || p.t === 'b')) outposts.push(`${NAMES[p.t]} ${sq(f, r)}`);
            else if (!p) outpostOpen.push(sq(f, r));
        }
        // holes in own camp
        if (rr >= 2 && rr <= 4 && f >= 1 && f <= 6 && !pawnCanGuard(b, c, f, r)) {
            const hit = attackersOf(b, f, r, e).filter(a => a.t !== 'k');
            if (hit.length && !(p && p.c === c && p.t === 'p')) holes.push(sq(f, r));
        }
        if (!p || p.c !== c) continue;
        if (p.t === 'p') {
            pawnTotal++;
            const y = c === 'w' ? r + 1 : r - 1;
            for (const df of [-1, 1]) if (on(f + df, y) && rel(c, y) >= 4) space++;
        }
        if (p.t === 'r') {
            let own = false, theirs = false;
            for (let y = 0; y < 8; y++) { const q = b[f][y]; if (q && q.t === 'p') { if (q.c === c) own = true; else theirs = true; } }
            rooks.push({ at: sq(f, r), file: !own && !theirs ? 'open' : !own ? 'semi-open' : 'closed', seventh: rr === 6 });
        }
        if (p.t === 'b') {
            let same = 0;
            for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
                const q = b[x][y];
                if (q && q.t === 'p' && q.c === c && (x + y) % 2 === (f + r) % 2) same++;
            }
            bishops.push({ at: sq(f, r), own_pawns_on_its_colour: same });
        }
        if (p.t === 'k') king = { f, r };
        if (['n', 'b', 'r'].includes(p.t)) least.push({ piece: `${NAMES[p.t]} ${sq(f, r)}`, squares: reach(b, f, r, p) });
        if ((p.t === 'n' || p.t === 'b') && homeMinors.includes(sq(f, r))) minorsHome++;
    }
    least.sort((x, y) => x.squares - y.squares);
    const homeKing = c === 'w' ? 'e1' : 'e8';
    const castled = king ? sq(king.f, king.r) !== homeKing && rel(c, king.r) === 0 && (king.f >= 5 || king.f <= 2) : false;
    return {
        outposts, outpost_squares_open: outpostOpen, holes,
        rooks, bishop_pair: bishops.length >= 2, bishops,
        space_squares: space,
        least_active: least[0] || null,
        development: { minors_on_start_squares: minorsHome, castled, can_still_castle: castleRights },
    };
}

function centerFacts(b) {
    const sqs = [[3, 3], [4, 3], [3, 4], [4, 4]];
    const out = { white_attacks: 0, black_attacks: 0, white_pawns_in_centre: [], black_pawns_in_centre: [] };
    for (const [f, r] of sqs) {
        out.white_attacks += attackersOf(b, f, r, 'w').length;
        out.black_attacks += attackersOf(b, f, r, 'b').length;
        const p = b[f][r];
        if (p && p.t === 'p') out[p.c === 'w' ? 'white_pawns_in_centre' : 'black_pawns_in_centre'].push(sq(f, r));
    }
    return out;
}

export function positionalFacts(chess) {
    const b = modelBoard(chess);
    const rights = chess.fen().split(' ')[2];
    return {
        white: sideFacts(b, 'w', /[KQ]/.test(rights)),
        black: sideFacts(b, 'b', /[kq]/.test(rights)),
        center: centerFacts(b),
    };
}

export { sideFacts };
