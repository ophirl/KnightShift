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
