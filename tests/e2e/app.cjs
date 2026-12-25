// Browser test of the whole app as a player uses it: load a game from a link, wait for the analysis,
// read the report, step through the moves, and check that nothing on the page is covered or broken
// on phone, tablet and desktop sizes. Lichess cloud lookups are answered with "not found", so the
// app's own Stockfish does the work. Run: node tests/e2e/app.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const OPERA = `[Event "Paris"]
[White "Paul Morphy"]
[Black "Duke Karl"]
[WhiteElo "2200"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
const SCHOLAR = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const XSS = '[White "<img src=x onerror=window.__xss=1>"]\n[Black "B"]\n\n1. e4 e5 *';

const VIEWPORTS = [
    { name: 'phone 412x915', width: 412, height: 915, pgn: OPERA, phone: true },
    { name: 'small phone 375x667', width: 375, height: 667, pgn: SCHOLAR, phone: true },
    { name: 'small phone 360x640', width: 360, height: 640, pgn: SCHOLAR, phone: true },
    { name: 'tablet 768x1024', width: 768, height: 1024, pgn: SCHOLAR },
    { name: 'desktop 1280x800', width: 1280, height: 800, pgn: OPERA },
];

const failures = [];
const fail = (where, msg) => { failures.push(`${where}: ${msg}`); console.log(`FAIL ${where}: ${msg}`); };
const ok = (where, msg) => console.log(`ok   ${where}: ${msg}`);

async function openGame(browser, vp, pgn) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.phone, hasTouch: !!vp.phone });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    // The coach must never be reached in this test
    await page.route('https://generativelanguage.googleapis.com/**', r => { errors.push('the app called the Gemini API without a key'); r.abort(); });
    await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(pgn)}`);
    await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
    await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 300000 });
    return { ctx, page, errors };
}

/** True when the element's centre, once scrolled into view, is the element itself (not covered). */
async function reachable(page, selector) {
    return page.evaluate(sel => {
        const el = document.querySelector(sel);
        if (!el) return { ok: false, why: 'missing' };
        // instant: the page scrolls smoothly, and a smooth scroll is still moving when we measure
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return { ok: false, why: 'not shown' };
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return { ok: false, why: `off screen at ${Math.round(x)},${Math.round(y)}` };
        const hit = document.elementFromPoint(x, y);
        if (hit === el || el.contains(hit)) return { ok: true };
        const cls = hit && hit.getAttribute('class');
        const name = hit ? (hit.id ? '#' + hit.id : cls ? '.' + cls.split(' ')[0] : hit.tagName) : 'nothing';
        return { ok: false, why: `covered by ${name}` };
    }, selector);
}

async function checkViewport(browser, vp) {
    const where = vp.name;
    const { ctx, page, errors } = await openGame(browser, vp, vp.pgn);

    // The report: two accuracies between 0 and 100, no NaN/undefined anywhere
    await page.click('.tab-button[data-tab="summary"]');
    const report = await page.evaluate(() => {
        const box = document.querySelector('.stats-comparison');
        return { text: box ? box.innerText : '', boxes: [...document.querySelectorAll('.stats-box')].map(b => b.innerText.trim()) };
    });
    if (!report.text) fail(where, 'no report after the analysis');
    else if (/NaN|undefined|Infinity/.test(report.text)) fail(where, `report shows ${report.text.match(/NaN|undefined|Infinity/)[0]}`);
    else ok(where, 'report has no NaN or undefined');
    const accuracies = report.boxes.slice(0, 2).map(Number);
    if (accuracies.length < 2 || accuracies.some(a => !(a >= 0 && a <= 100))) fail(where, `accuracy boxes: ${JSON.stringify(report.boxes)}`);
    else ok(where, `accuracies ${accuracies.join(' / ')}`);
    if (vp.pgn === OPERA) {
        if (!(accuracies[1] < accuracies[0])) fail(where, `the losing side (Black) should have the lower accuracy: ${accuracies.join(' / ')}`);
        const elos = report.boxes.slice(2, 4);
        if (elos.length < 2 || elos.some(e => !/^(\d{3,4}|–)$/.test(e))) fail(where, `estimated Elo boxes: ${JSON.stringify(elos)}`);
        else ok(where, `estimated Elo ${elos.join(' / ')}`);
    }

    // Stepping through the game moves the counter
    // (on phones the Report has no move buttons, so step from Review)
    if (vp.phone) await page.click('.tab-button[data-tab="coach"]');
    const counter = () => page.$eval('#move-counter', el => el.innerText.trim());
    const click = async sel => { await page.locator(sel).click(); await page.waitForTimeout(150); };
    // Phones have no Start and End buttons (hidden on purpose to make room), only back and forward
    if (!vp.phone) await click('#restart');
    const atStart = await counter();
    await click('#forward');
    const afterOne = await counter();
    // The counter counts full moves (1. e4 e5 is all "Move 1"), so a phone steps two more plies to reach move 2
    if (vp.phone) { await click('#forward'); await click('#forward'); }
    else await click('#skip-to-end');
    const atEnd = await counter();
    await click('#backward');
    const backOne = await counter();
    if (!/^Start/.test(atStart)) fail(where, `the game does not open at the start: "${atStart}"`);
    else if (afterOne === atStart) fail(where, 'forward did not move');
    else if (atEnd === afterOne || backOne === atEnd) fail(where, `forward/back did not move: ${afterOne} → ${atEnd} → ${backOne}`);
    else ok(where, `navigation: ${atStart} → ${afterOne} → ${atEnd} → ${backOne}`);

    // Every button of the coach panel can be reached and pressed (not hidden under the move buttons)
    await page.click('.tab-button[data-tab="coach"]');
    await page.evaluate(() => document.querySelectorAll('#coach-tab details').forEach(d => { d.open = true; }));
    // (#coach-reset is hidden on purpose, so it is not in this list)
    for (const sel of ['#coach-key', '#coach-use-key', '#coach-report', '#coach-mictest']) {
        if (sel === '#coach-use-key' && vp.phone) continue; // phones show the field only (golden.cjs)
        if (sel === '#coach-report' && vp.phone) continue; // phones: Save transcript is a menu item (savemenu.cjs)
        // on phones Save transcript is pinned above the dock once the coach is set up (a key is in)
        if (sel === '#coach-report' && vp.phone) { await page.fill('#coach-key', 'AIzaTESTKEY0000000000000000000000000000'); await page.waitForTimeout(800); }
        // on phones Mic test lives in Settings (Coach options)
        if (sel === '#coach-mictest' && vp.phone) { await page.click('.tab-button[data-tab="settings"]'); await page.evaluate(() => document.querySelectorAll('#settings-tab details').forEach(d => { d.open = true; })); await page.click('.coach-voice-toggle'); }
        const r = await reachable(page, sel);
        if (r.ok) ok(where, `${sel} can be pressed`);
        else fail(where, `${sel} ${r.why}`);
    }

    // How much of the panel shows between the board and the move buttons (phones)
    if (vp.phone) {
        await page.evaluate(() => window.scrollTo(0, 0));
        const room = await page.evaluate(() => {
            const board = document.getElementById('chessboard')?.getBoundingClientRect();
            const bar = document.querySelector('.bottom-content')?.getBoundingClientRect();
            return board && bar ? Math.round(bar.top - board.bottom) : null;
        });
        console.log(`info ${where}: ${room}px of panel between the board and the move buttons before scrolling`);
    }

    if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
    else ok(where, 'no page errors');
    await ctx.close();
}

(async () => {
    const browser = await chromium.launch();
    try {
        for (const vp of VIEWPORTS) {
            try { await checkViewport(browser, vp); }
            catch (e) { fail(vp.name, e.message.split('\n')[0]); }
        }
        // A player name from a shared link must show as text, never run as HTML
        try {
            const { ctx, page, errors } = await openGame(browser, VIEWPORTS[4], XSS);
            await page.click('.tab-button[data-tab="summary"]');
            await page.waitForTimeout(300);
            const ran = await page.evaluate(() => window.__xss === 1);
            if (ran) fail('player names', 'HTML in a player name ran on the page');
            else ok('player names', 'HTML in a player name is shown as text');
            if (errors.length) fail('player names', errors.join(' | '));
            await ctx.close();
        } catch (e) { fail('player names', e.message.split('\n')[0]); }
    } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} browser check(s) FAILED` : 'browser tests passed');
    process.exit(failures.length ? 1 : 0);
})();
