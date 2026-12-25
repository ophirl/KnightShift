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
            await page.route('https://generativelanguage.googleapis.com/**', r => r.abort());
            await page.goto(`${BASE}?pgn=${encodeURIComponent(PGN)}`);
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 300000 });
            await page.waitForTimeout(500);
            const shown = sel => page.locator(sel).first().isVisible();
            const none = async (where, sels) => { for (const s of sels) check(!(await shown(s)), `${at} ${where}: ${s} hidden`); };

            check(await shown('.bottom-content'), `${at} Review: dock shown`);
            await none('Review', ['.nameplate .profile-picture', '#coach-use-key']);
            check(await shown('.eval-bar-container'), `${at} Review: flat evaluation bar shown before the key too`);
            check(await shown('#coach-key'), `${at} Review: key field shown`);
            // text that is not a key is answered; Enter applies a key; then the flat bar takes the field's place
            await page.fill('#coach-key', 'hello');
            await page.press('#coach-key', 'Tab');
            check(/does not look like/.test(await page.textContent('#coach-status')), `${at}: wrong text is answered`);
            await page.fill('#coach-key', 'AIzaTESTKEY0000000000000000000000000000');
            await page.press('#coach-key', 'Enter');
            await page.waitForTimeout(1500);
            await none('Review with key', ['#coach-key']);
            const g = await page.evaluate(() => {
                const r = s => document.querySelector(s).getBoundingClientRect();
                const b = r('.eval-bar-container'), i = r('.eval-bar');
                return { w: b.width, h: b.height, iw: i.width, ih: i.height, top: b.top, bottom: b.bottom, plate: r('.nameplate.bottom').bottom, dock: r('.bottom-content').top, board: r('#chessboard').width };
            });
            check(g.h === 16 && Math.abs(g.w - g.board) <= 3 && Math.abs(g.iw - g.w) < 2 && Math.abs(g.ih - 16) < 2, `${at}: flat evaluation bar ${JSON.stringify(g)}`);
            check(g.top >= g.plate && g.bottom <= g.dock, `${at}: bar between the player name and the dock`);
            await page.screenshot({ path: `/tmp/golden-${at}.png` });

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
            await none('Settings', ['#coach-mictest', '.setting-sub-item[data-setting="variationEngineDepth"]']);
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
