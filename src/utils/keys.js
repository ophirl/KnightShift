/** True when a key press is typing into a field, so board shortcuts (arrows, F) must not act on it. */
export function isTypingTarget(t) {
    if (!t) return false;
    const tag = (t.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') return !['checkbox', 'radio', 'button', 'range', 'submit', 'reset'].includes(String(t.type || 'text').toLowerCase());
    return !!t.isContentEditable;
}
