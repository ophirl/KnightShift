// Browser test: during a `play` line the board shows each move when the coach begins the sentence naming it.
// Uses a fake API reply and a fake voice that "speaks" each sentence for a length proportional to its text.
const { chromium } = require('playwright');
const REPLY = "Sorry, it went by fast. I'll play it again from the position before 15. h5. The moves are: 15. bishop takes g6, queen b6, 16. bishop d3, knight d7, 17. knight g3, knight takes e5, 18. f takes e5, f6. You end up only slightly worse.\n```viewer\nshow before 15. h5\nplay 15. Bxg6 Qb6 16. Bd3 Nd7 17. Ng3 Nxe5 18. fxe5 f6\n```";
const PGN = '[White "A"]\n[Black "B"]\n[Result "0-1"]\n\n1. d4 e6 2. Nc3 d5 3. Bf4 c6 4. e3 Nf6 5. Nf3 Nh5 6. Bd3 Nxf4 7. exf4 g6 8. O-O Bg7 9. Ne5 O-O 10. Re1 Nd7 11. Re3 Nf6 12. h4 Qb6 13. g4 Qxd4 14. Ne2 Qxb2 15. h5 Nd7 16. Rb1 Qxa2 17. hxg6 hxg6 0-1';
(async () => {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
    await p.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
    p.on('pageerror', e => console.log('ERR', e.message));
    await p.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    await p.route('https://api.anthropic.com/**', route => {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
        const ev = (t, o) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...o })}\n\n`;
        route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' },
            body: ev('message_start', { message: { usage: { input_tokens: 5 } } }) + ev('content_block_delta', { delta: { type: 'text_delta', text: REPLY } }) + ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } }) });
    });
    await p.addInitScript(() => {
        window.__t0 = Date.now(); window.__starts = []; window.__queue = []; let busy = false;
        const next = () => {
            if (busy || !window.__queue.length) return;
            busy = true; const u = window.__queue.shift();
            window.__starts.push({ text: u.text, at: Date.now() - window.__t0 });
            setTimeout(() => u.onstart && u.onstart(), 5);
            setTimeout(() => { busy = false; u.onend && u.onend(); next(); }, 300 + u.text.length * 60);
        };
        const synth = { get speaking() { return busy; }, get pending() { return window.__queue.length > 0; }, speak(u) { window.__queue.push(u); next(); }, cancel() { window.__queue = []; busy = false; }, getVoices() { return []; }, addEventListener() {} };
        Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
        window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    });
    await p.goto('http://localhost:8161/centichess/index.html?debug=1&pgn=' + encodeURIComponent(PGN));
    await p.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
    await p.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
    await p.click('.tab-button[data-tab="coach"]');
    await p.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true));
    await p.fill('#coach-key', 'sk-ant-TESTKEY-1234567890'); await p.click('#coach-use-key');
    // record every board change with the time
    await p.evaluate(() => {
        window.__steps = []; const cr = window.centichessApp.commandRunner || window.centichessApp.commands;
        // each move of the line as it lands on the board (the line player slides the piece, Chess.com-style)
        const orig = cr.lines.goTo.bind(cr.lines);
        cr.lines.goTo = (i, animate) => { const at = cr.lines.line?.at; orig(i, animate); if (i >= 0 && cr.lines.line?.at === i && at !== i) window.__steps.push({ fen: cr.shownFen.split(' ')[0], at: Date.now() - window.__t0 }); };
    });
    await p.fill('#coach-text', 'show me the line'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => window.__steps.length >= 8, null, { timeout: 90000 });
    const r = await p.evaluate(() => ({ steps: window.__steps, starts: window.__starts }));
    await b.close();
    const startOf = s => (r.starts.find(x => x.text.includes(s)) || {}).at;
    const want = [['bishop takes g6', 0], ['bishop takes g6', 1], ['bishop d3', 2], ['bishop d3', 3], ['knight g3', 4], ['knight g3', 5], ['f takes e5', 6], ['f takes e5', 7]];
    let ok = true;
    want.forEach(([sentence, i]) => {
        const s = startOf(sentence), t = r.steps[i].at;
        const early = t < s - 50;   // never before the coach begins that sentence
        console.log(`step ${i + 1}: shown at ${t} ms, sentence "${sentence}" began at ${s} ms${early ? '  <-- EARLY' : ''}`);
        if (early) ok = false;
    });
    const spoken = r.starts[r.starts.length - 1].at;
    if (r.steps[7].at > spoken + 4000) { console.log('FAIL: board finished long after the voice'); ok = false; }
    if (r.steps[0].at < startOf('bishop takes g6') - 50) ok = false;
    console.log(ok ? 'ok: board follows the voice' : 'FAIL');
    process.exit(ok ? 0 : 1);
})();
