// Game-level numbers shown in the report: accuracy, average centipawn loss and estimated Elo.
// Pure functions (no browser APIs) so they can be unit-tested.
import { WIN_STEEPNESS } from './winChance.js';

/** A PGN rating header ("1500", "?", "-", "Unrated", undefined) as a number, or null when there is none. */
export function parseRating(value) {
    if (value === null || value === undefined) return null;
    const n = typeof value === 'number' ? value : parseInt(String(value).trim(), 10);
    return Number.isFinite(n) && n >= 100 && n <= 4000 ? n : null;
}

/** Plain average of the per-move accuracies (0..1). 0 when the side made no moves. */
export function gameAccuracy(moves) {
    if (!moves || moves.length === 0) return 0;
    let sum = 0;
    for (const m of moves) {
        const a = m.moveAccuracy ?? m.classification?.accuracy;
        sum += Number.isFinite(a) ? a : 0;
    }
    return sum / moves.length;
}

// Game accuracy as shown in the report (Chess.com's own formula is not public). Each move's accuracy comes from how
// much it lowered the mover's chance of winning (the same chance-of-winning curve the move labels use), and the game
// number is the plain average of those. The only fitted number is how fast a move's accuracy falls as the drop grows.
// Fitted on 34 games that Chess.com reviewed (24 of the owner's games around 700 and 10 titled-player blitz games
// around 2500-3000, 2026-12-19, see tests/fixtures/chesscom-reviewed.json): about 5 points off Chess.com per player
// on average, the same on both halves of the set and on both rating bands. An earlier fit on one game (PR 142) was
// 7 points off on the 700-rated games. Re-check on that set before changing either number.
export const ACCURACY_STEEPNESS = WIN_STEEPNESS;
export const ACCURACY_DECAY = 0.17;

/** White's chance of winning, 0 to 100, from an engine line ({type: 'cp'|'mate', score} from White's view). */
export function whiteWinPercent(line, steepness = ACCURACY_STEEPNESS) {
    if (!line || !Number.isFinite(line.score)) return 50;
    const cp = line.type === 'mate' ? (line.score > 0 ? 1000 : line.score < 0 ? -1000 : 0) : Math.max(-1000, Math.min(1000, line.score));
    return 50 + 50 * (2 / (1 + Math.exp(-steepness * cp)) - 1);
}

/** One move's accuracy, 0 to 100, from the mover's chance of winning before and after it (Lichess's curve shape). */
export function winDropAccuracy(before, after, decay = ACCURACY_DECAY) {
    const drop = Math.max(0, before - after);
    return Math.max(0, Math.min(100, 103.1668 * Math.exp(-decay * drop) - 3.1669 + 1));
}

/**
 * Both players' accuracy (0..1) from the White-view chance of winning before the game and after each ply.
 * wins[0] is the start position, wins[i] the position after ply i. White moved on odd i, unless Black moved first.
 * Returns { white, black }; a side with no moves gets 0.
 */
export function accuracyFromWinPercents(wins, decay = ACCURACY_DECAY, whiteFirst = true) {
    const result = { white: 0, black: 0 };
    const sums = { white: [0, 0], black: [0, 0] };
    for (let i = 0; i < wins.length - 1; i++) {
        const whiteMoved = (i % 2 === 0) === whiteFirst;
        const before = whiteMoved ? wins[i] : 100 - wins[i];
        const after = whiteMoved ? wins[i + 1] : 100 - wins[i + 1];
        const side = sums[whiteMoved ? 'white' : 'black'];
        side[0] += winDropAccuracy(before, after, decay);
        side[1]++;
    }
    for (const key of ['white', 'black']) if (sums[key][1]) result[key] = sums[key][0] / sums[key][1] / 100;
    return result;
}

/**
 * Report accuracy for both players from the analysed moves (each with engine `lines`, best line id 1, scores from
 * White's view) and the start position's lines. Falls back to the plain average when the moves have no lines.
 */
export function reportAccuracy(moves, startLines, whiteFirst = true) {
    if (!moves || moves.length === 0) return { white: 0, black: 0 };
    const byWhite = i => (i % 2 === 0) === whiteFirst;
    const best = lines => (lines || []).find(l => l.id === 1) || null;
    if (!moves.some(m => best(m.lines))) {
        return {
            white: gameAccuracy(moves.filter((m, i) => byWhite(i))),
            black: gameAccuracy(moves.filter((m, i) => !byWhite(i))),
        };
    }
    const start = best(startLines);
    const wins = [start ? whiteWinPercent(start) : whiteWinPercent({ type: 'cp', score: 20 })];
    moves.forEach((m, i) => {
        const line = best(m.lines);
        // no engine line after mate (the mover has won), stalemate or an unreadable position (even)
        const san = typeof m.move === 'string' ? m.move : (m.move?.san || '');
        wins.push(line ? whiteWinPercent(line) : san.includes('#') ? (byWhite(i) ? 100 : 0) : 50);
    });
    return accuracyFromWinPercents(wins, ACCURACY_DECAY, whiteFirst);
}

/** Average centipawn loss; moves without a usable number count as 0, negative losses as 0. */
export function averageCpl(moves) {
    if (!moves || moves.length === 0) return 0;
    let sum = 0;
    for (const m of moves) {
        const c = m.centipawnLoss;
        if (Number.isFinite(c)) sum += Math.max(0, c);
    }
    return sum / moves.length;
}

/** Elo from average centipawn loss (centipawns). Fitted curve, clamped to 0..300 centipawns. */
export function eloFromAverageCpl(averageCplCentipawns) {
    const cpl = Math.max(Math.min(averageCplCentipawns, 300), 0) / 100;
    return -958.03125 * Math.pow(cpl, 3) + 3395.605 * Math.pow(cpl, 2) - 4216.92255 * cpl + 2574.1609;
}

/** Inverse of the curve above: the average centipawn loss expected at a rating, in centipawns. */
export function averageCplFromElo(elo) {
    return 100 * 2.09951 * Math.pow(0.998681, Math.max(Math.min(elo, 2800), 100));
}

/**
 * Estimated Elo for one player. With a known rating (the player's own, else the opponent's) the estimate
 * moves away from that rating by how much better or worse the game was than expected at that rating;
 * without any rating it comes from the centipawn loss alone. Always a finite number.
 */
export function estimateElo(gameCpl, rating, backupRating) {
    const cpl = Number.isFinite(gameCpl) ? Math.max(0, gameCpl) : 0;
    const r = parseRating(rating) ?? parseRating(backupRating);
    const fromCpl = eloFromAverageCpl(cpl);
    if (r === null) return fromCpl;
    const diff = cpl - averageCplFromElo(r);
    return r * Math.exp(-0.005 * diff);
}
