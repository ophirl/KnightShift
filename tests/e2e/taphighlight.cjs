// No element may draw the browser's grey tap box (-webkit-tap-highlight-color must be transparent everywhere).
// Run: node tests/e2e/taphighlight.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');
const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
(async () => {
    const browser = await chromium.launch();
    const page = await (await browser.newContext({ viewport: { width: 412, height: 800 }, hasTouch: true, isMobile: true })).newPage();
    await page.goto(BASE + '?debug=1');
    await page.waitForTimeout(2500);
    const bad = await page.evaluate(() => [...document.querySelectorAll('button, a, input, select, textarea, label, summary, canvas, [role=button], .tab-button')]
        .filter(el => !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(getComputedStyle(el).getPropertyValue('-webkit-tap-highlight-color')))
        .map(el => (el.id || el.className || el.tagName) + ': ' + getComputedStyle(el).getPropertyValue('-webkit-tap-highlight-color')).slice(0, 10));
    console.log(bad.length ? 'FAIL tap box still on: ' + bad.join(' | ') : 'ok   no element draws a tap highlight');
    await browser.close();
    process.exit(bad.length ? 1 : 0);
})();
