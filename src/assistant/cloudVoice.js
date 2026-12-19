// A natural voice for the coach: Google Cloud Text-to-Speech (Chirp 3 HD voices), with the owner's own
// Google API key. Chosen by the owner (2026-12-18) over an on-phone model and the phone's own voice.
// The key is sent only to texttospeech.googleapis.com, in a header (never in the address).
// Without a key, or when Google refuses, the coach falls back to the phone's own voice (Speaker).
//
// CloudSpeaker has the same shape as Speaker (speak, cancel, talking, lastEnd, synth.speaking/pending),
// so Coach.js does not need to know which voice is talking. VoiceSwitch puts the two together.

export const CLOUD_TTS_URL = 'https://texttospeech.googleapis.com/v1/text:synthesize';
export const CLOUD_VOICES = [
    { name: 'en-US-Chirp3-HD-Charon', label: 'Charon (calm male)' },
    { name: 'en-US-Chirp3-HD-Iapetus', label: 'Iapetus (male)' },
    { name: 'en-US-Chirp3-HD-Achird', label: 'Achird (male)' },
    { name: 'en-GB-Chirp3-HD-Algieba', label: 'Algieba (British male)' },
    { name: 'en-US-Chirp3-HD-Kore', label: 'Kore (female)' },
    { name: 'en-US-Chirp3-HD-Aoede', label: 'Aoede (female)' },
];
export const DEFAULT_CLOUD_VOICE = CLOUD_VOICES[0].name;

/** A Google API key looks like "AIza" and 35 more letters, digits, "-" or "_". */
export function looksLikeGoogleKey(s) { return /^AIza[\w-]{35}$/.test(String(s || '').trim()); }

/** The request for one sentence. The key goes in the X-Goog-Api-Key header, never in the URL. */
export function synthesizeRequest(text, key, { voice = DEFAULT_CLOUD_VOICE, rate = 1.0 } = {}) {
    const lang = String(voice).split('-').slice(0, 2).join('-');
    return {
        url: CLOUD_TTS_URL,
        init: {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
            body: JSON.stringify({ input: { text }, voice: { languageCode: lang, name: voice }, audioConfig: { audioEncoding: 'MP3', speakingRate: rate } }),
        },
    };
}

/** Turns a refused answer into a plain message and says whether the key itself is the problem. */
export function explainFailure(status, body) {
    const msg = String(body?.error?.message || '');
    const reason = JSON.stringify(body?.error?.details || '') + ' ' + String(body?.error?.status || '');
    if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(msg + reason)) return { keyProblem: true, text: 'Google says the voice key is not valid. Paste it again.' };
    if (status === 403 && /SERVICE_DISABLED|has not been used|is disabled/i.test(msg + reason)) return { keyProblem: true, text: 'The Text-to-Speech API is not turned on for this key\'s project. Turn it on in Google Cloud, then try again.' };
    if (status === 403 && /BILLING|billing/i.test(msg + reason)) return { keyProblem: true, text: 'Google needs billing turned on for this project before the voice works (it stays free up to the monthly allowance).' };
    if (status === 403 && /referer|referrer|API_KEY_HTTP_REFERRER_BLOCKED/i.test(msg + reason)) return { keyProblem: true, text: 'The voice key is limited to other websites. Add https://ophirl.github.io/* to its website list.' };
    if (status === 403) return { keyProblem: true, text: 'Google refused the voice key. Check that the key may use the Text-to-Speech API.' };
    if (status === 429) return { keyProblem: false, text: 'Google says the voice was used too much just now. Using the phone voice for this answer.' };
    return { keyProblem: false, text: 'The natural voice did not answer. Using the phone voice for this answer.' };
}

/** Fetches the MP3 for one sentence; resolves to base64 audio, rejects with { keyProblem, text }. */
export async function synthesize(text, key, opts = {}, fetchImpl = globalThis.fetch) {
    const { url, init } = synthesizeRequest(text, key, opts);
    let res;
    try { res = await fetchImpl(url, { ...init, signal: opts.signal }); }
    catch (e) { if (e && e.name === 'AbortError') throw e; throw { keyProblem: false, text: 'The natural voice could not be reached. Using the phone voice for this answer.' }; }
    let body = null;
    try { body = await res.json(); } catch { /* not JSON */ }
    if (!res.ok) throw explainFailure(res.status, body);
    if (!body || !body.audioContent) throw { keyProblem: false, text: 'The natural voice sent no sound. Using the phone voice for this answer.' };
    return body.audioContent;
}

// Half a second of silence (WAV), played on a tap so the phone lets the page play sound later.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

