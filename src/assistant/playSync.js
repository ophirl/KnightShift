// Keeps the board in step with the coach's voice during a `play` line.
// Given the sentences the coach is speaking and the moves of the line, work out in which spoken
// sentence each move is named, so the board can show a move when the coach begins that sentence.

const tokens = t => String(t || '').toLowerCase().match(/[a-z0-9]+/g) || [];

/**
 * sentences: the spoken sentences in order. steps: [{ to: 'g6', castle?: true }].
 * Returns an array with one sentence index per step, or null when the line cannot be found in the speech
 * (the caller then falls back to a fixed pace). A step whose move is not named gets the sentence of the
 * move before it.
 */
export function planPlaySync(sentences, steps, window = 14) {
    if (!steps.length) return null;
    const words = [];
    sentences.forEach((t, s) => tokens(t).forEach(w => words.push({ w, s })));
    const hit = (step, w) => (step.castle ? /^castle/.test(w) : w === String(step.to).toLowerCase());
    let best = null;
    for (let k = 0; k < words.length; k++) {
        if (!hit(steps[0], words[k].w)) continue;
        const at = [words[k].s];
        let pos = k, real = 0;
        for (let i = 1; i < steps.length; i++) {
            let found = -1;
            for (let j = pos + 1; j < words.length && j <= pos + window; j++) if (hit(steps[i], words[j].w)) { found = j; break; }
            if (found < 0) { at.push(at[at.length - 1]); continue; }   // not named: stays with the move before
            pos = found; real++; at.push(words[found].s);
        }
        if (!best || real > best.real) best = { at, real };
        if (real === steps.length - 1) break;   // the whole line is named from here
    }
    if (!best) return null;
    if (steps.length > 1 && best.real < 1) return null;
    return best.at;
}
