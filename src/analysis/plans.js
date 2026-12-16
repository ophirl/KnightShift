// Layer 4: candidate long-term plans. Rule based: each plan is only offered when
// measured facts (Layers 1-3) back it, and carries that evidence. These are ideas
// to check with the engine, not verdicts.
import { Chess } from '../../libs/chess.js';
import { positionFacts } from './facts.js';
import { positionalFacts } from './positional.js';

const OTHER = { w: 'b', b: 'w' };

// Tapered idea from the Chess Programming Wiki: how much a kind of plan matters depends on the phase.
const WEIGHTS = {
    opening:    { development: 5, activity: 4, kingsafety: 4, outpost: 2, file: 2, bishops: 2, kingattack: 2, target: 1, material: 1, passed: 0, majority: 0, kingwalk: 0 },
    middlegame: { kingattack: 5, kingsafety: 4, outpost: 4, file: 4, target: 3, activity: 3, bishops: 3, development: 2, passed: 2, material: 2, majority: 1, kingwalk: 0 },
    endgame:    { passed: 5, kingwalk: 5, majority: 4, activity: 4, target: 3, material: 3, file: 2, outpost: 2, bishops: 2, kingattack: 0, kingsafety: 0, development: 0 },
};

/** opening / middlegame / endgame from the pieces left (knight, bishop 1, rook 2, queen 4; 24 at the start) and the move number. */
export function phaseOf(chess) {
    const W = { n: 1, b: 1, r: 2, q: 4 };
    let left = 0;
    for (const row of chess.board()) for (const p of row) if (p && W[p.type]) left += W[p.type];
    const move = Number(chess.fen().split(' ')[5]) || 1;
    if (left <= 8) return { phase: 'endgame', pieces_left: left };
    if (left >= 20 && move <= 12) return { phase: 'opening', pieces_left: left };
    return { phase: 'middlegame', pieces_left: left };
}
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
    const add = (plan, evidence, kind) => plans.push({ plan, evidence, kind });

    if (mine.development.minors_on_start_squares > 0 && mine.development.can_still_castle && !mine.development.castled) {
        add('Finish development and castle', [`${mine.development.minors_on_start_squares} knight/bishop still on its start square`, 'king not castled yet'], 'development');
    }
    // outposts
    if (mine.outpost_squares_open.length && chess.board().flat().some(p => p && p.color === color && p.type === 'n')) {
        add(`Route a knight to the outpost on ${mine.outpost_squares_open[0]}`, [`${mine.outpost_squares_open.join(', ')}: guarded by a pawn, no enemy pawn can attack it`], 'outpost');
    }
    if (theirs.outposts.length) {
        add(`Challenge or trade off the enemy ${theirs.outposts[0]}`, [`enemy ${theirs.outposts.join(', ')} sits on a square my pawns cannot attack`], 'outpost');
    }
    // files
    const openFiles = positionalOpenFiles(chess);
    const myRookFiles = mine.rooks.map(r => r.at[0]);
    for (const f of openFiles.open) {
        const have = myRookFiles.filter(x => x === f).length;
        if (have === 0) add(`Put a rook on the open ${f}-file`, [`${f}-file has no pawns`, 'no rook of mine on it'], 'file');
        else if (have === 1 && mine.rooks.length === 2) add(`Double rooks on the open ${f}-file`, [`${f}-file has no pawns`, 'one rook already there'], 'file');
    }
    // targets
    for (const key of ['isolated', 'backward', 'doubled']) {
        for (const s of foePawns[key]) {
            const file = pawnFileOf(s);
            const mineOnFile = chess.board().flat().some(p => p && p.type === 'p' && p.color === color && p.square[0] === file);
            if (!mineOnFile) { add(`Pressure the ${key} pawn on ${s}`, [`${s} is ${key}`, `no pawn of mine on the ${file}-file, so a rook can use it`], 'target'); break; }
        }
    }
    // passed pawns
    if (myPawns.passed.length) add(`Advance and support the passed pawn on ${myPawns.passed[0]}`, [`passed pawns: ${myPawns.passed.join(', ')}`], 'passed');
    if (foePawns.passed.length) add(`Block or watch the enemy passed pawn on ${foePawns.passed[0]}`, [`enemy passed pawns: ${foePawns.passed.join(', ')}`], 'passed');
    // pawn majority
    const m = wingPawns(chess, color), t = wingPawns(chess, OTHER[color]);
    for (const wing of ['queenside', 'kingside']) {
        if (m[wing] > t[wing] && m[wing] + t[wing] > 0 && m[wing] - t[wing] === 1 && t[wing] > 0) {
            add(`Use the ${wing} pawn majority to make a passed pawn`, [`${wing} pawns: mine ${m[wing]}, theirs ${t[wing]}`], 'majority');
        }
    }
    // bishops
    if (mine.bishop_pair && !theirs.bishop_pair) add('Open the position to use the bishop pair', ['I have two bishops, the opponent does not'], 'bishops');
    const bad = mine.bishops.find(x => x.own_pawns_on_its_colour >= 5);
    if (bad) add(`Improve the bishop on ${bad.at}`, [`${bad.own_pawns_on_its_colour} of my pawns stand on its colour`], 'bishops');
    // worst piece
    if (mine.least_active && mine.least_active.squares <= 3) {
        add(`Bring the ${mine.least_active.piece} into play`, [`it can reach ${mine.least_active.squares} square${mine.least_active.squares === 1 ? '' : 's'}`], 'activity');
    }
    // king attack
    const ks = facts.king_safety[foe];
    if (ks.open_files_toward_king.length || ks.semi_open_files_toward_king.length || ks.pawn_shield <= 1) {
        add('Aim at the enemy king', [`enemy pawn shield ${ks.pawn_shield}`, `open files toward king: ${ks.open_files_toward_king.join(', ') || 'none'}`, `semi-open: ${ks.semi_open_files_toward_king.join(', ') || 'none'}`], 'kingattack');
    }
    const mks = facts.king_safety[me];
    if (mks.pawn_shield <= 1 || mks.open_files_toward_king.length) {
        add('Secure my own king', [`my pawn shield ${mks.pawn_shield}`, `open files toward my king: ${mks.open_files_toward_king.join(', ') || 'none'}`], 'kingsafety');
    }
    // material
    const diff = facts.flags.material[me] - facts.flags.material[foe];
    if (diff >= 2) add('Trade pieces and simplify', [`I am ahead ${diff} in material`], 'material');
    if (diff <= -2) add('Keep pieces on and look for activity', [`I am behind ${-diff} in material`], 'material');
    // endgame: the king becomes a fighting piece
    const { phase, pieces_left } = phaseOf(chess);
    if (phase === 'endgame') {
        const k = chess.board().flat().find(p => p && p.type === 'k' && p.color === color);
        const back = k && (color === 'w' ? k.square[1] === '1' : k.square[1] === '8');
        if (back) add('Bring the king toward the centre', [`king on ${k.square}`, `endgame: ${pieces_left} of 24 piece points left`], 'kingwalk');
    }
    const w = WEIGHTS[phase];
    return plans.filter(p => w[p.kind] > 0).sort((a, b) => w[b.kind] - w[a.kind]).slice(0, 5);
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
    return { ...phaseOf(chess), white: plansFor(chess, 'w', facts, pos), black: plansFor(chess, 'b', facts, pos) };
}
