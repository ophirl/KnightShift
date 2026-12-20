// Browser test: the coach's opening_book tool answers from the bundled book using the game's own moves.
const { chromium } = require('playwright');
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Qe7 1-0';
(async () => {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
    await p.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
    p.on('pageerror', e => console.log('ERR', e.message));
    await p.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    const seen = [];
    await p.route('https://api.anthropic.com/**', route => {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        const r = route.request();
        if (r.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
        const body = JSON.parse(r.postData()); seen.push(body);
        const last = body.messages.slice(-1)[0];
        const ev = (t, o) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...o })}\n\n`;
        const toolsOffered = (body.tools || []).map(t => t.name);
        const out = Array.isArray(last.content)
            ? ev('message_start', { message: { usage: { input_tokens: 5 } } }) + ev('content_block_delta', { delta: { type: 'text_delta', text: 'It is a Ruy Lopez.' } }) + ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3 } })
            : ev('message_start', { message: { usage: { input_tokens: 5 } } }) + ev('content_block_start', { index: 0, content_block: { type: 'tool_use', id: 'tu_o', name: 'opening_book', input: {} } }) + ev('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '{}' } }) + ev('content_block_stop', { index: 0 }) + ev('message_delta', { delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 3 } });
        route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: out });
    });
    await p.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: { speak() {}, cancel() {}, getVoices() { return []; }, addEventListener() {} }, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; });
    await p.goto('http://localhost:8161/centichess/index.html?debug=1&pgn=' + encodeURIComponent(PGN));
    await p.waitForFunction(() => !document.querySelector('.analysis-overlay.active') && window.centichessApp, null, { timeout: 240000 });
    await p.click('.tab-button[data-tab="coach"]');
    await p.fill('#coach-key', 'sk-ant-TESTKEY-1234567890'); await p.click('#coach-use-key');
    await p.fill('#coach-text', 'what opening is this'); await p.keyboard.press('Enter');
    await p.waitForTimeout(6000);
    await b.close();
    const offered = (seen[0].tools || []).map(t => t.name);
    const result = JSON.stringify(seen[1] && seen[1].messages.slice(-1)[0].content);
    console.log('tools offered:', offered.join(','));
    console.log('tool result:', result.slice(0, 380));
    if (!offered.includes('opening_book')) { console.error('FAIL: tool not offered'); process.exit(1); }
    if (!/Ruy Lopez/.test(result) || !/in_book_through_ply\\":9/.test(result)) { console.error('FAIL: wrong book result'); process.exit(1); }
    console.log('ok: opening_book tool works with the game moves');
})();
