// The board draws side lines the coach says only in words (owner, 2026-12-19: "Build it"). A spoken move
// is used only when exactly one legal move fits; a line only when one starting position explains it best.
// Checked on the three answers that failed the live test and on every position of the 34 reviewed games.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from '../libs/chess.js';
import { spokenMovePhrases, findSpokenLines } from '../src/assistant/spokenLines.js';

let fails = 0;
const t = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message); } };
const after = moves => { const c = new Chess(); for (const m of moves.split(' ').filter(Boolean)) c.move(m); return c.fen(); };
const sans = lines => lines.map(l => l.moves.map(m => m.san).join(' '));

const opera = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5';
const century = 'Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4 Qa3 Nxc3 bxc3 Nxe4 Bxe7 Qb6 Bc4 Nxc3 Bc5 Rfe8+ Kf1 Be6';
const rookd4 = 'e4 g6 Nf3 Bg7 d4 d6 c4 Nf6 Nc3 Bg4 Be2 Nbd7 e5 dxe5 Nxe5 Bxe2 Qxe2 Nxe5 Qxe5 Nd7';

t('a line after the better move (live test: opera, "after knight to a6, bishop takes on f6, ...")', () => {
    const text = 'Pawn to b5 on move nine was the mistake; better was knight to a6. After knight to a6, bishop takes on f6, pawn takes on f6, bishop takes on a6, pawn takes on a6, and White keeps only a small edge.';
    const starts = [{ fen: after(opera + ' b5'), via: 'b5' }, { fen: after(opera) }, { fen: after(opera + ' Na6'), via: 'a6' }];
    assert.deepEqual(sans(findSpokenLines(text, starts, new Set(['p:b5', 'n:a6']))), ['Bxf6 gxf6 Bxa6 bxa6']);
});
t('a line after the better move (live test: century, "after queen takes c5 and pawn takes c5")', () => {
    const text = "Bishop takes b6 on move eighteen was the mistake; better was queen takes c3. Taking the knight removes Black's most dangerous piece, and after queen takes c5 and pawn takes c5 you are only a little worse.";
    const starts = [{ fen: after(century + ' Bxb6'), via: 'b6' }, { fen: after(century) }, { fen: after(century + ' Qxc3'), via: 'c3' }];
    assert.deepEqual(sans(findSpokenLines(text, starts, new Set(['b:b6', 'q:c3']))), ['Qxc5 dxc5']);
});
t('a refutation inside a drawn line (live test: "knight to f8 loses the rook on h8 to queen takes h8")', () => {
    const text = 'After queen takes g7, Black must answer rook to f8, since knight to f8 loses the rook on h8 to queen takes h8.';
    const starts = [{ fen: after(rookd4), next: 'g7' }, { fen: after(rookd4 + ' Qxg7'), via: 'g7', next: 'f8' }, { fen: after(rookd4 + ' Qxg7 Rf8'), via: 'f8' }];
    assert.deepEqual(sans(findSpokenLines(text, starts, new Set(['q:g7', 'r:f8']))), ['Nf8 Qxh8']);
});
t('a move after an earlier one in the sentence only continues or replaces it (live run: "then castling and pawn to c5")', () => {
    const base = 'e4 g6 Nf3 Bg7 d4 d6 c4 Nf6 Nc3 Bg4 Be2 Nbd7 e5 dxe5 Nxe5 Bxe2 Qxe2 Nxe5 Qxe5 Nd7 Qe4';
    const text = "After Black castles, White's best was bishop to e3, then castling and pawn to c5, which keeps the position about equal.";
    const starts = [{ fen: after(base), via: 'e4', next: 'g8' }, { fen: after(base + ' O-O'), via: 'g8', next: 'e3' }, { fen: after(base + ' O-O Be3'), via: 'e3' }];
    assert.deepEqual(findSpokenLines(text, starts, new Set(['castle', 'b:e3'])), []);
});
t('pieces only mentioned by square, and a closing offer, draw nothing', () => {
    const fen = after(opera + ' b5');
    assert.deepEqual(findSpokenLines('The knight on c6 is pinned and the rook on d1 is strong.', [{ fen }]), []);
    assert.deepEqual(findSpokenLines('White is clearly better. Want to see bishop takes f6?', [{ fen }]), []);
});
t('a move two pieces could make is not guessed', () => {
    assert.deepEqual(findSpokenLines('Then knight to d2 holds.', [{ fen: after('d4 d5 Nf3 Nf6') }]), []);
    assert.deepEqual(sans(findSpokenLines('Then knight from f3 to d2 holds.', [{ fen: after('d4 d5 Nf3 Nf6') }])), ['Nfd2']);
});
t('a line stops at the end of its sentence; after a move that fits nothing, the sentence is left alone', () => {
    const fen = after(opera + ' b5');
    assert.deepEqual(sans(findSpokenLines('Here knight takes b5 wins a pawn. Bishop takes f6 comes later.', [{ fen }])), ['Nxb5', 'Bxf6']);
    assert.deepEqual(findSpokenLines('After rook to h5, bishop takes f6 wins.', [{ fen }]), []);
});
t('written moves and castling are read too', () => {
    assert.deepEqual(spokenMovePhrases('After 10. Nxb5 cxb5 White castles long.').map(p => p.san || p.castle), ['Nxb5', 'cxb5', 'q']);
});

// Every position of the 34 reviewed games: the next three game moves said in words are drawn exactly, or
// not at all when the words fit two moves; a wrong line is never drawn, and squares alone never draw.
const games = JSON.parse(readFileSync(new URL('./fixtures/chesscom-reviewed.json', import.meta.url), 'utf8')).games;
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const say = m => /[kq]/.test(m.flags) ? `castles ${m.flags.includes('q') ? 'long' : 'short'}`
    : m.piece === 'p' && m.captured ? `${m.from[0]} takes ${m.to}`
    : `${NAME[m.piece]} ${m.captured ? 'takes' : 'to'} ${m.to}`;
t('wide check: every position of 34 reviewed games', () => {
    let tried = 0, drawn = 0, wrong = [];
    for (const g of games) {
        const moves = g.sans.split(' ');
        const c = new Chess(), fens = [c.fen()], verbose = [];
        for (const s of moves) { verbose.push(c.move(s)); fens.push(c.fen()); }
        for (let i = 1; i + 3 <= moves.length; i++) {
            const next = verbose.slice(i, i + 3);
            const text = `After that, ${next.map(say).join(', then ')}.`;
            const got = findSpokenLines(text, [{ fen: fens[i] }, { fen: fens[i - 1] }]);
            tried++;
            if (!got.length) continue;
            const s = sans(got)[0];
            if (got[0].fen !== fens[i] || !next.map(m => m.san).join(' ').startsWith(s)) wrong.push(`${moves.slice(0, i).join(' ')} | ${text} -> ${s}`);
            else drawn++;
            assert.deepEqual(findSpokenLines(`The ${NAME[next[0].piece]} on ${next[0].from} is strong.`, [{ fen: fens[i] }]), []);
        }
    }
    console.log(`     ${drawn} of ${tried} spoken lines drawn, ${wrong.length} wrong`);
    assert.deepEqual(wrong.slice(0, 3), []);
    assert.ok(drawn / tried > 0.9, `only ${drawn} of ${tried} drawn`);
});

if (fails) { console.log(`${fails} failed`); process.exit(1); }
