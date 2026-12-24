// Browser test of the natural voice (Google Cloud Text-to-Speech) with fake Google and Anthropic APIs:
// no real keys and no cost. Checks that the voice key opens the voice, each sentence of a reply is sent to
// Google with the key in the header (never in the address), the phone voice stays quiet while Google's
// plays, a refused key falls back to the phone voice with a plain message, and the key is not stored
// unless "Remember" is ticked.
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const KEY = 'sk-ant-TESTKEY-0000000000000000000000000000';
const VKEY = 'AIzaTESTVOICEKEY000000000000000000000000'.slice(0, 39);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const ev = (t, o) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...o })}\n\n`;
const reply = text => ev('message_start', { message: { usage: { input_tokens: 5 } } })
    + ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
    + ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } })
    + ev('content_block_stop', { index: 0 })
    + ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } })
    + ev('message_stop', {});

// a fifth of a second of silence as a real WAV, so the browser can play it
function silentWav() {
    const n = 1600, b = Buffer.alloc(44 + n);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24);
    b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
    b.fill(128, 44);
    return b.toString('base64');
}

const failures = [];
const fail = (where, msg) => { failures.push(`${where}: ${msg}`); console.log(`FAIL ${where}: ${msg}`); };
const ok = (where, msg) => console.log(`ok   ${where}: ${msg}`);

(async () => {
    if (VKEY.length !== 39) throw new Error('test key must be 39 characters');
    const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
    const page = await (await browser.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    let ttsMode = 'ok';
    const tts = [];
    await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    await page.route('**/*', route => {
        const req = route.request(), url = req.url();
        if (url.startsWith('https://texttospeech.googleapis.com/')) {
            if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
            const h = req.headers();
            tts.push({ url, key: h['x-goog-api-key'], body: JSON.parse(req.postData() || '{}'), anthropic: JSON.stringify(h).includes(KEY) || (req.postData() || '').includes(KEY) });
            if (ttsMode === 'bad') return route.fulfill({ status: 400, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }) });
            return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ audioContent: silentWav() }) });
        }
        if (url.startsWith('https://api.anthropic.com/')) {
            if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
            return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: reply('Queen to h5 attacks f7. Bishop to c4 adds a second attacker. Queen takes f7 is mate.') });
        }
        if (url.includes(VKEY)) fail('voice key', `the voice key was sent to ${new URL(url).host}`);
        return route.fallback();
    });
    await page.addInitScript(() => {
        // the phone voice counts what it is asked to say
        window.__phoneSaid = [];
        const synth = { speaking: false, pending: false, speak(u) { window.__phoneSaid.push(u.text); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 5); }, cancel() {}, getVoices() { return []; }, addEventListener() {} };
        Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
        window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    });

    const askAndWait = async () => {
        await page.click('.tab-button[data-tab="coach"]');
        await page.fill('#coach-text', 'how did it end?');
        await page.press('#coach-text', 'Enter');
        await page.waitForFunction(() => /Tokens/.test(document.getElementById('coach-status').innerText) || document.getElementById('coach-status').classList.contains('error'), null, { timeout: 20000 });
        await page.waitForTimeout(2500);
    };

    try {
        await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
        await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
        await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
        await page.click('.tab-button[data-tab="coach"]');
        await page.fill('#coach-key', KEY);
        await page.click('#coach-use-key').catch(() => {});
        await page.waitForSelector('#coach-controls:not([hidden])', { timeout: 5000 });

        await page.click('.tab-button[data-tab="settings"]'); // the voice key lives in Settings on phones
        await page.click('.coach-voice-toggle'); // behind "Voice key and mic test"
        if (await page.isVisible('#coach-cloud-row') && !(await page.isVisible('#coach-cloud-on'))) ok('voice key', 'the voice key field shows before a key is set');
        else fail('voice key', 'the voice key field is not showing');
        await page.fill('#coach-voicekey', VKEY);
        await page.waitForSelector('#coach-cloud-on:not([hidden])', { timeout: 3000 }).catch(() => {});
        if (await page.isVisible('#coach-cloud-on') && !(await page.isVisible('#coach-cloud-row'))) ok('voice key', 'pasting the key turns the natural voice on');
        else fail('voice key', 'pasting the key did not turn the natural voice on');
        const stored = await page.evaluate(k => { const w = []; for (let i = 0; i < localStorage.length; i++) if ((localStorage.getItem(localStorage.key(i)) || '').includes(k)) w.push(localStorage.key(i)); if (document.documentElement.outerHTML.includes(k)) w.push('page'); return w; }, VKEY);
        if (stored.length) fail('voice key', `kept without "Remember": ${stored.join(', ')}`); else ok('voice key', 'not stored unless Remember is ticked');

        await askAndWait();
        const texts = tts.map(r => r.body.input && r.body.input.text);
        if (tts.length >= 3) ok('natural voice', `${tts.length} sentences sent to Google in order`); else fail('natural voice', `expected 3 sentences, got ${tts.length}: ${JSON.stringify(texts)}`);
        if (tts.some(r => r.key !== VKEY)) fail('voice key', 'a request went without the key header');
        else if (tts.some(r => r.url.includes(VKEY))) fail('voice key', 'the key was put in the address');
        else if (tts.some(r => r.anthropic)) fail('key handling', 'the Anthropic key was sent to Google');
        else ok('voice key', 'travels only in the X-Goog-Api-Key header to Google');
        if (texts.length && /queen/i.test(texts[0]) && /mate/i.test(texts[texts.length - 1])) ok('natural voice', 'sentences go in reply order');
        else fail('natural voice', `order: ${JSON.stringify(texts)}`);
        const phone = await page.evaluate(() => window.__phoneSaid.length);
        if (phone === 0) ok('natural voice', 'the phone voice stays quiet'); else fail('natural voice', `the phone voice also spoke ${phone} sentence(s)`);

        ttsMode = 'bad'; tts.length = 0;
        await askAndWait();
        await page.click('.tab-button[data-tab="coach"]');
        const said = await page.evaluate(() => window.__phoneSaid.slice());
        const st = await page.$eval('#coach-status', el => el.innerText);
        if (said.length >= 3) ok('fallback', 'a refused key falls back to the phone voice for the whole reply'); else fail('fallback', `phone voice said ${said.length} sentence(s)`);
        if (/not valid/i.test(st)) ok('fallback', 'the reason is shown in plain words'); else fail('fallback', `status was "${st}"`);

        await page.click('.tab-button[data-tab="settings"]');
        await page.click('#coach-forget-voicekey');
        if (await page.isVisible('#coach-cloud-row')) ok('voice key', 'Forget brings the key field back'); else fail('voice key', 'Forget did not bring the key field back');
    } catch (e) {
        fail('natural voice', e.message.split('\n')[0]);
    }
    if (pageErrors.length) fail('page', pageErrors.join(' | '));
    await browser.close();
    console.log(failures.length ? `${failures.length} natural voice check(s) FAILED` : 'natural voice browser tests passed');
    process.exit(failures.length ? 1 : 0);
})();
