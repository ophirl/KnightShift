// Win chances ("expected points") like chess.com's move review: each move is judged by how much
// it lowers the mover's chance of winning, not by raw centipawns. Pure functions, no browser APIs.

/** Mover's chance to win, 0 to 100, from a White-view centipawn score. */
export function winPercent(scoreCp, moverIsBlack) {
    const cp = scoreCp * (moverIsBlack ? -1 : 1);
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Chance of winning lost by a move, as expected points (0 to 1). Never negative. */
export function expectedPointsLoss(prevScoreCp, scoreCp, moverIsBlack) {
    return Math.max(0, (winPercent(prevScoreCp, moverIsBlack) - winPercent(scoreCp, moverIsBlack)) / 100);
}

/** Highest expected-points loss for each label (chess.com's published bands). */
export const LOSS_LIMITS = { perfect: 0.005, excellent: 0.02, good: 0.05, inaccuracy: 0.10, mistake: 0.20 };

export function labelForLoss(loss) {
    for (const [type, limit] of Object.entries(LOSS_LIMITS)) if (loss <= limit) return type;
    return 'blunder';
}

/** Per-move accuracy 0..1 from expected-points loss (the same curve Lichess uses). */
export function moveAccuracy(loss) {
    const pct = 103.1668 * Math.exp(-0.04354 * loss * 100) - 3.1669;
    return Math.min(1, Math.max(0, pct / 100));
}
