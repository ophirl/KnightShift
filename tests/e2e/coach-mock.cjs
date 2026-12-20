// Browser test of the coach with a fake Anthropic API: no real key and no cost.
// A good reply must show in the conversation, and every kind of API failure must show as an error
// (never as a silent or "successful" turn). Also checks the key-handling rules in CLAUDE.md:
// the key goes only to api.anthropic.com, in the header, and is never stored or put in the page.
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const KEY = 'sk-ant-TESTKEY-0000000000000000000000000000';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const ev = (t, o) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...o })}\n\n`;
const reply = text => ev('message_start', { message: { usage: { input_tokens: 5 } } })
    + ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
    + ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } })
    + ev('content_block_stop', { index: 0 })
    + ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } })
    + ev('message_stop', {});

const failures = [];
const fail = (where, msg) => { failures.push(`${where}: ${msg}`); console.log(`FAIL ${where}: ${msg}`); };
const ok = (where, msg) => console.log(`ok   ${where}: ${msg}`);

(async () => {
    const browser = await chromium.launch();
    const page = await (await browser.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
    await page.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    let mode = 'ok';
    const seen = [];
    await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    await page.route('**/*', route => {
        const url = route.request().url();
        if (!url.startsWith('https://api.anthropic.com/')) {
            // the key must never travel anywhere else
            const req = route.request();
            const leaked = url.includes(KEY) || JSON.stringify(req.headers()).includes(KEY) || (req.postData() || '').includes(KEY);
            if (leaked) fail('key handling', `the key was sent to ${new URL(url).host}`);
            return route.fallback();
        }
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
        seen.push({ url, key: req.headers()['x-api-key'] });
        if (mode === 'ok') return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: reply('Your bishop and queen both aim at f7, the weakest square.') });
        if (mode === '401') return route.fulfill({ status: 401, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) });
        if (mode === '529') return route.fulfill({ status: 529, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }) });
        if (mode === 'credit') return route.fulfill({ status: 400, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }) });
        if (mode === 'midstream') return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: ev('message_start', { message: { usage: {} } }) + ev('error', { error: { type: 'overloaded_error', message: 'Overloaded' } }) });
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
        else ok('key handling', 'the key is not stored, not in the page and not in the address');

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
        else ok('key handling', 'the key travels only in the x-api-key header to api.anthropic.com');

        mode = '401'; await ask('again', /rejected the key/, 'wrong key (401)', true);
        mode = '529'; await ask('again', /overload|busy|try again/, 'API overloaded (529)', true);
        mode = 'credit'; await ask('again', /credit/, 'no credit left', true);
        mode = 'midstream'; await ask('again', /overload|busy|error|try again/, 'error in the middle of a reply', true);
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
