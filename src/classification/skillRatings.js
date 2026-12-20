// Opening, Tactics and Strategy ratings for the Game Review summary, like the "Advanced Stats" on Chess.com's
// summary screen (Chess.com does not publish how it computes them). Pure functions, unit-tested.
//
// Each player's moves are split into three groups and each group gets a rating with the same formula as the
// game's estimated Elo (`estimateElo`: the average centipawn loss of those moves, anchored on the player's rating
// when the game has one):
// - Opening: the first OPENING_PLIES half-moves (10 moves each), or longer if GamePhase says the opening lasts longer
//   (GamePhase alone ended the opening after 4 moves in every one of the 34 reviewed games, too few to rate).
// - Tactics: the later moves played where the position was sharp: the engine's best move captures or gives check,
//   or it is clearly better than the second best (only one good move).
// - Strategy: the later moves played in quiet positions (everything else after the opening).
// A group with fewer than MIN_MOVES moves gets no rating (null), rather than a number from one or two moves.
import { Chess } from '../../libs/chess.js';
import { estimateElo } from './gameScore.js';

/** Centipawns between the best and the second-best line that make a position "only one good move". */
export const SHARP_GAP = 150;
/** Half-moves always counted as the opening. */
export const OPENING_PLIES = 20;
/** Fewest moves a group needs before it gets a rating. */
export const MIN_MOVES = 2;

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** A line's score in centipawns (mate counts as 1000), from White's view as the lines are stored. */
function lineCp(line) {
    if (!line || !Number.isFinite(line.score)) return null;
    if (line.type === 'mate') return line.score > 0 ? 1000 : line.score < 0 ? -1000 : 0;
    return Math.max(-1000, Math.min(1000, line.score));
}

/**
 * Is the position sharp? fen: the position; lines: its engine lines (id 1 best). True when the best move
 * captures or gives check, or the best line is SHARP_GAP or more ahead of the second for the side to move.
 */
export function isTacticalPosition(fen, lines) {
    const list = Array.isArray(lines) ? lines : [];
    const best = list.find(l => l.id === 1);
    if (!best) return false;
    const uci = best.uciMove || best.pv?.[0];
    if (uci && fen) {
        try {
            const c = new Chess(fen);
            const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
            if (mv && (mv.captured || /[+#]/.test(mv.san))) return true;
        } catch { /* an unreadable line: judge by the gap only */ }
    }
    const second = list.find(l => l.id === 2);
    const a = lineCp(best), b = lineCp(second);
    if (a === null || b === null) return false;
    return Math.abs(a - b) >= SHARP_GAP;
}

/** Average centipawn loss of a group (negative or missing losses count as 0). */
function avgLoss(group) {
    if (!group.length) return 0;
    return group.reduce((s, m) => s + (Number.isFinite(m.centipawnLoss) ? Math.max(0, m.centipawnLoss) : 0), 0) / group.length;
}

/**
 * Ratings for both players.
 * @param {Array} moves analysed moves in game order ({ fen after the move, lines after the move, centipawnLoss })
 * @param {{ openingEnd?: number, startLines?: Array, startFen?: string, ratings?: [any, any] }} opts
 *   openingEnd: index of the first move that is no longer in the opening (default: none are)
 * @returns {{ white: {opening, tactics, strategy}, black: {opening, tactics, strategy} }} numbers or null
 */
export function skillRatings(moves, { openingEnd = Infinity, startLines = [], startFen = START_FEN, ratings = [null, null] } = {}) {
    const groups = { white: { opening: [], tactics: [], strategy: [] }, black: { opening: [], tactics: [], strategy: [] } };
    (moves || []).forEach((m, i) => {
        const side = i % 2 === 0 ? 'white' : 'black';
        if (i < openingEnd) { groups[side].opening.push(m); return; }
        const fenBefore = i === 0 ? startFen : moves[i - 1].fen;
        const linesBefore = i === 0 ? startLines : moves[i - 1].lines;
        groups[side][isTacticalPosition(fenBefore, linesBefore) ? 'tactics' : 'strategy'].push(m);
    });
    const rate = (group, own, other) => group.length >= MIN_MOVES ? Math.round(estimateElo(avgLoss(group), own, other)) : null;
    const out = {};
    for (const [side, own, other] of [['white', ratings[0], ratings[1]], ['black', ratings[1], ratings[0]]]) {
        out[side] = {
            opening: rate(groups[side].opening, own, other),
            tactics: rate(groups[side].tactics, own, other),
            strategy: rate(groups[side].strategy, own, other),
            counts: { opening: groups[side].opening.length, tactics: groups[side].tactics.length, strategy: groups[side].strategy.length },
        };
    }
    return out;
}

/** Index of the first move after the opening: GamePhase's end of the opening, at least OPENING_PLIES (Infinity: all opening). */
export function openingEndFromPhases(phases) {
    const first = (phases || []).find(p => p && p.phase && p.phase !== 'opening');
    return Math.max(OPENING_PLIES, first ? first.startMove : Infinity);
}
