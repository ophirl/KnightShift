// Browser test: on a phone's Review tab with the coach set up, the pinned "Save transcript" button is never
// covered by the player bar under the board. Owner screenshots 2026-12-23: the button's top edge was cut off.
// Sizes: 360x683 (his phone), 360x640, 412x760, 412x915. Also a stress case: a simulated 40px mismeasure
// (the button sits 40px higher than the fit expected); the board must then shrink so they still do not touch.
const { chromium } = require('playwright');
const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const failures = [];
const fail = (w, m) => { failures.push(`${w}: ${m}`); console.log(`FAIL ${w}: ${m}`); };
const gap = p => p.evaluate(() => {
    const s = document.querySelector('#save-dock button').getBoundingClientRect();
    const b = document.querySelector('.nameplate.bottom').getBoundingClientRect();
    return Math.round(s.top - b.bottom);
});

(async () => {
    const browser = await chromium.launch();
    try {
        for (const [W, H, stress] of [[360, 683, 0], [360, 640, 0], [412, 760, 0], [412, 915, 0], [360, 683, 40], [412, 760, 40]]) {
            const w = `${W}x${H}${stress ? ' +' + stress + 'px mismeasure' : ''}`;
            const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true });
            const page = await ctx.newPage();
            await page.addInitScript(() => localStorage.setItem('centichess.setupSkipped', '1'));
            await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
            await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
            await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
            await page.fill('#coach-key', 'sk-ant-api03-' + 'x'.repeat(40));
            await page.click('#coach-use-key').catch(() => {});
            await page.click('.tab-button[data-tab="coach"]');
            await page.waitForTimeout(1500);
            if (stress) {
                // the button moves up without the fit knowing (as if a size had been measured wrongly)
                await page.addStyleTag({ content: `#save-dock { margin-bottom: ${stress}px !important; }` });
                await page.evaluate(() => window.dispatchEvent(new Event('resize')));
                await page.waitForTimeout(2500);
            }
            if (!(await page.isVisible('#save-dock button'))) { fail(w, 'Save transcript is not showing'); await ctx.close(); continue; }
            const g = await gap(page);
            if (g < 0) fail(w, `the player bar covers the button by ${-g}px`);
            else console.log(`ok   ${w}: ${g}px between the player bar and the button`);
            await ctx.close();
        }
    } finally { await browser.close(); }
    if (failures.length) { console.log(`\n${failures.length} failure(s)`); process.exit(1); }
    console.log('savedock-clear tests passed');
})();
