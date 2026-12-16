// Layer 4: candidate long-term plans. Rule based: each plan is only offered when
// measured facts (Layers 1-3) back it, and carries that evidence. These are ideas
// to check with the engine, not verdicts.
import { Chess } from '../../libs/chess.js';
import { positionFacts } from './facts.js';
import { positionalFacts } from './positional.js';

const OTHER = { w: 'b', b: 'w' };
const WORD = { w: 'white', b: 'black' };

function wingPawns(chess, color) {
    let q = 0, k = 0;
    for (const row of chess.board()) for (const p of row) {
        if (p && p.type === 'p' && p.color === color) {
            const f = 'abcdefgh'.indexOf(p.square[0]);
            if (f <= 3) q++; else k++;
        }
    }
    return { queenside: q, kingside: k };
}

function pawnFileOf(sqName) { return sqName[0]; }

/** Plans for one side. */
export function plansFor(chess, color, facts = positionFacts(chess), pos = positionalFacts(chess)) {
    const me = WORD[color], foe = WORD[OTHER[color]];
    const mine = pos[me], theirs = pos[foe];
    const myPawns = facts.pawn_structure[me], foePawns = facts.pawn_structure[foe];
    const plans = [];
    const add = (plan, evidence) => plans.push({ plan, evidence });

    if (mine.development.minors_on_start_squares > 0 && mine.development.can_still_castle && !mine.development.castled) {
        add('Finish development and castle', [`${mine.development.minors_on_start_squares} knight/bishop still on its start square`, 'king not castled yet']);
    }
    // outposts
    if (mine.outpost_squares_open.length && chess.board().flat().some(p => p && p.color === color && p.type === 'n')) {
        add(`Route a knight to the outpost on ${mine.outpost_squares_open[0]}`, [`${mine.outpost_squares_open.join(', ')}: guarded by a pawn, no enemy pawn can attack it`]);
    }
    if (theirs.outposts.length) {
        add(`Challenge or trade off the enemy ${theirs.outposts[0]}`, [`enemy ${theirs.outposts.join(', ')} sits on a square my pawns cannot attack`]);
    }
    // files
    const openFiles = positionalOpenFiles(chess);
    const myRookFiles = mine.rooks.map(r => r.at[0]);
    for (const f of openFiles.open) {
        const have = myRookFiles.filter(x => x === f).length;
        if (have === 0) add(`Put a rook on the open ${f}-file`, [`${f}-file has no pawns`, 'no rook of mine on it']);
        else if (have === 1 && mine.rooks.length === 2) add(`Double rooks on the open ${f}-file`, [`${f}-file has no pawns`, 'one rook already there']);
    }
    // targets
    for (const key of ['isolated', 'backward', 'doubled']) {
        for (const s of foePawns[key]) {
            const file = pawnFileOf(s);
            const mineOnFile = chess.board().flat().some(p => p && p.type === 'p' && p.color === color && p.square[0] === file);
            if (!mineOnFile) { add(`Pressure the ${key} pawn on ${s}`, [`${s} is ${key}`, `no pawn of mine on the ${file}-file, so a rook can use it`]); break; }
        }
    }
    // passed pawns
    if (myPawns.passed.length) add(`Advance and support the passed pawn on ${myPawns.passed[0]}`, [`passed pawns: ${myPawns.passed.join(', ')}`]);
    if (foePawns.passed.length) add(`Block or watch the enemy passed pawn on ${foePawns.passed[0]}`, [`enemy passed pawns: ${foePawns.passed.join(', ')}`]);
    // pawn majority
    const m = wingPawns(chess, color), t = wingPawns(chess, OTHER[color]);
    for (const wing of ['queenside', 'kingside']) {
        if (m[wing] > t[wing] && m[wing] + t[wing] > 0 && m[wing] - t[wing] === 1 && t[wing] > 0) {
            add(`Use the ${wing} pawn majority to make a passed pawn`, [`${wing} pawns: mine ${m[wing]}, theirs ${t[wing]}`]);
        }
    }
    // bishops
    if (mine.bishop_pair && !theirs.bishop_pair) add('Open the position to use the bishop pair', ['I have two bishops, the opponent does not']);
    const bad = mine.bishops.find(x => x.own_pawns_on_its_colour >= 5);
    if (bad) add(`Improve the bishop on ${bad.at}`, [`${bad.own_pawns_on_its_colour} of my pawns stand on its colour`]);
    // worst piece
    if (mine.least_active && mine.least_active.squares <= 3) {
        add(`Bring the ${mine.least_active.piece} into play`, [`it can reach ${mine.least_active.squares} square${mine.least_active.squares === 1 ? '' : 's'}`]);
    }
    // king attack
    const ks = facts.king_safety[foe];
    if (ks.open_files_toward_king.length || ks.semi_open_files_toward_king.length || ks.pawn_shield <= 1) {
        add('Aim at the enemy king', [`enemy pawn shield ${ks.pawn_shield}`, `open files toward king: ${ks.open_files_toward_king.join(', ') || 'none'}`, `semi-open: ${ks.semi_open_files_toward_king.join(', ') || 'none'}`]);
    }
    const mks = facts.king_safety[me];
    if (mks.pawn_shield <= 1 || mks.open_files_toward_king.length) {
        add('Secure my own king', [`my pawn shield ${mks.pawn_shield}`, `open files toward my king: ${mks.open_files_toward_king.join(', ') || 'none'}`]);
    }
    // material
    const diff = facts.flags.material[me] - facts.flags.material[foe];
    if (diff >= 2) add('Trade pieces and simplify', [`I am ahead ${diff} in material`]);
    if (diff <= -2) add('Keep pieces on and look for activity', [`I am behind ${-diff} in material`]);
    return plans.slice(0, 5);
}

function positionalOpenFiles(chess) {
    const open = [];
    const cnt = Array(8).fill(0);
    for (const row of chess.board()) for (const p of row) if (p && p.type === 'p') cnt['abcdefgh'.indexOf(p.square[0])]++;
    cnt.forEach((n, i) => { if (!n) open.push('abcdefgh'[i]); });
    return { open };
}

export function planFacts(chess) {
    const facts = positionFacts(chess), pos = positionalFacts(chess);
    return { white: plansFor(chess, 'w', facts, pos), black: plansFor(chess, 'b', facts, pos) };
}
