// Browser test of the first-run setup screen (phone): shows with no key, hosts the key row, hides after
// the key is used and the PIN offer is dealt with, "Skip for now" is remembered, the rows go back home.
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
    // 2. key used -> PIN offer inside the screen (key is a fake string; the app only keeps it in memory)
    await page.fill('#coach-key', 'sk-ant-test-' + 'x'.repeat(30));
    await page.waitForTimeout(500);
    check('PIN offer shows inside the screen', await page.locator('#setup-screen #coach-pin-row').isVisible());
    await page.click('#coach-pin-skip');
    await page.waitForTimeout(400);
    check('after "Not now" the screen offers Done', await page.locator('#setup-done').isVisible());
    await page.click('#setup-mic-btn');
    await page.waitForTimeout(300);
    await page.click('#setup-done');
    await page.waitForTimeout(300);
    check('screen closed', await page.locator('#setup-screen').isHidden());
    check('key row back in the coach panel', await page.locator('.coach-panel #coach-pin-row').count() === 1);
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
    // 4. a locked key waits for its PIN: the screen asks for it (even after a skipped key step), then moves to the mic step
    ({ ctx, page } = await open({ 'centichess.setupSkipped': '1' }));
    await page.evaluate(async () => {
        const m = await import('/centichess/src/assistant/keyLock.js');
        m.saveLocked(await m.lockKey('sk-ant-test-' + 'y'.repeat(30), '4821'));
    });
    await page.reload();
    await page.waitForTimeout(1200);
    check('locked key: screen asks for the PIN', await page.locator('#setup-screen #coach-pin-unlock').isVisible());
    await page.screenshot({ path: process.env.SHOT || '/tmp/setup-unlock.png' });
    await page.fill('#coach-pin-unlock', '4821');
    await page.waitForTimeout(2500);
    check('right PIN: screen moves on to the mic step', await page.locator('#setup-mic-btn').isVisible());
    await ctx.close();
    await browser.close();
    if (failures.length) { console.log('\n' + failures.length + ' failed'); process.exit(1); }
    console.log('\nall passed');
})();
