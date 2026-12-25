// Browser test of the first-run setup screen (phone): shows with no key, hosts the key row, hides after
// the key is used, "Skip for now" is remembered, the row goes back home.
// Run: node tests/e2e/setupscreen.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');
const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const failures = [];
const check = (name, cond) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); if (!cond) failures.push(name); };
(async () => {
    const browser = await chromium.launch();
    const open = async (storage) => {
        const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, permissions: ['microphone'] });
        const page = await ctx.newPage();
        if (storage) await page.addInitScript(s => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
        await page.goto(BASE + (BASE.includes('?') ? '&' : '?') + 'setup=1');
        await page.waitForTimeout(1200);
        return { ctx, page };
    };
    // 1. fresh visit: screen is up, key field inside it, tabs behind
    let { ctx, page } = await open();
    check('screen shows on a fresh visit', await page.locator('#setup-screen:not([hidden])').count() === 1);
    check('key field is inside the screen', await page.locator('#setup-screen #coach-key').isVisible());
    // 2. key used -> the screen closes by itself (the key is a fake string; the app only keeps it in memory)
    await page.fill('#coach-key', 'AIzaTESTKEY0000000000000000000000000000');
    await page.waitForTimeout(500);
    check('after the key the screen closes by itself (no PIN, no microphone step)', await page.locator('#setup-screen').isHidden());
    check('no PIN field anywhere in the page', await page.locator('#coach-pin-new, #coach-pin-unlock, #coach-pin-row, #coach-unlock-row').count() === 0);
    check('no microphone button anywhere in the screen', await page.locator('#setup-mic-btn').count() === 0);
    check('key row back in the coach panel', await page.locator('.coach-panel #coach-key-row').count() === 1);
    check('coach controls ready', await page.locator('#coach-controls').isVisible() || (await page.locator('#coach-controls').count()) === 1);
    await ctx.close();
    // 3. skip is remembered across visits (same storage)
    ({ ctx, page } = await open());
    await page.click('#setup-skip');
    await page.waitForTimeout(300);
    check('skip hides the screen', await page.locator('#setup-screen').isHidden());
    check('key row back in the panel after skip', await page.locator('.coach-panel #coach-key-row').count() === 1);
    await page.reload();
    await page.waitForTimeout(1200);
    check('skip is remembered on the next visit', await page.locator('#setup-screen').count() === 0 || await page.locator('#setup-screen').isHidden());
    await ctx.close();
    // 4. a key an older version stored encrypted is deleted on load
    ({ ctx, page } = await open({ 'centichess.setupSkipped': '1', 'centichess.coachKeyLocked': '{"x":1}', 'centichess.coachKeyTries': '{"n":2}' }));
    check('old encrypted key removed from the phone', await page.evaluate(() => localStorage.getItem('centichess.coachKeyLocked') === null && localStorage.getItem('centichess.coachKeyTries') === null));
    await ctx.close();
    await browser.close();
    if (failures.length) { console.log('\n' + failures.length + ' failed'); process.exit(1); }
    console.log('\nall passed');
})();
