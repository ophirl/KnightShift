// Browser test of the coach with a fake Google Gemini API: no real key and no cost.
// A good reply must show in the conversation, and every kind of API failure must show as an error
// (never as a silent or "successful" turn). Also checks key-handling rules:
// the key goes only to generativelanguage.googleapis.com in the x-goog-api-key header, and is never put in the URL or DOM.
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const KEY = 'AIzaTESTKEY0000000000000000000000000000';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const ev = o => `data: ${JSON.stringify(o)}\n\n`;
const reply = text => ev({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 9 } });

const failures = [];
const fail = (where, msg) => { failures.push(`${where}: ${msg}`); console.log(`FAIL ${where}: ${msg}`); };
const ok = (where, msg) => console.log(`ok   ${where}: ${msg}`);

(async () => {
    const browser = await chromium.launch();
    const page = await (await browser.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    let mode = 'ok';
    const seen = [];
    await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    await page.route('**/*', route => {
        const url = route.request().url();
        if (!url.startsWith('https://generativelanguage.googleapis.com/')) {
            // the key must never travel anywhere else
            const req = route.request();
            const leaked = url.includes(KEY) || JSON.stringify(req.headers()).includes(KEY) || (req.postData() || '').includes(KEY);
            if (leaked) fail('key handling', `the key was sent to ${new URL(url).host}`);
            return route.fallback();
        }
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
        seen.push({ url, key: req.headers()['x-goog-api-key'] });
        if (mode === 'ok') return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: reply('Your bishop and queen both aim at f7, the weakest square.') });
        if (mode === '400auth') return route.fulfill({ status: 400, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }) });
        if (mode === '503') return route.fulfill({ status: 503, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ error: { code: 503, message: 'Service unavailable' } }) });
        if (mode === '429') return route.fulfill({ status: 429, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ error: { code: 429, message: 'Quota exceeded' } }) });
        if (mode === 'midstream') return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: ev({ error: { code: 503, message: 'Overloaded' } }) });
        return route.abort('connectionrefused');
    });
    await page.addInitScript(() => {
        // a silent voice, so the coach "speaks" instantly
        const synth = { speaking: false, pending: false, speak(u) { setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 5); }, cancel() {}, getVoices() { return []; }, addEventListener() {} };
        Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
        window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    });

    try {
        await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
        await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
        await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
        await page.click('.tab-button[data-tab="coach"]');
        await page.uncheck('#coach-remember-key');
        await page.fill('#coach-key', KEY);
        await page.click('#coach-use-key').catch(() => { /* pasting a key applies it by itself */ });
        await page.waitForSelector('#coach-controls:not([hidden])', { timeout: 5000 });
        ok('key', 'the key opens the coach');

        const stored = await page.evaluate(k => {
            const where = [];
            for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) if ((s.getItem(s.key(i)) || '').includes(k)) where.push(s.key(i));
            if (document.documentElement.outerHTML.includes(k)) where.push('page HTML');
            if (document.getElementById('coach-key').value.includes(k)) where.push('key field');
            if (location.href.includes(k)) where.push('address');
            return where;
        }, KEY);
        if (stored.length) fail('key handling', `the key is kept in: ${stored.join(', ')}`);
        else ok('key handling', 'the key is not stored when unchecked, not in the page and not in the address');

        const ask = async (text, mustMatch, label, wantError) => {
            const before = await page.$eval('#coach-log', el => el.innerText);
            await page.fill('#coach-text', text);
            await page.press('#coach-text', 'Enter');
            try {
                await page.waitForFunction(([re, b, err]) => {
                    const st = document.getElementById('coach-status');
                    const log = document.getElementById('coach-log').innerText;
                    // replies show in the speech bubble above the board; notes and errors in the log and status
                    const bubble = (document.getElementById('coach-stage-text') || {}).innerText || '';
                    const shown = (st.innerText + '\n' + log.slice(b.length) + '\n' + bubble);
                    return new RegExp(re, 'i').test(shown) && (!err || st.classList.contains('error'));
                }, [mustMatch.source, before, wantError], { timeout: 20000 });
                ok(label, 'shown to the player');
            } catch {
                const st = await page.$eval('#coach-status', el => `${el.className}: ${el.innerText}`);
                fail(label, `expected /${mustMatch.source}/${wantError ? ' as an error' : ''}; status was "${st}"`);
            }
        };

        mode = 'ok';
        await ask('why did I lose?', /weakest square/, 'good reply', false);
        if (!seen.length) fail('key handling', 'no request reached the fake API');
        else if (seen.some(s => s.key !== KEY)) fail('key handling', 'a request went without the key header');
        else if (seen.some(s => s.url.includes(KEY))) fail('key handling', 'the key was put in the address');
        else ok('key handling', 'the key travels only in the x-goog-api-key header to generativelanguage.googleapis.com');

        mode = '400auth'; await ask('again', /rejected the API key/, 'wrong key (400)', true);
        mode = '503'; await ask('again', /busy|down|try again/, 'API busy (503)', true);
        mode = '429'; await ask('again', /quota|too many/, 'rate limit (429)', true);
        mode = 'midstream'; await ask('again', /busy|down|error|try again/, 'error in the middle of a reply', true);
        mode = 'offline'; await ask('again', /network|connect|internet|offline|reach|fail/, 'no connection', true);
        mode = 'ok'; await ask('one more', /weakest square/, 'recovers after errors', false);
    } catch (e) {
        fail('coach', e.message.split('\n')[0]);
    }
    if (pageErrors.length) fail('page', pageErrors.join(' | '));
    await browser.close();
    console.log(failures.length ? `${failures.length} coach browser check(s) FAILED` : 'coach browser tests passed');
    process.exit(failures.length ? 1 : 0);
})();
