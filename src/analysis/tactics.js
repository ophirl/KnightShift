// Tactical pattern detectors, written from scratch on top of the board model in facts.js.
// Everything is a plain measurement of the position: pins, skewers, forks, discovered
// attacks, back-rank weakness and open files. No engine, no browser APIs.
import { modelBoard, attackersOf, seeOnSquare, VALUE } from './facts.js';

const FILES = 'abcdefgh';
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const OTHER = { w: 'b', b: 'w' };
const COLOR = { w: 'white', b: 'black' };
const sq = (f, r) => FILES[f] + (r + 1);
const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
const label = (p, f, r) => `${NAME[p.t]} ${sq(f, r)}`;

const KNIGHT_D = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const KING_D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Enemy pieces attacked by the piece standing on (f,r): [{f,r,p}] */
function attacksFrom(b, f, r) {
    const me = b[f][r];
    const out = [];
    const hit = (x, y) => { if (onBoard(x, y) && b[x][y] && b[x][y].c !== me.c) out.push({ f: x, r: y, p: b[x][y] }); };
    if (me.t === 'p') { const dr = me.c === 'w' ? 1 : -1; hit(f - 1, r + dr); hit(f + 1, r + dr); }
    else if (me.t === 'n') KNIGHT_D.forEach(([a, c]) => hit(f + a, r + c));
    else if (me.t === 'k') KING_D.forEach(([a, c]) => hit(f + a, r + c));
    else {
        const dirs = me.t === 'b' ? DIAG : me.t === 'r' ? ORTHO : [...DIAG, ...ORTHO];
        for (const [a, c] of dirs) {
            let x = f + a, y = r + c;
            while (onBoard(x, y)) {
                if (b[x][y]) { hit(x, y); break; }
                x += a; y += c;
            }
        }
    }
    return out;
}

const copy = b => b.map(col => col.slice());

/** A target is worth forking if it is the king, worth more than the forker, or undefended. */
function juicy(b, forker, t) {
    if (t.p.t === 'k') return true;
    if (VALUE[t.p.t] > VALUE[forker.t]) return true;
    return t.p.t !== 'p' && attackersOf(b, t.f, t.r, t.p.c).length === 0;
}

/** Pins and skewers by bishops, rooks and queens, for both sides. */
function linePins(b) {
    const pins = [], skewers = [];
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
        const s = b[f][r];
        if (!s || !['b', 'r', 'q'].includes(s.t)) continue;
        const dirs = s.t === 'b' ? DIAG : s.t === 'r' ? ORTHO : [...DIAG, ...ORTHO];
        for (const [a, c] of dirs) {
            let x = f + a, y = r + c, first = null;
            while (onBoard(x, y)) {
                const p = b[x][y];
                if (p) {
                    if (p.c === s.c) break;
                    if (!first) first = { x, y, p };
                    else {
                        const v1 = VALUE[first.p.t], v2 = VALUE[p.t];
                        if (v2 > v1 && v2 >= 3) pins.push({ by: label(s, f, r), pinned: label(first.p, first.x, first.y), to: label(p, x, y), absolute: p.t === 'k', victim: COLOR[first.p.c] });
                        else if (v1 > v2 && v2 >= 3) skewers.push({ by: label(s, f, r), front: label(first.p, first.x, first.y), behind: label(p, x, y), victim: COLOR[first.p.c] });
                        break;
                    }
                }
                x += a; y += c;
            }
        }
    }
    return { pins, skewers };
}

/** Forks that exist right now (a piece attacking two or more juicy targets), both sides. */
function currentForks(b) {
    const out = [];
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
        const p = b[f][r];
        if (!p || p.t === 'k') continue;
        const targets = attacksFrom(b, f, r).filter(t => juicy(b, p, t));
        if (targets.length >= 2) out.push({ by: label(p, f, r), side: COLOR[p.c], targets: targets.map(t => label(t.p, t.f, t.r)) });
    }
    return out;
}

/** Make a move on a copy of the model board (castling and en passant approximated). */
function play(b, m) {
    const nb = copy(b);
    const ff = FILES.indexOf(m.from[0]), fr = +m.from[1] - 1, tf = FILES.indexOf(m.to[0]), tr = +m.to[1] - 1;
    const piece = nb[ff][fr];
    nb[ff][fr] = null;
    if (m.flags.includes('e')) nb[tf][fr] = null;
    nb[tf][tr] = m.promotion ? { t: m.promotion, c: piece.c } : piece;
    if (m.flags.includes('k') || m.flags.includes('q')) {
        const rf = m.flags.includes('k') ? 7 : 0, rt = m.flags.includes('k') ? 5 : 3;
        nb[rt][fr] = nb[rf][fr]; nb[rf][fr] = null;
    }
    return { nb, tf, tr, piece: nb[tf][tr] };
}

