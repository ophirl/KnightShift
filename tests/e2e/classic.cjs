// Browser test: the classic Stockfish 11 worker loads (wasm via URL hash), gives the eval breakdown and
// evaluates positions without the online lookup.
const { chromium } = require('playwright');
(async () => {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
    await p.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
    p.on('pageerror', e => console.log('ERR', e.message));
    let onlineCalls = 0;
    p.on('request', r => { if (/lichess\.org/.test(r.url())) onlineCalls++; });
    await p.goto('http://localhost:8161/centichess/index.html?debug=1');
    await p.waitForTimeout(1500);
    const res = await p.evaluate(async () => {
        const { ClassicalEval, classicalForCoach } = await import('/centichess/src/evaluation/ClassicalEval.js');
        const { Engine } = await import('/centichess/src/evaluation/Engine.js');
        const fen = 'r1bqkb1r/pp3ppp/2n1pn2/3p4/3P1B2/2N1PN2/PP3PPP/R2QKB1R w KQkq - 0 7';
        const t = await new ClassicalEval().trace(fen);
        const e = new Engine({ engineType: 'stockfish-11-classic' });
        const lines = await e.evaluate(fen, 8);
        e.terminate();
        return { coach: classicalForCoach(t), lines: lines.length, name: e.engine && e.engine.name };
    });
    await b.close();
    console.log(JSON.stringify(res).slice(0, 400));
    if (!res.coach || !res.coach.terms.king_safety || !res.coach.terms.mobility) { console.error('FAIL: no breakdown'); process.exit(1); }
    if (!res.lines) { console.error('FAIL: classic engine gave no lines'); process.exit(1); }
    if (onlineCalls) { console.error('FAIL: classic mode asked the online engine'); process.exit(1); }
    console.log('ok: classic engine gives a breakdown and evaluates locally');
})();
