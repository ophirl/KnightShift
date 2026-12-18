// Game-level numbers shown in the report: accuracy, average centipawn loss and estimated Elo.
// Pure functions (no browser APIs) so they can be unit-tested.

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
