// Browser test: opening the same game twice gives the same report (the engine lines of each position
// are kept on the phone, see src/evaluation/EvalCache.js), and the second opening is quicker.
// Run: node tests/e2e/samegame.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = `[White "Paul Morphy"]
[Black "Duke Karl"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

async function load(page) {
    const t = Date.now();
    await page.goto(`${BASE}?pgn=${encodeURIComponent(PGN)}`);
    await page.waitForFunction(() => document.querySelectorAll('.stats-box').length >= 2 && !document.querySelector('.analysis-overlay.active'), null, { timeout: 300000 });
    const ms = Date.now() - t;
    const boxes = await page.$$eval('.stats-box', b => b.map(x => x.innerText.trim()));
    const counts = await page.$eval('.game-stats', el => el.innerText.replace(/\s+/g, ' '));
    return { ms, boxes, counts };
}

(async () => {
    const browser = await chromium.launch();
    const failures = [];
    try {
        const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
        await page.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
        const first = await load(page);
        const second = await load(page);
        console.log(`first ${first.ms} ms: ${first.boxes.slice(0, 2).join(' / ')}; second ${second.ms} ms: ${second.boxes.slice(0, 2).join(' / ')}`);
        if (first.counts !== second.counts) failures.push(`the report changed between two loads:\n  ${first.counts}\n  ${second.counts}`);
        else console.log('ok   same game, same report');
        if (!(second.ms < first.ms)) failures.push(`the second load (${second.ms} ms) was not quicker than the first (${first.ms} ms)`);
        else console.log('ok   the second load is quicker');
        const stored = await page.evaluate(() => (localStorage.getItem('centichess.evalCache.v1') || '').length);
        if (!stored) failures.push('nothing was kept on the phone');
        if (errors.length) failures.push(`page errors: ${errors.join(' | ')}`);
        await ctx.close();
    } catch (e) { failures.push(e.message.split('\n')[0]); }
    finally { await browser.close(); }
    failures.forEach(f => console.log(`FAIL ${f}`));
    console.log(failures.length ? 'same-game test FAILED' : 'same-game test passed');
    process.exit(failures.length ? 1 : 0);
})();
