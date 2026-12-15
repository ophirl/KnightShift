// Win chances ("expected points") like chess.com's move review: each move is judged by how much
// it lowers the mover's chance of winning, not by raw centipawns. Pure functions, no browser APIs.

// Lichess uses 0.00368208. chess.com judges club players on a flatter curve (a pawn matters less to them);
// 0.0031 reproduces chess.com's inaccuracy/mistake split on a reviewed 700-rated game (fitted on one game).
export const WIN_STEEPNESS = 0.0031;

/** Mover's chance to win, 0 to 100, from a White-view centipawn score. */
export function winPercent(scoreCp, moverIsBlack) {
    const cp = scoreCp * (moverIsBlack ? -1 : 1);
    return 50 + 50 * (2 / (1 + Math.exp(-WIN_STEEPNESS * cp)) - 1);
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

const ORDER = ['perfect', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

/**
 * Judges a move over the last few search depths instead of only the deepest one.
 * prev / cur / alt are engine lines carrying `history: [{depth, score, type}]` (scores from White's view);
 * alt is the line of the position that matches the move played (or null). Returns null when fewer than two
 * common depths are known (for example an online result), so the caller falls back to the single score.
 * The verdict used is the mildest of the depths: a move is only called a blunder when every one of the
 * last depths agrees. `stable` says whether all depths gave the same label.
 */
export function stableLoss(prev, cur, alt, moverIsBlack, window = 3) {
    const hist = l => new Map(((l && l.history) || []).filter(h => h.type === 'cp').map(h => [h.depth, h.score]));
    const hp = hist(prev), hc = hist(cur), ha = alt ? hist(alt) : null;
    const depths = [...hp.keys()].filter(d => hc.has(d) && (!ha || ha.has(d))).sort((a, b) => b - a).slice(0, window);
    if (depths.length < 2) return null;
    const losses = depths.map(d => Math.min(
        expectedPointsLoss(hp.get(d), hc.get(d), moverIsBlack),
        expectedPointsLoss(hp.get(d), ha ? ha.get(d) : hc.get(d), moverIsBlack)));
    const labels = losses.map(labelForLoss);
    const loss = Math.min(...losses);
    return { loss, label: labelForLoss(loss), stable: labels.every(l => l === labels[0]), depths, labels };
}
export { ORDER };
