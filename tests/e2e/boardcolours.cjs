// Settings > Custom Board Colors shows the colours of the board theme in use, not the old Classic
// colours. Independent UX check 2026-12-19: it showed #f0d9b5 / #b58863 whatever theme was chosen.
// Run: node tests/e2e/boardcolours.cjs (needs a static server; see tests/e2e/app.cjs)
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const failures = [];
const fail = msg => { failures.push(msg); console.log(`FAIL ${msg}`); };
const ok = msg => console.log(`ok   ${msg}`);

const colours = page => page.evaluate(() => {
    const v = k => document.querySelector(`input.color-input[data-setting-key="${k}"]`)?.value?.toLowerCase() || null;
    return { light: v('boardLightSquareColor'), dark: v('boardDarkSquareColor') };
});

(async () => {
    const browser = await chromium.launch();
    try {
        const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
        await page.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('https://lichess.org/**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
        await page.route('https://api.anthropic.com/**', r => r.abort());
        await page.goto(BASE);
        await page.waitForSelector('input.color-input[data-setting-key="boardLightSquareColor"]', { state: 'attached', timeout: 60000 });

        let c = await colours(page);
        if (c.light !== '#eeeed2' || c.dark !== '#769656') fail(`default (Club) theme: custom colours show ${c.light} / ${c.dark}`);
        else ok('default Club theme: custom colours show the Club colours');

        await page.evaluate(() => document.querySelector('.visual-list-option[data-value="green"]')?.click());
        await page.waitForTimeout(300);
        c = await colours(page);
        if (c.light !== '#e0e0e0' || c.dark !== '#6ea176') fail(`after picking Green: ${c.light} / ${c.dark}`);
        else ok('picking Green updates the custom colours');

        await page.reload();
        await page.waitForSelector('input.color-input[data-setting-key="boardLightSquareColor"]', { state: 'attached', timeout: 60000 });
        c = await colours(page);
        if (c.light !== '#e0e0e0' || c.dark !== '#6ea176') fail(`Green after a reload: ${c.light} / ${c.dark}`);
        else ok('Green kept after a reload');

        if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
        await ctx.close();
    } catch (e) { fail(e.message.split('\n')[0]); } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} board colour check(s) FAILED` : 'board colour tests passed');
    process.exit(failures.length ? 1 : 0);
})();
