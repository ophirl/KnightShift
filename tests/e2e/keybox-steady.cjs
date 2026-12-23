// Browser test: on a phone's Review tab with no Claude key yet, the key card sits one fixed step under
// the board and stays there. Owner 2026-12-23 (Android Chrome): the card "hovered" away from the board
// and "jumped into places" while he scrolled. Cause: the gap above the card was measured once from the
// screen height at that moment (and from the sticky board's scrolled position), so it went stale when
// Chrome's address bar moved; the sidebar's desktop 100px bottom padding also made blank scroll room.
// Checks: (1) where there is nothing more to show the page does not scroll, and where it must, only
// as far as the card needs; (2) changing the visible height (address bar) never moves the card
// relative to the board; (3) the same after scrolling to the bottom.
const { chromium } = require('playwright');
const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const failures = [];
const fail = (w, m) => { failures.push(`${w}: ${m}`); console.log(`FAIL ${w}: ${m}`); };
const ok = (w, m) => console.log(`ok   ${w}: ${m}`);

const snap = p => p.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect();
    const dock = r('.bottom-content');
    return { ih: innerHeight, sy: scrollY, range: document.documentElement.scrollHeight - innerHeight,
        gap: Math.round(r('#coach-key-row').top - r('.nameplate.bottom').bottom), cardBottom: r('#coach-key-row').bottom + scrollY,
        dockTop: dock.top, board: Math.round(r('#chessboard').width) };
});

(async () => {
    const browser = await chromium.launch();
    try {
        for (const H of [700, 760, 820, 915]) {
            const w = `412x${H}`;
            const ctx = await browser.newContext({ viewport: { width: 412, height: H }, isMobile: true, hasTouch: true });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.addInitScript(() => localStorage.setItem('centichess.setupSkipped', '1'));
            await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
            await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
            await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
            await page.click('.tab-button[data-tab="coach"]');
            await page.waitForTimeout(1200);
            if (!(await page.isVisible('#coach-key-row'))) { fail(w, 'the key card is not on the Review tab'); await ctx.close(); continue; }

            const rest = await snap(page);
            // (1) scroll range: only what is needed to bring the card above the dock, plus a small slack
            const need = Math.max(0, Math.ceil(rest.cardBottom + 8 - rest.dockTop));
            if (rest.range > need + 40) fail(w, `page scrolls ${rest.range}px but the card needs only ${need}px`);
            else ok(w, `scroll range ${rest.range}px (card needs ${need}px)`);
            if (H >= 915 && rest.range > 0) fail(w, `nothing to scroll yet the page scrolls ${rest.range}px`);

            // (2) address bar hides and shows: the card keeps its place under the board
            for (const dh of [135, 0, -60, 0]) {
                await page.setViewportSize({ width: 412, height: H + dh });
                await page.waitForTimeout(600);
                const s = await snap(page);
                if (Math.abs(s.gap - rest.gap) > 2) fail(w, `card moved from ${rest.gap}px to ${s.gap}px under the board at height ${H + dh}`);
                else ok(w, `height ${H + dh}: card ${s.gap}px under the board`);
            }
            // (3) scrolled to the bottom, then the address bar hides: the card does not jump
            await page.evaluate(() => window.scrollTo(0, 1e5));
            await page.waitForTimeout(400);
            const bottom = await snap(page);
            await page.setViewportSize({ width: 412, height: H + 135 });
            await page.waitForTimeout(600);
            const grown = await snap(page);
            if (bottom.sy > 0 && grown.sy === 0 && grown.range === 0) ok(w, `bar hides at the bottom: page no longer needs to scroll`);
            if (grown.sy === 0 && Math.abs(grown.gap - rest.gap) > 2) fail(w, `after scroll and bar change the card is ${grown.gap}px under the board, was ${rest.gap}px`);
            if (grown.range > 0 && grown.range > Math.max(0, Math.ceil(grown.cardBottom + 8 - grown.dockTop)) + 40) fail(w, `blank scroll room ${grown.range}px after the bar hid`);
            if (errors.length) fail(w, `page errors: ${errors.join(' | ')}`);
            await ctx.close();
        }
    } finally { await browser.close(); }
    if (failures.length) { console.log(`\n${failures.length} failure(s)`); process.exit(1); }
    console.log('\nkeybox steady tests passed');
})();
