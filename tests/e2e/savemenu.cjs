// Browser test: on phones Save transcript is in the menu, not pinned under the board (owner 2026-12-24: the board
// must be big; the mock-up has it in the menu). Tapping the menu item runs the same action as the old button.
const { chromium } = require('playwright');
const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
(async () => {
    const browser = await chromium.launch();
    let bad = 0;
    const f = m => { bad++; console.log(`FAIL ${m}`); };
    try {
        const ctx = await browser.newContext({ viewport: { width: 360, height: 683 }, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        await page.addInitScript(() => localStorage.setItem('centichess.setupSkipped', '1'));
        await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
        await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
        await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
        await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
        await page.fill('#coach-key', 'AIzaTESTKEY0000000000000000000000000000');
        await page.press('#coach-key', 'Enter');
        await page.waitForTimeout(2000);
        if (await page.locator('#save-dock button').isVisible()) f('Save transcript is still pinned under the board');
        await page.evaluate(() => { document.getElementById('coach-report').addEventListener('click', () => { window.__saved = (window.__saved || 0) + 1; }); });
        await page.click('#popup-quick-menu');
        await page.waitForTimeout(300);
        if (!(await page.locator('#save-transcript-menu').isVisible())) f('the menu has no Save transcript item');
        else {
            await page.click('#save-transcript-menu');
            await page.waitForTimeout(300);
            if (!(await page.evaluate(() => window.__saved))) f('the menu item did not run Save transcript');
            if (await page.locator('#quick-menu.show').count()) f('the menu stayed open');
        }
        await ctx.close();
    } finally { await browser.close(); }
    if (bad) { console.log(`${bad} failure(s)`); process.exit(1); }
    console.log('savemenu tests passed');
})();
