/** Words for a game row in the list, read out by screen readers and shown on a long press (title). */
const RESULT_WORDS = { win: 'Won', loss: 'Lost', draw: 'Draw' };

export function resultWord(result) {
    return RESULT_WORDS[result] || 'Unknown result';
}

export function timeWord(timeControl) {
    const t = String(timeControl || '').toLowerCase();
    return ['bullet', 'blitz', 'rapid', 'classical', 'daily'].includes(t) ? t[0].toUpperCase() + t.slice(1) : 'Other time control';
}

/** "Won against GM_dmitrij (3157), Blitz" */
export function gameLabel(result, opponentName, opponentRating, timeControl) {
    const who = String(opponentName || 'unknown player');
    // A PGN without ratings gives 0 or "?": leave the rating out rather than say "(0)"
    const r = String(opponentRating ?? '').trim();
    const rating = r && r !== '0' && r !== '?' && r !== '-' ? ` (${r})` : '';
    const verb = result === 'draw' ? 'Draw with' : `${resultWord(result)} against`;
    return `${result in RESULT_WORDS ? verb : 'Game against'} ${who}${rating}, ${timeWord(timeControl)}`;
}

/**
 * Short date for a game row: "Today", "Yesterday", "Dec 12", or "Dec 12, 2025" for another year.
 * @param {number} endTimeSec seconds since 1970 (Chess.com end_time, Lichess lastMoveAt / 1000)
 */
export function shortDate(endTimeSec, now = new Date()) {
    const t = Number(endTimeSec);
    if (!Number.isFinite(t) || t <= 0) return '';
    const d = new Date(t * 1000);
    const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    const opts = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en-US', opts);
}

/** Full moves in a game, from a PGN or a bare move list ("e4 e5 Nf3"). 0 when unknown. */
export function moveCount(pgnOrMoves) {
    const body = String(pgnOrMoves || '')
        .replace(/^\s*\[.*\]\s*$/gm, ' ')
        .replace(/\{[^}]*\}/g, ' ')
        .replace(/\d+\.+/g, ' ');
    const plies = body.split(/\s+/).filter(t => /^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O)/.test(t)).length;
    return Math.ceil(plies / 2);
}

/** The second line of a game row: "Rapid 10 min · White · 4 moves". Unknown parts are left out. */
export function gameMeta({ timeControl, time, isWhite, moves, accuracy }) {
    const known = ['bullet', 'blitz', 'rapid', 'classical', 'daily'].includes(String(timeControl).toLowerCase());
    const minutes = time >= 60000 ? ` ${Math.round(time / 60000)} min` : '';
    return [
        known ? timeWord(timeControl) + minutes : '',
        isWhite ? 'White' : 'Black',
        moves ? `${moves} move${moves === 1 ? '' : 's'}` : '',
        accuracy && accuracy !== '-' ? `${accuracy}%` : ''
    ].filter(Boolean).join(' · ');
}
