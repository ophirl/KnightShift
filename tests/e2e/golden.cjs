// The owner's "golden standard" (2026-12-24): on phones only what is in the mock-ups is shown.
// Checks what is hidden, that Report has no dock, and that the way around the app still works.
// Run: node tests/e2e/golden.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const failures = [];
const fail = msg => { failures.push(msg); console.log(`FAIL ${msg}`); };
const check = (cond, msg) => cond ? console.log(`ok   ${msg}`) : fail(msg);

(async () => {
    const browser = await chromium.launch();
    try {
        for (const vp of [{ width: 360, height: 640 }, { width: 412, height: 915 }]) {
            const at = `${vp.width}x${vp.height}`;
            const ctx = await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.route('https://lichess.org/**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
            await page.route('https://api.anthropic.com/**', r => r.abort());
            await page.goto(`${BASE}?pgn=${encodeURIComponent(PGN)}`);
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 300000 });
            await page.waitForTimeout(500);
            const shown = sel => page.locator(sel).first().isVisible();
            const none = async (where, sels) => { for (const s of sels) check(!(await shown(s)), `${at} ${where}: ${s} hidden`); };

            check(await shown('.bottom-content'), `${at} Review: dock shown`);
            await none('Review', ['.eval-bar-container', '.nameplate .profile-picture']);

            await page.click('.tab-button[data-tab="summary"]');
            await page.waitForTimeout(400);
            await none('Report', ['.bottom-content', '#summary-key-moments', '.chess-container']);
            check(await shown('.stats-moves'), `${at} Report: move counts shown`);

            await page.click('.tab-button[data-tab="games"]');
            await page.waitForTimeout(300);
            await none('Games', ['.search-bar .dropdown', '.games-list .load-more-container']);
            check(/Find my games/.test(await page.$eval('#search-btn', b => getComputedStyle(b, '::after').content)), `${at} Games: "Find my games" button`);
            check(await shown('.bottom-content'), `${at} Games: dock shown`);

            await page.click('.tab-button[data-tab="settings"]');
            await page.waitForTimeout(300);
            await none('Settings', ['#coach-voicekey', '#coach-mictest', '.setting-sub-item[data-setting="variationEngineDepth"]']);
            for (const s of ['.setting-sub-item[data-setting="onlineEngine"]', '.setting-sub-item[data-setting="engineDepth"]', '.setting-sub-item[data-setting="dayTheme"]', '.setting-sub-item[data-setting="audioEnabled"]']) {
                check(await shown(s), `${at} Settings: ${s} shown`);
            }
            await page.click('.coach-voice-toggle');
            check(await shown('#coach-mictest'), `${at} Settings: "Voice key and mic test" opens them`);

            await page.click('.tab-button[data-tab="coach"]');
            await page.waitForTimeout(300);
            check(await shown('#chessboard') && await shown('.bottom-content'), `${at} back on Review: board and dock`);
            check(!errors.length, `${at}: no page errors ${errors.join(' | ')}`);
            await ctx.close();
        }
    } catch (e) { fail(e.message.split('\n')[0]); } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} golden check(s) FAILED` : 'golden standard tests passed');
    process.exit(failures.length ? 1 : 0);
})();
