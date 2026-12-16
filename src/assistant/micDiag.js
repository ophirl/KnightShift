// Microphone diagnostics: a timestamped log of what the microphone and the coach's voice did, and a
// guided test that finds out whether the phone's microphone hears the coach's own voice and
// whether the person's voice gets through while the coach speaks. Pure helpers plus one runner.

export class MicLog {
    constructor(max = 300) { this.max = max; this.lines = []; this.t0 = Date.now(); }
    add(msg) {
        this.lines.push(`+${((Date.now() - this.t0) / 1000).toFixed(1)}s ${String(msg).replace(/\s+/g, ' ').slice(0, 160)}`);
        if (this.lines.length > this.max) this.lines.shift();
    }
    get size() { return this.lines.length; }
    text() { return this.lines.join('\n'); }
}

const words = t => String(t || '').toLowerCase().match(/[a-z0-9']+/g) || [];

/** What fraction of the heard words are words the coach spoke. */
export function overlap(heard, spoken) {
    const h = words(heard), s = new Set(words(spoken));
    return h.length ? h.filter(w => s.has(w)).length / h.length : 0;
}

/**
 * Turns the three test results into plain findings.
 * quiet / echo / voice: { heard: string, endedEarly: boolean, error?: string }
 */
export function diagnose({ quiet, echo, voice, spokenEcho, spokenVoice = '', keywords = ['banana', 'rocket'] }) {
    const out = [];
    const err = [quiet, echo, voice].map(r => r && r.error).filter(Boolean)[0];
    if (err) out.push(`PROBLEM: the microphone reported an error: ${err}.`);
    out.push(words(quiet.heard).length
        ? `Test 1 (quiet): the microphone heard "${quiet.heard}" with nobody speaking, so background noise is being turned into words.`
        : 'Test 1 (quiet): the microphone heard nothing, as it should.');
    const ov = overlap(echo.heard, spokenEcho);
    if (!words(echo.heard).length) {
        out.push(echo.endedEarly
            ? 'Test 2 (coach speaking, nobody else): the phone STOPPED LISTENING when the coach started speaking. Interrupting cannot work on this phone while the coach talks.'
            : 'Test 2 (coach speaking, nobody else): the microphone heard nothing of the coach. The coach does not hear itself on this phone.');
    } else if (ov >= 0.5) {
        out.push(`Test 2 (coach speaking, nobody else): the microphone heard the coach's own voice ("${echo.heard}", ${Math.round(ov * 100)}% of it the coach's words). The coach DOES hear itself; the app must tell its voice from yours.`);
    } else {
        out.push(`Test 2 (coach speaking, nobody else): the microphone heard "${echo.heard}", which is mostly NOT what the coach said. Echo is being turned into wrong words, which look like a person speaking.`);
    }
    const got = keywords.filter(k => words(voice.heard).includes(k));
    if (got.length) out.push(`Test 3 (you speak over the coach): your words got through (${got.join(', ')}). Interrupting is possible on this phone.`);
    else if (!words(voice.heard).length) out.push(voice.endedEarly
        ? 'Test 3 (you speak over the coach): the phone stopped listening while the coach spoke, so your voice was lost.'
        : 'Test 3 (you speak over the coach): nothing was heard, not even your voice. Either you did not speak, or the phone blocks the microphone while it plays speech.');
    else if (overlap(voice.heard, spokenVoice) < 0.5) out.push(`Test 3 (you speak over the coach): heard "${voice.heard}", which is not what the coach said, so your voice got through (the phone just misheard the words). Interrupting is possible on this phone.`);
    else out.push(`Test 3 (you speak over the coach): heard "${voice.heard}", which is the coach's own sentence and not your test words, so your voice was drowned out by the coach's voice.`);
    return out;
}

/**
 * Runs the three tests. env: { newListener(), speaker, say(text), wait(ms), log(msg) }.
 * Resolves with { findings, results }.
 */
export async function runMicTest(env) {
    const { newListener, speaker, say, wait, log } = env;
    const listenFor = async (ms, speakText) => {
        const l = newListener();
        const res = { heard: '', endedEarly: false };
        let ended = false;
        const startedAt = Date.now();
        l.start({
            continuous: true,
            onResult: t => { res.heard += ' ' + t; log(`test heard final: ${t}`); },
            onInterim: t => { if (t) res.interim = t; },
            onError: m => { res.error = m; log(`test error: ${m}`); },
            onEnd: () => { ended = true; log('test mic ended'); },
        });
        await wait(600);
        if (speakText) {
            log(`test tts: ${speakText}`);
            speaker.speak(speakText);
            const t0 = Date.now();
            while (Date.now() - t0 < ms) {
                await wait(250);
                if (ended && Date.now() - t0 < ms - 800) res.endedEarly = true;
                const sy = speaker.synth;
                if (Date.now() - t0 > 1500 && sy && !sy.speaking && !sy.pending) { await wait(1500); break; }
            }
            speaker.cancel();
        } else {
            await wait(ms);
            if (ended && Date.now() - startedAt < ms - 800) res.endedEarly = true;
        }
        l.abort();
        // interim text counts as heard if the final never arrived
        if (!words(res.heard).length && res.interim) res.heard = res.interim;
        res.heard = res.heard.trim();
        return res;
    };
    const spokenEcho = 'The quick brown fox jumps over the lazy dog near the old stone bridge by the river';
    const spokenVoice = 'Knight to f three develops a piece and controls the centre of the board and prepares to castle early';
    say('Test 1 of 3: stay quiet for 6 seconds.');
    const quiet = await listenFor(6000);
    say('Test 2 of 3: stay quiet while the coach speaks.');
    const echo = await listenFor(15000, spokenEcho);
    say('Test 3 of 3: while the coach speaks, say "banana rocket" out loud, several times.');
    await wait(1500);
    const voice = await listenFor(15000, spokenVoice);
    const findings = diagnose({ quiet, echo, voice, spokenEcho, spokenVoice });
    findings.forEach(f => log(`RESULT ${f}`));
    return { findings, results: { quiet, echo, voice } };
}

/**
 * Gathers the pieces the microphone returns while a person speaks and hands them over as ONE
 * utterance after a pause (the recogniser splits at every short pause, which used to turn one
 * question into several fragments). Timer functions are injectable for tests.
 */
export class UtteranceBuffer {
    constructor(onUtterance, pauseMs = 1400, timers = { set: (f, ms) => setTimeout(f, ms), clear: t => clearTimeout(t) }) {
        this.onUtterance = onUtterance; this.pauseMs = pauseMs; this.timers = timers;
        this.parts = []; this.timer = null;
    }
    get pending() { return this.parts.length > 0; }
    /** A finished piece of speech. */
    add(text) { this.parts.push(String(text).trim()); this.#restart(); }
    /** Still talking (interim words): hold the hand-over. */
    touch() { if (this.pending) this.#restart(); }
    cancel() { this.timers.clear(this.timer); this.timer = null; this.parts = []; }
    #restart() {
        this.timers.clear(this.timer);
        this.timer = this.timers.set(() => {
            const text = this.parts.join(' ').replace(/\s+/g, ' ').trim();
            this.parts = []; this.timer = null;
            if (text) this.onUtterance(text);
        }, this.pauseMs);
    }
}
