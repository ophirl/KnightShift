// Turns moves the coach says in words ("after queen takes c5 and pawn takes c5") into board moves, so a
// side line it only explains in words can be drawn too (owner, 2026-12-19: the board must show what the
// coach talks about). Pure functions over chess.js; the board drawing is CommandRunner's job.
//
// Nothing is guessed: a spoken move is used only when exactly one legal move fits it in the position, and
// a line is drawn only when one starting position explains it better than every other.
import { Chess } from '../../libs/chess.js';

const PIECES = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };
const SQ = '[a-h][1-8]';

/**
 * Moves named in the text, in the order they are said: { at, end, sentence, piece, from, fromFile, dest,
 * capture, san, castle }. A closing question is left out (an offer is not a move on the board).
 */
export function spokenMovePhrases(text) {
    const body = String(text).replace(/[^.!?]*\?\s*$/, '');
    // sentence index of each character, so a line never runs across two sentences
    const sentenceAt = [];
    let s = 0;
    for (let i = 0; i < body.length; i++) {
        sentenceAt[i] = s;
        if (/[.!?]/.test(body[i]) && !/\d/.test(body[i - 1] || '') && /\s/.test(body[i + 1] || ' ')) s++;
    }
    const found = [];
    const add = (m, p) => found.push({ at: m.index, end: m.index + m[0].length, sentence: sentenceAt[m.index] ?? s, ...p });
    // knight to d7, queen takes c5, rook on d1 takes d7, bishop from c4 to b5, knight b8 to d7
    const spoken = new RegExp(`\\b(king|queen|rook|bishop|knight|pawn)(?:\\s+(?:on|from)\\s+(${SQ})|\\s+(${SQ})(?=\\s+(?:to|takes)))?\\s+(to|takes(?:\\s+on)?|captures(?:\\s+on)?|goes to|moves to|recaptures on|lands on)\\s+(${SQ})`, 'gi');
    for (const m of body.matchAll(spoken)) add(m, { piece: PIECES[m[1].toLowerCase()], from: (m[2] || m[3] || '').toLowerCase() || null, dest: m[5].toLowerCase(), capture: /takes|captures|recaptures/i.test(m[4]) });
    // c takes d4, the e pawn takes d5
    for (const m of body.matchAll(new RegExp(`\\b([a-h])\\s+(?:pawn\\s+)?takes(?:\\s+on)?\\s+(${SQ})`, 'gi'))) add(m, { piece: 'p', fromFile: m[1].toLowerCase(), dest: m[2].toLowerCase(), capture: true });
    // castles, castles long / short / queenside / kingside
    for (const m of body.matchAll(/\bcastl(?:es|ing)(?:\s+(long|short|queenside|kingside))?\b/gi)) add(m, { castle: !m[1] ? 'any' : /long|queen/i.test(m[1]) ? 'q' : 'k' });
    // written moves: Qxc5, 18... Qxc5, Nbd7, exd5, O-O, and "12. d5" (a bare square only with a move number)
    for (const m of body.matchAll(/(^|[\s(,])((?:\d+\s*\.{1,3}\s*)?)(O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][1-8](?:=[QRBN])?)[+#!?]*(?=[\s,.;:!?)]|$)/g)) {
        if (/^[a-h][1-8]/.test(m[3]) && !m[2]) continue;
        const at = m.index + m[1].length;
        found.push({ at, end: m.index + m[0].length, sentence: sentenceAt[at] ?? s, san: m[3] });
    }
    found.sort((a, b) => a.at - b.at);
    // drop a phrase inside another one ("pawn takes c5" also matches "takes c5" forms)
    return found.filter((p, i) => !found.some((q, j) => j !== i && q.at <= p.at && q.end >= p.end && (q.end - q.at) > (p.end - p.at)))
        .map(({ end, ...p }) => p);
}

const bare = s => String(s).replace(/[+#!?]/g, '').replace(/0/g, 'O');

/** The one legal move that fits a spoken phrase in this position, or null (none, or more than one). */
export function matchMove(chess, p) {
    const f = fitsOf(chess, p);
    return f.length === 1 || (f.length > 1 && p.san) ? f[0] : null;
}

function fitsOf(chess, p) {
    const legal = chess.moves({ verbose: true });
    const fits = legal.filter(m => {
        if (p.san) return bare(m.san) === bare(p.san);
        if (p.castle) return /[kq]/.test(m.flags) && (p.castle === 'any' || m.flags.includes(p.castle));
        if (m.to !== p.dest || m.piece !== p.piece) return false;
        if (p.from && m.from !== p.from) return false;
        if (p.fromFile && m.from[0] !== p.fromFile) return false;
        if (p.capture && !m.captured) return false;
        return true;
    });
    return fits;
}

/**
 * Side lines the text says but the board does not show.
 *   starts:  positions a spoken line may start from, best first: [{ fen, via, next }], where via is the
 *            destination of the move that led there ("after queen takes c3, ...") and next that of the
 *            move played from there in the line or game ("knight to f8 instead of rook to f8")
 *   drawn:   moves already on the board, as keys from moveKey ("n:a6", "p:b5", "castle"); a bare
 *            square ("f8") counts for any piece
 * Returns [{ fen, moves: [move, ...] }], at most two lines of at most six moves.
 */
export function findSpokenLines(text, starts, drawn = new Set()) {
    const phrases = spokenMovePhrases(text);
    const covered = p => { const k = phraseKey(p); return !!k && (drawn.has(k) || drawn.has(k.split(':')[1])); };
    const lines = [];
    let dead = -1;   // a sentence where a spoken move fit nothing: the moves after it can't be placed safely
    for (let i = 0; i < phrases.length && lines.length < 2; i++) {
        if (covered(phrases[i]) || phrases[i].sentence === dead) continue;
        let best = null, tie = false;
        // "knight to d2" that two knights could play is unclear here, so it is not read as some other
        // position's knight move either
        if (!phrases[i].san && starts.some(({ fen }) => fitsOf(new Chess(fen), phrases[i]).length > 1)) { dead = phrases[i].sentence; continue; }
        // right after another move in the same sentence, a line continues from that move ("after knight to
        // a6, bishop takes f6") or replaces it ("rook to f8, since knight to f8 loses"); it never starts
        // from an unrelated position (live run 2026-12-19: "then castling and pawn to c5" drew Black's c5)
        const prev = phrases[i - 1] && phrases[i - 1].sentence === phrases[i].sentence ? phrases[i - 1] : null;
        const prevTo = prev && (prev.castle ? 'castle' : prev.dest || sanDest(prev.san || ''));
        // "castling" says nothing about whose castling, so it links nothing
        const linked = s => !prev || (prevTo !== 'castle' && [s.via, s.next].some(d => d && d === prevTo));
        starts.filter(linked).forEach(({ fen, via }, order) => {
            const chess = new Chess(fen);
            const moves = [];
            for (let j = i; j < phrases.length && moves.length < 6 && phrases[j].sentence === phrases[i].sentence; j++) {
                const mv = matchMove(chess, phrases[j]);
                if (!mv) break;
                chess.move(mv.san);
                moves.push(mv);
            }
            if (!moves.length) return;
            // the move just before this one in the text is the one that led to this position: a strong hint
            const led = prev && via && prevTo === via;
            const score = moves.length * 2 + (led ? 3 : 0);
            if (!best || score > best.score) { best = { fen, moves, score, order }; tie = false; }
            else if (score === best.score && moves[0].san !== best.moves[0].san) tie = true;
        });
        if (!best || tie) { dead = phrases[i].sentence; continue; }   // nothing fits, or two readings: draw nothing rather than guess
        lines.push({ fen: best.fen, moves: best.moves });
        best.moves.forEach(m => drawn.add(moveKey(m.san)));
        i += best.moves.length - 1;
    }
    return lines;
}

/** Key for a move on the board: piece and square ("n:a6", "p:b5"), or "castle". */
export function moveKey(san) {
    if (/^O-O/.test(String(san))) return 'castle';
    const d = sanDest(san);
    return d ? `${/^[KQRBN]/.test(san) ? san[0].toLowerCase() : 'p'}:${d}` : null;
}
const phraseKey = p => p.castle ? 'castle' : p.san ? moveKey(p.san) : p.dest ? `${p.piece}:${p.dest}` : null;

function sanDest(san) {
    if (/^O-O/.test(san)) return null;
    const m = String(san).replace(/[+#!?]+$/, '').replace(/=[QRBN]$/i, '').match(/([a-h][1-8])$/);
    return m ? m[1] : null;
}
