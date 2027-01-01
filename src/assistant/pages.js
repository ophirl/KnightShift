// Cuts the coach's reply into short pages for the speech bubble. Pure functions, unit-tested in node.

// Text that ends "..., 16." or "...: 15.": the part up to the comma or colon, then the move number
const MOVE_NUMBER_AFTER_COMMA = /^([\s\S]*\S[,;:])\s+(\d+\.{1,3})$/;

/** Split text into sentences (the last may be unfinished). */
export function splitSentences(text) {
    const out = [];
    let t = String(text || ''), m;
    let carry = '';
    while ((m = t.match(/^([\s\S]*?[.!?])(\s+|$)/))) {
        const s = (carry + m[1]).trim();
        t = t.slice(m[0].length);
        // "13." and "13..." are move numbers, not sentence ends: keep them with the move that follows
        // (transcripts 2026-12-17T2147, 2026-12-18T1107: the coach paused after "After 13." and "13...")
        if (/(^|\s)\d+\.{1,3}$/.test(s) && t.trim()) {
            // In a list of moves ("15. Bxg6 Qb6, 16. Bd3 ..."), end the piece at the comma before the
            // number, so each move number starts its own sentence
            const lead = s.match(MOVE_NUMBER_AFTER_COMMA);
            if (lead) { out.push(lead[1].trim()); carry = lead[2] + ' '; } else carry = s + ' ';
            continue;
        }
        carry = '';
        if (s) out.push(s);
    }
    if ((carry + t).trim()) out.push((carry + t).trim());
    return out;
}

/**
 * Group sentences into short pages for the speech bubble (about 3 to 4 lines each).
 * A sentence longer than maxChars is cut at a space.
 */
export function pageSentences(sentences, maxChars = 130, fits = t => t.length <= maxChars) {
    const pieces = [];
    sentences.forEach(s => {
        let rest = s;
        while (!fits(rest)) {
            // longest run of words that still fits (at least one word)
            const words = rest.split(' ');
            let n = 1;
            while (n < words.length && fits(words.slice(0, n + 1).join(' '))) n++;
            if (n >= words.length) break;
            pieces.push(words.slice(0, n).join(' '));
            rest = words.slice(n).join(' ');
        }
        if (rest) pieces.push(rest);
    });
    const pages = [];
    for (const pc of pieces) {
        const cur = pages[pages.length - 1];
        if (cur && fits(cur.text + ' ' + pc)) cur.text += ' ' + pc;
        else pages.push({ text: pc });
    }
    return pages;
}
