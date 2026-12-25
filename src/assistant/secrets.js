// Keys and tokens must never show on screen, go into a question, or land in a saved transcript
// (owner's screenshot 2026-12-20: his Claude key showed in plain text in the coach's question box).
// Pure functions, used by the coach and the transcript writer.

const PATTERNS = [
    { kind: 'anthropic', re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
    { kind: 'anthropic', re: /\bsk-[A-Za-z0-9_-]{30,}/ },
    { kind: 'google', re: /(?:AIza[0-9A-Za-z_-]{35}|AQ\.[0-9A-Za-z_-]{30,}(?:\.[0-9A-Za-z_-]+)*)/ },
    { kind: 'github', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/ },
];

/** The first key or token in the text, as { kind, value }, or null. */
export function findSecret(text) {
    const s = String(text || '');
    for (const { kind, re } of PATTERNS) {
        const m = re.exec(s);
        if (m) return { kind, value: m[0] };
    }
    return null;
}

/** The text with every key or token replaced by "[key removed]". */
export function scrubSecrets(text) {
    let s = String(text ?? '');
    for (const { re } of PATTERNS) s = s.replace(new RegExp(re.source, 'g'), '[key removed]');
    return s;
}
