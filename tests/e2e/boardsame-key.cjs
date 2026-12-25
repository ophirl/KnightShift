// Browser test: on a phone's Review tab the board keeps its size when the Claude key goes in, and the flat
// evaluation bar sits under the board before and after (owner 2026-12-24: "the board shrinks after I insert
// the token ... make sure the evaluation appears underneath").
const { chromium } = require('playwright');
const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const measure = p => p.evaluate(() => {
    const r = s => { const e = document.querySelector(s); if (!e) return null; const x = e.getBoundingClientRect(); const v = getComputedStyle(e).display !== 'none' && x.height > 0; return v ? x : null; };
    const board = r('#chessboard'), ev = r('.eval-bar-container.under-board'), plate = r('.nameplate.bottom');
    return { board: board && Math.round(board.width), evalShown: !!ev, evalBelowPlate: !!(ev && plate && ev.top >= plate.bottom - 1), evalW: ev && Math.round(ev.width) };
});
(async () => {
    const browser = await chromium.launch();
    let bad = 0;
    try {
        // minimum board width at each size: both before and after the key the board must be big (owner 2026-12-24)
        for (const [W, H, MIN] of [[360, 640, 230], [360, 683, 270], [412, 760, 340], [412, 915, 360]]) {
            const w = `${W}x${H}`;
            const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true });
            const page = await ctx.newPage();
            await page.addInitScript(() => localStorage.setItem('centichess.setupSkipped', '1'));
            await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
            await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
            await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
            await page.click('.tab-button[data-tab="coach"]');
            await page.waitForTimeout(1800);
            const before = await measure(page);
            await page.fill('#coach-key', 'AIzaTESTKEY0000000000000000000000000000');
            await page.press('#coach-key', 'Enter');
            await page.waitForTimeout(2500);
            const after = await measure(page);
            const f = m => { bad++; console.log(`FAIL ${w}: ${m}`); };
            if (!before.evalShown || !before.evalBelowPlate) f(`no evaluation bar under the board before the key ${JSON.stringify(before)}`);
            if (!after.evalShown || !after.evalBelowPlate) f(`no evaluation bar under the board after the key ${JSON.stringify(after)}`);
            if (before.board < MIN || after.board < MIN) f(`board too small: ${before.board}px before, ${after.board}px after, wanted at least ${MIN}px`);
            if (before.board !== after.board) f(`board ${before.board}px before the key, ${after.board}px after`);
            if (before.evalW !== after.evalW) f(`evaluation bar ${before.evalW}px before, ${after.evalW}px after`);
            if (!bad) console.log(`ok   ${w}: board ${before.board}px both times, evaluation bar under it`);
            await ctx.close();
        }
    } finally { await browser.close(); }
    if (bad) { console.log(`${bad} failure(s)`); process.exit(1); }
    console.log('boardsame-key tests passed');
})();
