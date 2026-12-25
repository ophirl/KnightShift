// Settings > Board Theme and Piece Set: each choice is a radio button that the keyboard and screen
// readers can use, and the piece previews sit on the board's own colours (they were on a fixed green
// board, and the choices were plain boxes that only took a tap). Independent UX check 2026-12-19.
// Run: node tests/e2e/settingspickers.cjs (needs a static server; see tests/e2e/app.cjs)
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const failures = [];
const fail = msg => { failures.push(msg); console.log(`FAIL ${msg}`); };
const ok = msg => console.log(`ok   ${msg}`);
const squares = page => page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return [cs.getPropertyValue('--theme-light').trim().toLowerCase(), cs.getPropertyValue('--theme-dark').trim().toLowerCase()];
});

(async () => {
    const browser = await chromium.launch();
    try {
        const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('https://lichess.org/**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
        await page.route('https://generativelanguage.googleapis.com/**', r => r.abort());
        // This test covers controls that golden.css hides on phones (parked, not removed), so it runs without that sheet.
        await page.route('**/assets/css/golden.css', r => r.fulfill({ contentType: 'text/css', body: '' }));
        await page.goto(BASE);
        await page.click('.tab-button[data-tab="settings"]');
        await page.waitForTimeout(300);

        const theme = page.getByRole('radiogroup', { name: 'Board Theme' });
        const pieces = page.getByRole('radiogroup', { name: 'Piece Set' });
        const nThemes = await theme.getByRole('radio').count();
        const nPieces = await pieces.getByRole('radio').count();
        if (nThemes < 5 || nPieces < 5) fail(`board themes ${nThemes}, piece sets ${nPieces} radio buttons`);
        else ok(`${nThemes} board themes and ${nPieces} piece sets are radio buttons`);
        if (!(await theme.getByRole('radio', { name: 'Club', checked: true }).count())) fail('Club is not marked as chosen');

        let sq = await squares(page);
        if (sq[0] !== '#eeeed2' || sq[1] !== '#769656') fail(`piece previews on ${sq.join(' / ')}, not the Club board`);
        else ok('piece previews on the Club board');

        const green = theme.getByRole('radio', { name: 'Green' });
        await green.focus();
        await page.keyboard.press(' ');
        await page.waitForTimeout(300);
        const checked = await theme.getByRole('radio', { checked: true }).allTextContents();
        if (checked.length !== 1 || !checked[0].includes('Green')) fail(`after Space on Green, chosen: ${JSON.stringify(checked)}`);
        else ok('Space on Green chooses it (alone)');
        sq = await squares(page);
        if (sq[0] !== '#e0e0e0' || sq[1] !== '#6ea176') fail(`piece previews did not follow Green (${sq.join(' / ')})`);
        else ok('piece previews follow the chosen board');

        if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
        await ctx.close();
    } catch (e) { fail(e.message.split('\n')[0]); } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} settings picker check(s) FAILED` : 'settings picker tests passed');
    process.exit(failures.length ? 1 : 0);
})();
