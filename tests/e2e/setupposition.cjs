// Browser test: a game from a set-up position (Black to move, move 40) is reviewed, shows its own start position and
// numbers, and a normal game loaded after it still works.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const START = '8/8/4k3/8/4P3/4K3/8/8 b - - 0 40';
const PGN = `[White "A"]\n[Black "B"]\n[Result "*"]\n[SetUp "1"]\n[FEN "${START}"]\n\n40... Ke5 41. Kd3 Kd6 42. Kd4 *`;
(async () => {
    const b = await chromium.launch();
    const errors = [];
    for (const viewport of [{ width: 412, height: 915 }, { width: 1440, height: 900 }]) {
        const p = await (await b.newContext({ viewport })).newPage();
        p.on('pageerror', e => errors.push(e.message));
        await p.route('https://lichess.org/**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
        await p.goto('http://localhost:8161/centichess/index.html?debug=1&pgn=' + encodeURIComponent(PGN));
        const done = () => p.waitForFunction(() => window.centichessApp?.analysis?.moves?.length && !document.querySelector('.analysis-overlay.active'), null, { timeout: 120000 });
        await done();
        const shown = () => p.evaluate(() => { const a = window.centichessApp; return { board: a.board.chess.fen().split(' ')[0], root: a.moveTree.mainline[0].fen, numbers: a.moveTree.mainline.slice(1).map(n => n.moveNumber), facts: !!a.facts, labels: a.moveTree.mainline.slice(1).every(n => n.classification), lines: a.moveTree.mainline[0].evaluatedMove?.lines?.length || 0 }; });
        let s = await shown();
        assert.equal(s.root, START); assert.equal(s.board, START.split(' ')[0]);
        assert.deepEqual(s.numbers, [40.5, 41, 41.5, 42]);
        assert.ok(s.facts && s.labels && s.lines > 0, JSON.stringify(s));
        // step to the end and back to the start: the set-up position returns, not the normal one
        await p.evaluate(() => { const n = window.centichessApp.moveNavigator; n.handleSkipToEnd(); });
        await p.waitForTimeout(600);
        if (viewport.width > 1000) await p.screenshot({ path: '/tmp/setup.png' });
        await p.evaluate(() => window.centichessApp.moveNavigator.handleRestart());
        await p.waitForTimeout(400);
        assert.equal((await shown()).board, START.split(' ')[0]);
        // a normal game afterwards
        await p.evaluate(() => { window.centichessApp.analysis = null; window.dispatchEvent(new CustomEvent('loadPGNGame', { detail: { pgn: '1. e4 e5 2. Nf3 Nc6 *', username: '', white: { name: 'C' }, black: { name: 'D' } } })); });
        await done();
        s = await shown();
        assert.equal(s.board, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
        assert.deepEqual(s.numbers, [1, 1.5, 2, 2.5]);
        console.log(`ok: ${viewport.width}x${viewport.height}`);
        await p.close();
    }
    await b.close();
    assert.deepEqual(errors, []);
    console.log('ok: set-up position game and a normal game after it');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
