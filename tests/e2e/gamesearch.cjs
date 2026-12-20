// Games tab controls have names and work from the keyboard: the Chess.com / Lichess / PGN buttons,
// the username field, and the sort and search buttons. Independent check 2026-12-19: the platform
// buttons were plain list items (no keyboard, no name) and the two icon buttons had no name.
// Run: node tests/e2e/gamesearch.cjs (needs a static server; see tests/e2e/app.cjs)
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const failures = [];
const fail = msg => { failures.push(msg); console.log(`FAIL ${msg}`); };
const ok = msg => console.log(`ok   ${msg}`);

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
        await page.route('https://api.chess.com/**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
        await page.route('https://api.anthropic.com/**', r => r.abort());
        await page.goto(BASE);
        await page.click('.tab-button[data-tab="games"]');
        await page.waitForTimeout(300);

        for (const [role, name] of [['tab', 'Chess'], ['tab', 'Lichess'], ['tab', 'PGN'], ['textbox', 'Username'], ['button', 'Sort and filter games'], ['button', 'Search']]) {
            const n = await page.getByRole(role, { name, exact: true }).count();
            if (n < 1) fail(`no ${role} named "${name}"`);
        }
        ok('platform buttons, username field and icon buttons have names');

        const lichess = page.getByRole('tab', { name: 'Lichess', exact: true });
        await lichess.focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(200);
        const sel = await page.$$eval('.three-tag-layout .tag', els => els.map(e => [e.textContent.trim(), e.getAttribute('aria-selected'), e.classList.contains('selected')]));
        console.log(`     ${JSON.stringify(sel)}`);
        const li = sel.find(s => s[0] === 'Lichess');
        if (!li || li[1] !== 'true' || !li[2] || sel.filter(s => s[1] === 'true').length !== 1) fail('Enter on Lichess did not select it (alone)');
        else ok('Enter on a platform button selects it');

        if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
        await ctx.close();
    } catch (e) { fail(e.message.split('\n')[0]); } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} games search check(s) FAILED` : 'games search tests passed');
    process.exit(failures.length ? 1 : 0);
})();
