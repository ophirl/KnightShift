// The natural voice (Google Cloud Text-to-Speech) and its fallback to the phone voice.
// No network: fetch and the audio player are fakes.
import assert from 'node:assert/strict';
import { synthesizeRequest, synthesize, explainFailure, looksLikeGoogleKey, CloudSpeaker, VoiceSwitch, CLOUD_TTS_URL } from '../src/assistant/cloudVoice.js';

let fails = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const KEY = 'AIza' + 'x'.repeat(35);
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));

class FakeAudio {
    static log = [];
    play() { FakeAudio.log.push(this.src.slice(0, 30)); setTimeout(() => { this.onplaying && this.onplaying(); setTimeout(() => this.onended && this.onended(), 5); }, 1); return Promise.resolve(); }
    pause() { FakeAudio.log.push('pause'); }
}
const okFetch = (calls, delay = () => 1) => async (url, init) => {
    calls.push({ url, init });
    const text = JSON.parse(init.body).input.text;
    await tick(delay(text));
    if (init.signal && init.signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
    return { ok: true, status: 200, json: async () => ({ audioContent: Buffer.from(text).toString('base64') }) };
};
const fakePhone = () => ({ said: [], speak(x, s) { this.said.push(x); s && s(); }, cancel() {}, talking: false, lastEnd: 0, synth: { speaking: false, pending: false }, supported: true, voices: [] });

t('the key goes in a header to Google only, never in the address', () => {
    const r = synthesizeRequest('Knight to f3.', KEY, { voice: 'en-GB-Chirp3-HD-Algieba' });
    assert.equal(r.url, CLOUD_TTS_URL);
    assert.ok(!r.url.includes(KEY));
    assert.equal(r.init.headers['X-Goog-Api-Key'], KEY);
    const body = JSON.parse(r.init.body);
    assert.deepEqual(body.voice, { languageCode: 'en-GB', name: 'en-GB-Chirp3-HD-Algieba' });
    assert.equal(body.audioConfig.audioEncoding, 'MP3');
    assert.ok(!r.init.body.includes(KEY));
});
t('Google API keys are recognised', () => {
    assert.ok(looksLikeGoogleKey(KEY)); assert.ok(!looksLikeGoogleKey('sk-ant-abc')); assert.ok(!looksLikeGoogleKey(''));
});
t('refusals become plain messages; key problems are marked', () => {
    assert.ok(explainFailure(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }).keyProblem);
    assert.match(explainFailure(403, { error: { message: 'Cloud Text-to-Speech API has not been used in project 1 before or it is disabled.' } }).text, /not turned on/);
    assert.match(explainFailure(403, { error: { message: 'Requests from referer https://x/ are blocked.' } }).text, /ophirl\.github\.io/);
    assert.match(explainFailure(403, { error: { message: 'This API method requires billing to be enabled.' } }).text, /billing/);
    assert.equal(explainFailure(429, {}).keyProblem, false);
    assert.equal(explainFailure(500, {}).keyProblem, false);
});
t('synthesize returns the audio, and rejects with a message on refusal or no network', async () => {
    assert.equal(await synthesize('Hi.', KEY, {}, okFetch([])), Buffer.from('Hi.').toString('base64'));
    await assert.rejects(synthesize('Hi.', KEY, {}, async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'API key not valid' } }) })), e => e.keyProblem === true);
    await assert.rejects(synthesize('Hi.', KEY, {}, async () => { throw new TypeError('Failed to fetch'); }), e => e.keyProblem === false && /could not be reached/.test(e.text));
});
t('sentences play in order, each start reported, fetched ahead while one plays', async () => {
    FakeAudio.log = [];
    const calls = [], started = [];
    const c = new CloudSpeaker({ fetchImpl: okFetch(calls, txt => txt === 'One.' ? 20 : 1), makeAudio: () => new FakeAudio() });
    c.setKey(KEY);
    c.speak('One.', () => started.push(1)); c.speak('Two.', () => started.push(2)); c.speak('Three.', () => started.push(3));
    assert.equal(calls.length, 3, 'all three requested at once');
    assert.ok(c.synth.speaking || c.synth.pending, 'counts as speaking while the first is fetched');
    await tick(80);
    assert.deepEqual(started, [1, 2, 3]);
    assert.ok(!c.talking && !c.synth.speaking && !c.synth.pending);
    assert.ok(c.lastEnd > 0);
});
t('cancel stops at once and drops late answers', async () => {
    FakeAudio.log = [];
    const started = [];
    const c = new CloudSpeaker({ fetchImpl: okFetch([], () => 15), makeAudio: () => new FakeAudio() });
    c.setKey(KEY);
    c.speak('One.', () => started.push(1)); c.speak('Two.', () => started.push(2));
    c.cancel();
    await tick(60);
    assert.deepEqual(started, []);
    assert.ok(!c.talking && !c.synth.pending);
});
t('without a key, or after a refused key, the phone voice speaks', async () => {
    const phone = fakePhone();
    const sw = new VoiceSwitch(phone, new CloudSpeaker({ fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'API key not valid' } }) }), makeAudio: () => new FakeAudio() }));
    sw.speak('Plain.');
    assert.deepEqual(phone.said, ['Plain.']);
    let told = [];
    sw.onFallback = m => told.push(m);
    sw.setCloudKey(KEY);
    assert.ok(sw.usingCloud);
    sw.speak('One.'); sw.speak('Two.');
    await tick(20);
    assert.deepEqual(phone.said, ['Plain.', 'One.', 'Two.'], 'the failed answer is spoken in order by the phone');
    assert.equal(told.length, 1); assert.match(told[0], /not valid/);
    assert.ok(!sw.usingCloud, 'a refused key stays off until a new key');
    sw.cancel(); sw.speak('Three.');
    assert.equal(phone.said.at(-1), 'Three.');
    sw.setCloudKey(KEY); assert.ok(sw.usingCloud, 'a new key turns it back on');
});
t('a network failure moves only that answer to the phone voice', async () => {
    const phone = fakePhone();
    let down = true;
    const sw = new VoiceSwitch(phone, new CloudSpeaker({ fetchImpl: async (u, i) => { if (down) throw new TypeError('offline'); return okFetch([])(u, i); }, makeAudio: () => new FakeAudio() }));
    sw.setCloudKey(KEY);
    sw.speak('One.'); await tick(10); sw.speak('Two.');
    await tick(10);
    assert.deepEqual(phone.said, ['One.', 'Two.']);
    assert.ok(sw.usingCloud, 'the key still counts');
    down = false; sw.cancel();
    const started = []; sw.speak('Three.', () => started.push(3)); await tick(30);
    assert.deepEqual(started, [3]); assert.deepEqual(phone.said, ['One.', 'Two.'], 'next answer uses Google again');
});
t('the switch reports talking and speaking from both voices', () => {
    const phone = fakePhone(); phone.talking = true; phone.synth = { speaking: true, pending: false }; phone.lastEnd = 5;
    const sw = new VoiceSwitch(phone, new CloudSpeaker({ fetchImpl: okFetch([]), makeAudio: () => new FakeAudio() }));
    assert.ok(sw.talking && sw.synth.speaking && sw.lastEnd === 5 && sw.supported);
});

for (const [name, fn] of tests) { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message); } }
if (fails) { console.log(`${fails} failed`); process.exit(1); }
