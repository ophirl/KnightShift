// Browser test: on a phone the Report tab shows only the box with the accuracy score and move counts
// (owner 2026-12-23): no thumbnail board, graph, key-moments row or caption.
const { chromium } = require('playwright');
const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
(async () => {
    const browser = await chromium.launch();
    let bad = 0;
    try {
        for (const [W, H] of [[360, 683], [412, 915]]) {
            const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true });
            const page = await ctx.newPage();
            await page.addInitScript(() => localStorage.setItem('centichess.setupSkipped', '1'));
            await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
            await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
            await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
            await page.click('.tab-button[data-tab="summary"]');
            await page.waitForTimeout(1500);
            const shown = await page.evaluate(() => {
                const vis = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; };
                return { stats: vis('#summary-tab > .game-stats'), board: vis('.chess-box'), graph: vis('#summary-tab > .game-graph'), keys: vis('#summary-key-moments'), caption: vis('#thumb-caption') };
            });
            const w = `${W}x${H}`;
            if (!shown.stats) { bad++; console.log(`FAIL ${w}: the accuracy box is not showing`); }
            for (const k of ['board', 'graph', 'keys', 'caption']) if (shown[k]) { bad++; console.log(`FAIL ${w}: ${k} still shows on the Report tab`); }
            if (!bad) console.log(`ok   ${w}: only the accuracy box shows`);
            await ctx.close();
        }
    } finally { await browser.close(); }
    if (bad) process.exit(1);
    console.log('reportonly tests passed');
})();
