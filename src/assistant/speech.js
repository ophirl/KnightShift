// Speech helpers. The pure parts (sanToSpeech, SpokenTextFilter) are unit-tested in node;
// Speaker and Listener wrap the browser's Web Speech API.

const PIECES = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };

/** "Nxf3+" -> "knight takes f3, check". */
export function sanToSpeech(san) {
    let s = String(san).trim();
    if (/^(O-O-O|0-0-0)/.test(s)) return 'castles queenside' + suffix(s);
    if (/^(O-O|0-0)/.test(s)) return 'castles kingside' + suffix(s);
    const check = suffix(s);
    s = s.replace(/[+#]+$/, '');
    let promo = '';
    const pm = s.match(/=([NBRQ])$/);
    if (pm) { promo = `, promotes to ${PIECES[pm[1]]}`; s = s.slice(0, -2); }
    let who = 'pawn';
    if (/^[NBRQK]/.test(s)) { who = PIECES[s[0]]; s = s.slice(1); }
    const capture = s.includes('x');
    s = s.replace('x', '');
    const dest = s.slice(-2);
    const from = s.slice(0, -2);
    if (who === 'pawn' && capture) return `${from} takes ${dest}${promo}${check}`;
    return `${who}${from ? ' ' + from : ''}${capture ? ' takes' : ' to'} ${dest}${promo}${check}`;
}
function suffix(s) { return s.endsWith('#') ? ', checkmate' : s.endsWith('+') ? ', check' : ''; }

/**
 * Streaming filter: takes text chunks, drops fenced code (even if the fence is split
 * across chunks), strips markdown, and returns complete sentences ready to speak.
 */
/** Split text into sentences (the last may be unfinished). Same rule the speech filter uses. */
// Text that ends "..., 16." or "...: 15.": the part up to the comma or colon, then the move number
const MOVE_NUMBER_AFTER_COMMA = /^([\s\S]*\S[,;:])\s+(\d+\.{1,3})$/;

export function splitSentences(text) {
    const out = [];
    let t = String(text || ''), m;
    let carry = '';
    while ((m = t.match(/^([\s\S]*?[.!?])(\s+|$)/))) {
        const s = (carry + m[1]).trim();
        t = t.slice(m[0].length);
        // "13." and "13..." are move numbers, not sentence ends: keep them with the move that follows
        // (transcripts 2026-12-17T2147, 2026-12-18T1107: the voice paused after "After 13." and "13...")
        if (/(^|\s)\d+\.{1,3}$/.test(s) && t.trim()) {
            // In a list of moves ("15. Bxg6 Qb6, 16. Bd3 ..."), end the piece at the comma before the
            // number, so each move number starts its own sentence and the board can step with it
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
 * The voice must say exactly what the bubble shows. The bubble is cut to the reply limit (limitReply),
 * so a spoken sentence is allowed only while the cut text still has that many sentences
 * (transcript 2026-12-18T2332: the bubble showed four sentences, the voice read on for seven).
 * `index` counts this reply's spoken sentences from 0; `cappedText` is the bubble text at that moment.
 */
export function speakable(index, cappedText) {
    return index < splitSentences(cappedText).length;
}

/**
 * Group sentences into short pages for the speech bubble (about 3 to 4 lines each).
 * A sentence longer than maxChars is cut at a comma or space. Each page records the
 * first and last sentence index it holds, so the bubble can follow the voice.
 */
export function pageSentences(sentences, maxChars = 130, fits = t => t.length <= maxChars) {
    const pieces = [];
    sentences.forEach((s, idx) => {
        let rest = s;
        while (!fits(rest)) {
            // longest run of words that still fits (at least one word)
            const words = rest.split(' ');
            let n = 1;
            while (n < words.length && fits(words.slice(0, n + 1).join(' '))) n++;
            if (n >= words.length) break;
            pieces.push({ text: words.slice(0, n).join(' '), idx });
            rest = words.slice(n).join(' ');
        }
        if (rest) pieces.push({ text: rest, idx });
    });
    const pages = [];
    for (const pc of pieces) {
        const cur = pages[pages.length - 1];
        if (cur && fits(cur.text + ' ' + pc.text)) { cur.text += ' ' + pc.text; cur.last = pc.idx; }
        else pages.push({ text: pc.text, first: pc.idx, last: pc.idx });
    }
    return pages;
}

export class SpokenTextFilter {
    constructor() { this.buf = ''; this.inFence = false; }
    push(chunk) {
        this.buf += chunk;
        let out = '';
        for (;;) {
            if (this.inFence) {
                const i = this.buf.indexOf('```');
                if (i === -1) { this.buf = this.buf.endsWith('`') || this.buf.endsWith('``') ? this.buf.slice(this.buf.search(/`+$/)) : ''; break; }
                this.buf = this.buf.slice(i + 3); this.inFence = false;
            } else {
                const i = this.buf.indexOf('```');
                if (i === -1) {
                    const m = this.buf.match(/`{1,2}$/);
                    const keep = m ? m[0].length : 0;
                    out += this.buf.slice(0, this.buf.length - keep);
                    this.buf = keep ? this.buf.slice(-keep) : '';
                    break;
                }
                out += this.buf.slice(0, i);
                this.buf = this.buf.slice(i + 3); this.inFence = true;
            }
        }
        this.pending = (this.pending || '') + out;
        return this._sentences(false);
    }
    flush() { this.buf = ''; return this._sentences(true); }
    _sentences(final) {
        const res = [];
        let t = this.pending || '';
        let m, carry = '';
        while ((m = t.match(/^([\s\S]*?[.!?])(\s+|$)/)) && (final || m[2] !== '' )) {
            const whole = carry + m[1];
            t = t.slice(m[0].length);
            // "26." and "26..." are move numbers, not sentence ends: keep them with the move that follows, as
            // splitSentences does (screen recording 2026-12-18: the voice said "On screen is 26." then paused)
            if (/(^|\s)\d+\.{1,3}$/.test(whole)) {
                const lead = whole.match(MOVE_NUMBER_AFTER_COMMA);
                if (lead) { const s = clean(lead[1]); if (s) res.push(s); carry = lead[2] + m[2]; } else carry = whole + m[2];
                continue;
            }
            carry = '';
            const s = clean(whole); if (s) res.push(s);
        }
        t = carry + t;
        if (final) { const s = clean(t); if (s) res.push(s); t = ''; }
        this.pending = t;
        return res;
    }
}
/** Make written moves in a reply read aloud like a person says them (Nxd4 -> "knight takes d4"). */
export function speakMoves(text) {
    return String(text).replace(
        /(?<![\w-])(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[NBRQ])?)[+#]?(?![\w])/g,
        m => sanToSpeech(m));
}

function clean(s) {
    return speakMoves(s.replace(/[*_#>~`]+/g, '')).replace(/\s+/g, ' ').trim();
}

/** Score a voice: higher sounds more natural. Pure, so it can be unit-tested. */
export function voiceScore(v, lang = 'en-US') {
    const name = String(v.name || ''), vl = String(v.lang || '').replace('_', '-');
    const l = lang.toLowerCase(), vlow = vl.toLowerCase();
    let sc = 0;
    if (vlow === l) sc += 50; else if (vlow.split('-')[0] === l.split('-')[0]) sc += 30; else return -1;
    if (/natural|neural|online/i.test(name)) sc += 60;
    if (/premium|enhanced|studio|wavenet/i.test(name)) sc += 45;
    if (/google/i.test(name)) sc += 30;
    if (v.localService === false) sc += 10;
    if (/espeak|compact|robot/i.test(name)) sc -= 40;
    return sc;
}
export function rankVoices(voices, lang) {
    return voices.map(v => ({ v, s: voiceScore(v, lang) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s).map(x => x.v);
}

export class Speaker {
    constructor() {
        this.synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
        this.voice = null;      // chosen in memory only, never stored
        this.onVoices = null;
        this.live = 0;          // sentences handed to the voice that have not ended yet
        this.begun = false;     // the voice has started the first of them (it can take seconds to start)
        if (this.synth && this.synth.addEventListener) this.synth.addEventListener('voiceschanged', () => this.#refresh());
        this.#refresh();
    }
    get supported() { return !!this.synth; }
    // true while a sentence is being spoken or queued; does not rely on speechSynthesis.speaking alone,
    // which some phone browsers report wrongly
    get talking() { return (this.live > 0 && this.begun) || !!(this.synth && this.synth.speaking); }
    get voices() { return this.list || []; }
    #refresh() {
        try {
            const lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
            const all = (this.synth && this.synth.getVoices && this.synth.getVoices()) || [];
            this.list = rankVoices(all, lang);
            if (!this.voice || !this.list.includes(this.voice)) this.voice = this.list[0] || null;
            if (this.onVoices) this.onVoices(this.list, this.voice);
        } catch { /* ignore */ }
    }
    setVoice(name) { const v = this.voices.find(x => x.name === name); if (v) this.voice = v; }
    speak(text, onStart) {
        if (!this.synth || !text) return;
        try {
            const u = new SpeechSynthesisUtterance(text);
            u.onstart = () => { this.begun = true; this.#ev(`tts start: ${text.slice(0, 50)}`); if (onStart) try { onStart(); } catch { /* ignore */ } };
            u.onend = () => { this.live = Math.max(0, this.live - 1); if (!this.live) this.begun = false; this.lastEnd = Date.now(); this.#ev('tts end'); };
            u.onerror = e => { this.live = Math.max(0, this.live - 1); if (!this.live) this.begun = false; this.lastEnd = Date.now(); this.#ev(`tts error: ${e && e.error}`); };
            if (this.voice) { u.voice = this.voice; u.lang = this.voice.lang; }
            u.rate = 1.0; u.pitch = 1.0;
            this.live++;
            this.synth.speak(u);
        } catch { /* speech failure must never break the reply */ }
    }
    #ev(m) { try { if (this.onEvent) this.onEvent(m); } catch { /* ignore */ } }
    cancel() { this.live = 0; this.begun = false; if (this.synth) this.synth.cancel(); }
}

/**
 * How closely `heard` matches SOME stretch of `reference`, comparing letters only (0..1).
 * The recogniser garbles the coach's own voice ("Caro-Kann" -> "Car O'Conn", "castling" ->
 * "castle in"), which word matching mistakes for a person. A person talking over the coach
 * does not follow the coach's sentence letter by letter. Approximate substring match (Sellers).
 */
export function echoSimilarity(heard, reference) {
    const letters = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const h = letters(heard), r = letters(reference);
    if (!h.length || !r.length) return 0;
    let prev = new Array(r.length + 1).fill(0);   // free start anywhere in the reference
    for (let i = 1; i <= h.length; i++) {
        const cur = [i];
        for (let j = 1; j <= r.length; j++) {
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (h[i - 1] === r[j - 1] ? 0 : 1));
        }
        prev = cur;
    }
    return 1 - Math.min(...prev) / h.length;
}
/**
 * Drops the coach's own words from the FRONT of a heard utterance (the recogniser sometimes hears the
 * end of the coach's sentence and the person's reply as one piece). Returns what is left ('' if all of it
 * was the coach).
 */
export function stripEchoPrefix(text, reference) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    const letters = t => t.toLowerCase().replace(/[^a-z0-9]/g, '').length;
    for (let k = words.length; k >= 1; k--) {
        const head = words.slice(0, k).join(' ');
        if (letters(head) >= MIN_LETTERS && echoSimilarity(head, reference) >= 0.8) return words.slice(k).join(' ');
    }
    // A garbled echo: the start of the coach's sentence misheard, then a stretch of it heard cleanly, then the
    // person ("capture I have one attack on one of your pieces why could play what", transcript 2026-12-18T1818,
    // where the coach said "Before any capture, ask whether the move uncovers an attack on one of your pieces").
    // The clean stretch is 18+ letters; the few words before it are mostly the coach's own words too.
    const refWords = String(reference || '').toLowerCase().match(/[a-z0-9']+/g) || [];
    const isCoachWord = w => refWords.some(r => r === w || (w.length >= 4 && r.length >= 4 && (r.startsWith(w) || w.startsWith(r))));
    for (let k = words.length - 1; k >= 2; k--) {
        for (let j = 1; j <= Math.min(4, k - 1); j++) {
            const stretch = words.slice(j, k).join(' ');
            if (letters(stretch) < 18 || echoSimilarity(stretch, reference) < 0.9) continue;
            const before = words.slice(0, j).map(w => w.toLowerCase().replace(/[^a-z0-9']/g, ''));
            if (!isCoachWord(before[0]) || before.filter(isCoachWord).length * 2 < before.length) continue;
            return words.slice(k).join(' ');
        }
    }
    return words.join(' ');
}

const SIMILAR_ECHO = 0.6, MIN_LETTERS = 14;
const LOW_ECHO = 0.55, LONG_LETTERS = 25;   // real talk-over scored 0.5 or less, garbled echo 0.6 or more
const letterCount = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '').length;
const longEnough = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '').length >= MIN_LETTERS;

/**
 * True when what the microphone heard is (mostly) the coach's own voice coming back out of the
 * speaker: too short to be a real interruption, or nearly all its words are in the coach's reply.
 */
export function isEcho(heard, reply, minNovel = 2) {
    // "d four" / "d 4" and "d4" are the same square when heard from a recogniser; so are "see one" (c1) and
    // "to be 7" (b7): the recogniser writes the file letter as the word it sounds like
    const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
    const FILE = { be: 'b', bee: 'b', see: 'c', sea: 'c', dee: 'd', gee: 'g' };
    const squares = t => String(t || '').toLowerCase().replace(/\b([a-h]|be|bee|see|sea|dee|gee)\s+(one|two|three|four|five|six|seven|eight|[1-8])\b/g, (m, f, n) => (FILE[f] || f) + (NUM[n] || n));
    const words = t => squares(t).match(/[a-z0-9']+/g) || [];
    const h = words(heard);
    const ref = words(reply);
    const refSet = new Set(ref);
    const near = (a, b) => a === b
        || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)))
        || (a.length >= 5 && b.length >= 5 && editDistance(a, b) <= 1);
    // words that are not the coach's own: the microphone hears the coach and the person at the same
    // time, so a mixed transcript still counts as the person speaking when enough new words are in it
    const novel = h.filter(w => !(refSet.has(w) || ref.some(r => near(w, r))));
    // a one-word command like "stop" is a real interruption unless the coach is saying that word itself
    if (novel.some(w => STOP_WORDS.has(w))) return false;
    // a long sentence that does not follow the coach's words letter by letter is the person, even when each
    // word is one the coach used (transcript 2026-12-17T1847: "my question was what was Black's biggest mistake")
    if (h.length >= 5 && letterCount(heard) >= LONG_LETTERS && echoSimilarity(heard, reply) < LOW_ECHO) return false;
    if (novel.length < minNovel) return true;
    // new-looking words can be the coach's own voice misheard: judge the whole sentence
    return longEnough(heard) && echoSimilarity(heard, reply) >= SIMILAR_ECHO;
}

/**
 * Gentler test for the seconds AFTER the coach stopped talking: only long, coach-like speech counts
 * as echo, so short replies from the person ("okay", "yes please") are never thrown away.
 */
export function isEchoLoose(heard, reply) {
    const words = t => String(t || '').toLowerCase().match(/[a-z0-9']+/g) || [];
    const h = words(heard);
    if (h.length < 4) return false;
    if (h.length >= 5 && letterCount(heard) >= LONG_LETTERS && echoSimilarity(heard, reply) < LOW_ECHO) return false;
    if (longEnough(heard) && echoSimilarity(heard, reply) >= SIMILAR_ECHO) return true;
    const ref = words(reply), refSet = new Set(ref);
    const hit = h.filter(w => refSet.has(w) || ref.some(r => w.length >= 4 && r.length >= 4 && (w.startsWith(r) || r.startsWith(w)))).length;
    return hit / h.length >= 0.6;
}

const STOP_WORDS = new Set(['stop', 'wait', 'pause', 'hold', 'no', 'quiet', 'enough']);

/**
 * The person's words glued behind the coach's own words in one recogniser result ("...seven pounds earlier
 * 14 no I'm not talking"). Returns what follows the coach's words when it is long enough and does not follow
 * the coach's text either, else ''. The coach's still-arriving echo (a garbled tail) scores 0.6 or more.
 */
export function userTail(heard, reference) {
    const words = String(heard || '').trim().split(/\s+/).filter(Boolean);
    const clean = t => t.toLowerCase().replace(/[^a-z0-9]/g, '');
    const r = clean(reference);
    if (words.length < 4 || !r) return '';
    // Sellers rows over the letters of `heard` (free start anywhere in the reference); cost[i] = best edit
    // distance of the first i letters. Record it at each word end to see where the coach's words stop.
    let prev = new Array(r.length + 1).fill(0), letters = 0, end = 0;
    const cost = [0];
    words.forEach((w, wi) => {
        const wl = clean(w);
        for (const ch of wl) {
            const cur = [prev[0] + 1];
            for (let j = 1; j <= r.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ch === r[j - 1] ? 0 : 1));
            prev = cur; letters++;
        }
        cost.push(letters ? Math.min(...prev) : 0);
        const wordCost = cost[wi + 1] - cost[wi];
        // the coach's words go on while the head still matches (0.9) and this word costs under a third of its letters
        if (letters >= MIN_LETTERS && cost[wi + 1] <= 0.1 * letters && wordCost <= 0.34 * wl.length) end = wi + 1;
    });
    if (!end || end === words.length) return '';
    const tail = words.slice(end).join(' ');
    if (words.length - end < 3 || letterCount(tail) < MIN_LETTERS) return '';
    return echoSimilarity(tail, reference) < LOW_ECHO ? tail : '';
}

/**
 * A short fragment heard right after an echo line, where the echo is (nearly) inside it: the recogniser
 * re-heard the coach's own words with a garbled ending ("to B5" then "to be fine", transcript
 * 2026-12-17T1409). Under MIN_LETTERS and without a stop word, so "stop" and longer speech still interrupt.
 */
export function isEchoFragment(heard, previousEcho) {
    const words = String(heard || '').toLowerCase().match(/[a-z0-9']+/g) || [];
    if (!words.length || longEnough(heard) || words.some(w => STOP_WORDS.has(w))) return false;
    return longEnough(previousEcho) ? false : echoSimilarity(previousEcho, heard) >= SIMILAR_ECHO;
}

function editDistance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
}

/** Wait (ms) before reopening the mic after `emptyRuns` listening sessions in a row that heard nothing. */
export function restartDelay(emptyRuns) {
    return Math.min(500 * 2 ** Math.max(0, emptyRuns), 30000);
}

export function listenErrorMessage(code) {
    switch (code) {
        case 'not-allowed': case 'service-not-allowed': return 'Microphone is blocked. Allow it for this site in the browser settings.';
        case 'no-speech': return "I didn't hear anything. Tap the mic and try again.";
        case 'audio-capture': return 'No microphone found.';
        case 'network': return 'Speech recognition needs an internet connection.';
        case 'aborted': return '';
        default: return `Speech recognition problem (${code}).`;
    }
}

export class Listener {
    constructor() {
        const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
        this.SR = SR || null;
        this.rec = null;
    }
    get supported() { return !!this.SR; }
    /** onResult(finalText), onEnd(), onError(message), onInterim(text) */
    start({ onResult, onInterim, onEnd, onError, continuous = false }) {
        if (!this.SR) { onError && onError('Speech recognition is not available in this browser. Type your question instead.'); onEnd && onEnd(); return; }
        const rec = this.rec = new this.SR();
        rec.lang = navigator.language || 'en-US';
        rec.interimResults = true;
        rec.continuous = !!continuous;   // continuous: stays open through pauses, so no restart beeps
        rec.maxAlternatives = 1;
        let finalText = '';
        rec.onresult = e => {
            let interim = '';
            for (let i = e.resultIndex; i < e.results.length; i++) {
                const r = e.results[i];
                if (r.isFinal && continuous) { const t = r[0].transcript.trim(); if (t && onResult) onResult(t); }
                else if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
            }
            onInterim && onInterim(finalText + interim);
        };
        rec.onerror = e => { const m = listenErrorMessage(e.error); if (m && onError) onError(m); };
        rec.onend = () => { this.rec = null; if (finalText.trim() && onResult) onResult(finalText.trim()); onEnd && onEnd(); };
        try { rec.start(); } catch (e) { onError && onError('Could not start the microphone.'); onEnd && onEnd(); }
    }
    stop() { if (this.rec) try { this.rec.stop(); } catch { /* ignore */ } }
    abort() { if (this.rec) try { this.rec.abort(); } catch { /* ignore */ } }
}
