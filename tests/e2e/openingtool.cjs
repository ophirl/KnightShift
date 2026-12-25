// Browser test: the coach's opening_book tool answers from the bundled book using the game's own moves.
const { chromium } = require('playwright');
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Qe7 1-0';
(async () => {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    p.on('pageerror', e => console.log('ERR', e.message));
    await p.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    const seen = [];
    await p.route('https://generativelanguage.googleapis.com/**', route => {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        const r = route.request();
        if (r.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
        const body = JSON.parse(r.postData()); seen.push(body);
        const last = body.contents.slice(-1)[0];
        const hasResp = (last.parts || []).some(pt => pt.functionResponse);
        const ev = o => `data: ${JSON.stringify(o)}\n\n`;
        const out = hasResp
            ? ev({ candidates: [{ content: { parts: [{ text: 'It is a Ruy Lopez.' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 } })
            : ev({ candidates: [{ content: { parts: [{ functionCall: { name: 'opening_book', args: {} } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 } });
        route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: out });
    });
    await p.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: { speak() {}, cancel() {}, getVoices() { return []; }, addEventListener() {} }, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; });
    await p.goto('http://localhost:8161/centichess/index.html?debug=1&pgn=' + encodeURIComponent(PGN));
    await p.waitForFunction(() => !document.querySelector('.analysis-overlay.active') && window.centichessApp, null, { timeout: 240000 });
    await p.click('.tab-button[data-tab="coach"]');
    await p.fill('#coach-key', 'AIzaTESTKEY0000000000000000000000000000'); await p.press('#coach-key', 'Enter');
    await p.fill('#coach-text', 'what opening is this'); await p.keyboard.press('Enter');
    await p.waitForTimeout(6000);
    await b.close();
    const offered = (seen[0].tools?.[0]?.functionDeclarations || []).map(t => t.name);
    const result = JSON.stringify(seen[1] && seen[1].contents.slice(-1)[0].parts);
    console.log('tools offered:', offered.join(','));
    console.log('tool result:', result.slice(0, 380));
    if (!offered.includes('opening_book')) { console.error('FAIL: tool not offered'); process.exit(1); }
    if (!/Ruy Lopez/.test(result) || !/in_book_through_ply\\":9/.test(result)) { console.error('FAIL: wrong book result'); process.exit(1); }
    console.log('ok: opening_book tool works with the game moves');
})();