/** Speaks sentences with Google's voice, one after another, fetching ahead while one plays. */
export class CloudSpeaker {
    #key = null;
    #queue = [];        // sentences waiting: { text, onStart, audio: Promise<base64> }
    #playing = false;
    #gen = 0;           // bumps on cancel, so late answers are dropped
    #abort = null;
    #audio = null;
    constructor({ fetchImpl, makeAudio } = {}) {
        this.fetchImpl = fetchImpl || ((...a) => globalThis.fetch(...a));
        this.makeAudio = makeAudio || (() => new Audio());
        this.voice = DEFAULT_CLOUD_VOICE;
        this.rate = 1.0;
        this.live = 0; this.begun = false; this.lastEnd = 0;
        this.onEvent = null;
        this.onFail = null;     // (sentence, onStart, failure) => void: the switch speaks it with the phone voice
    }
    get ready() { return !!this.#key; }
    get supported() { return this.ready; }
    get talking() { return (this.live > 0 && this.begun) || this.#playing; }
    get synth() { const self = this; return { get speaking() { return self.#playing; }, get pending() { return self.#queue.length > 0; } }; }
    setKey(k) { this.#key = k || null; }
    #el() { if (!this.#audio) this.#audio = this.makeAudio(); return this.#audio; }
    /** Call from a tap: phones only let a page start sound after the person has touched it. */
    unlock() { try { const a = this.#el(); if (this.#playing) return; a.src = SILENCE; const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } }
    speak(text, onStart) {
        if (!text || !this.#key) return;
        if (!this.#abort) this.#abort = new AbortController();
        const gen = this.#gen;
        const audio = synthesize(text, this.#key, { voice: this.voice, rate: this.rate, signal: this.#abort.signal }, this.fetchImpl);
        audio.catch(() => {}); // handled when its turn comes
        this.live++;
        this.#queue.push({ text, onStart, audio, gen });
        if (!this.#playing) this.#next();
    }
    async #next() {
        const item = this.#queue.shift();
        if (!item) { this.#playing = false; return; }
        this.#playing = true;
        let b64;
        try { b64 = await item.audio; }
        catch (e) {
            if (item.gen !== this.#gen) return;
            // this sentence and every one after it in this answer go to the phone voice, in order
            const rest = [item, ...this.#queue.splice(0)];
            this.live = 0; this.begun = false; this.#playing = false;
            if (e && e.name === 'AbortError') return;
            this.#ev(`tts error: cloud: ${e && e.text}`);
            for (const r of rest) if (this.onFail) this.onFail(r.text, r.onStart, e);
            return;
        }
        if (item.gen !== this.#gen) return;
        const a = this.#el();
        const done = why => {
            if (item.gen !== this.#gen) return;
            a.onplaying = a.onended = a.onerror = null;
            this.live = Math.max(0, this.live - 1); if (!this.live) this.begun = false;
            this.lastEnd = Date.now(); this.#ev(why);
            this.#next();
        };
        a.onplaying = () => {
            if (item.gen !== this.#gen || item.started) return;
            item.started = true; this.begun = true;
            this.#ev(`tts start: ${item.text.slice(0, 50)}`);
            if (item.onStart) try { item.onStart(); } catch { /* ignore */ }
        };
        a.onended = () => done('tts end');
        a.onerror = () => done('tts error: cloud audio could not play');
        a.src = `data:audio/mpeg;base64,${b64}`;
        try { const p = a.play(); if (p && p.catch) p.catch(() => done('tts error: cloud audio blocked (tap the page once)')); }
        catch { done('tts error: cloud audio could not play'); }
    }
    cancel() {
        this.#gen++;
        if (this.#abort) { try { this.#abort.abort(); } catch { /* ignore */ } this.#abort = null; }
        // items still queued carry the old generation, so a late answer for them is dropped
        this.#queue = [];
        if (this.#audio) { try { this.#audio.pause(); } catch { /* ignore */ } this.#audio.onplaying = this.#audio.onended = this.#audio.onerror = null; }
        if (this.#playing || this.live) this.lastEnd = Date.now();
        this.#playing = false; this.live = 0; this.begun = false;
    }
    #ev(m) { try { if (this.onEvent) this.onEvent(m); } catch { /* ignore */ } }
}

/**
 * One voice for the coach: Google's when a voice key is set and working, else the phone's.
 * Exposes the Speaker shape; talking/lastEnd/synth combine both, so echo and turn-taking stay right
 * even when an answer switches to the phone voice half-way.
 */
export class VoiceSwitch {
    constructor(phone, cloud) {
        this.phone = phone; this.cloud = cloud;
        this.onFallback = null;   // (message) => void
        this.cloudOff = false;    // a key problem: stay on the phone voice until a new key
        this.answerOnPhone = false;   // a sentence failed: the rest of this answer uses the phone voice, so the two never overlap
        cloud.onFail = (text, onStart, failure) => {
            if (failure && failure.keyProblem) this.cloudOff = true;
            this.answerOnPhone = true;
            if (this.onFallback && !this._told) { this._told = true; try { this.onFallback(failure && failure.text); } catch { /* ignore */ } }
            phone.speak(text, onStart);
        };
    }
    get usingCloud() { return this.cloud.ready && !this.cloudOff; }
    setCloudKey(k) { this.cloud.setKey(k); this.cloudOff = false; }
    set onEvent(f) { this.phone.onEvent = f; this.cloud.onEvent = f; }
    get onEvent() { return this.phone.onEvent; }
    set onVoices(f) { this.phone.onVoices = f; }
    get onVoices() { return this.phone.onVoices; }
    get voices() { return this.phone.voices; }
    get voice() { return this.phone.voice; }
    setVoice(n) { this.phone.setVoice(n); }
    get supported() { return this.phone.supported || this.usingCloud; }
    get talking() { return !!(this.phone.talking || this.cloud.talking); }
    get lastEnd() { return Math.max(this.phone.lastEnd || 0, this.cloud.lastEnd || 0); }
    get synth() {
        const p = this.phone.synth, c = this.cloud.synth;
        if (!p && !this.usingCloud) return null;
        return { get speaking() { return !!((p && p.speaking) || c.speaking); }, get pending() { return !!((p && p.pending) || c.pending); } };
    }
    unlock() { this.cloud.unlock(); }
    speak(text, onStart) {
        if (this.usingCloud && !this.answerOnPhone) this.cloud.speak(text, onStart);
        else this.phone.speak(text, onStart);
    }
    /** Ends what is being said; the next answer tries Google's voice again (unless the key was refused). */
    cancel() { this.cloud.cancel(); this.phone.cancel(); this.answerOnPhone = false; this._told = false; }
}