/** Moves available to the side to move that fork two or more targets or discover an attack. */
function moveTactics(chess, b) {
    const forks = [], discovered = [];
    for (const m of chess.moves({ verbose: true })) {
        const { nb, tf, tr, piece } = play(b, m);
        const mover = piece.c;
        // fork: the moved piece lands safely and attacks two or more juicy targets
        if (piece.t !== 'k' && seeOnSquare(nb, tf, tr) === 0) {
            const targets = attacksFrom(nb, tf, tr).filter(t => juicy(nb, piece, t));
            if (targets.length >= 2) forks.push({ move: m.san, targets: targets.map(t => label(t.p, t.f, t.r)) });
        }
        // discovered attack: a friendly slider (not the mover) now attacks something new and big
        for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
            const s = nb[f][r];
            if (!s || s.c !== mover || !['b', 'r', 'q'].includes(s.t) || (f === tf && r === tr)) continue;
            const before = new Set(b[f][r] ? attacksFrom(b, f, r).map(t => sq(t.f, t.r)) : []);
            for (const t of attacksFrom(nb, f, r)) {
                if (before.has(sq(t.f, t.r)) || (t.f === tf && t.r === tr)) continue;
                if (t.p.t === 'k' || VALUE[t.p.t] >= 3) discovered.push({ move: m.san, uncovers: label(s, f, r), target: label(t.p, t.f, t.r), check: t.p.t === 'k' });
            }
        }
    }
    return { forks, discovered };
}

/** King stuck on its back rank behind its own pieces, with enemy rook or queen on the board. */
function backRank(b) {
    const out = {};
    for (const c of ['w', 'b']) {
        const rank = c === 'w' ? 0 : 7, fwd = c === 'w' ? 1 : 6;
        let kf = -1;
        for (let f = 0; f < 8; f++) if (b[f][rank] && b[f][rank].t === 'k' && b[f][rank].c === c) kf = f;
        let weak = false;
        if (kf >= 0) {
            const shield = [kf - 1, kf, kf + 1].filter(f => onBoard(f, fwd));
            const boxed = shield.every(f => b[f][fwd] && b[f][fwd].c === c);
            const heavy = b.some(col => col.some(p => p && p.c === OTHER[c] && (p.t === 'r' || p.t === 'q')));
            weak = boxed && heavy;
        }
        out[COLOR[c]] = weak;
    }
    return out;
}

/** Open and semi-open files, and the rooks and queens using them. */
function files(b) {
    const open = [], semi = { white: [], black: [] }, onOpen = { white: [], black: [] };
    for (let f = 0; f < 8; f++) {
        const has = { w: false, b: false };
        for (let r = 0; r < 8; r++) if (b[f][r] && b[f][r].t === 'p') has[b[f][r].c] = true;
        if (!has.w && !has.b) open.push(FILES[f]);
        else if (!has.w) semi.white.push(FILES[f]);
        else if (!has.b) semi.black.push(FILES[f]);
        for (let r = 0; r < 8; r++) {
            const p = b[f][r];
            if (!p || !['r', 'q'].includes(p.t)) continue;
            const mine = has[p.c];
            if (!mine) onOpen[COLOR[p.c]].push(`${NAME[p.t]} ${sq(f, r)} on ${has[OTHER[p.c]] ? 'semi-open' : 'open'} ${FILES[f]}-file`);
        }
    }
    return { open, semi_open: semi, rooks_and_queens_on_open_files: onOpen };
}

/** All tactical facts for the position currently on `chess`. Moves listed are for the side to move. */
export function tacticFacts(chess) {
    const b = modelBoard(chess);
    const { pins, skewers } = linePins(b);
    const { forks, discovered } = moveTactics(chess, b);
    // most important first, then keep the list short for the coach
    discovered.sort((a, b) => Number(b.check) - Number(a.check));
    forks.sort((a, b) => b.targets.length - a.targets.length);
    const cap = a => a.slice(0, 6);
    return {
        side_to_move: COLOR[chess.turn()],
        pins: cap(pins),
        skewers: cap(skewers),
        forks_on_board_now: cap(currentForks(b)),
        forks_available_to_side_to_move: cap(forks),
        discovered_attacks_available: cap(discovered),
        back_rank_weak: backRank(b),
        files: files(b),
    };
}
