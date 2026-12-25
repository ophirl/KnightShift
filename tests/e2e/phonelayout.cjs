// Browser test of the phone layout (After Hours rule 1, "the board is always there"):
// - on the Coach tab the whole board is above the move buttons, also on small phones;
// - Summary, Games and Settings pull their panel up under a thumbnail board, so a tap on a tab shows it;
// - tapping the thumbnail brings the full board back; wide screens are not changed.
// Run: node tests/e2e/phonelayout.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const PHONES = [
    { width: 360, height: 640 },
    { width: 375, height: 667 },
    { width: 412, height: 780 },
    { width: 412, height: 915 },
];

const failures = [];
const fail = (where, msg) => { failures.push(`${where}: ${msg}`); console.log(`FAIL ${where}: ${msg}`); };
const ok = (where, msg) => console.log(`ok   ${where}: ${msg}`);

async function open(browser, vp, query) {
    const phone = vp.width <= 655;
    const ctx = await browser.newContext({ viewport: vp, isMobile: phone, hasTouch: phone });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    // This test covers controls that golden.css hides on phones (parked, not removed), so it runs without that sheet.
    await page.route('**/assets/css/golden.css', r => r.fulfill({ contentType: 'text/css', body: '' }));
    await page.route('https://generativelanguage.googleapis.com/**', r => r.abort());
    await page.goto(`${BASE}${query}`);
    await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 300000 });
    await page.waitForTimeout(400);
    return { ctx, page, errors };
}

const rects = page => page.evaluate(() => {
    const r = sel => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
    return {
        board: r('#chessboard'), bar: r('.bottom-content'), nav: r('.tab-buttons'), stats: r('#summary-tab'),
        search: r('#games-tab .search-field'), settings: r('#settings-tab'), panelUp: document.body.classList.contains('panel-up'),
        scrollY: window.scrollY, vw: innerWidth,
    };
});

async function checkPhone(browser, vp) {
    const where = `phone ${vp.width}x${vp.height}`;
    const { ctx, page, errors } = await open(browser, vp, `?debug=1&pgn=${encodeURIComponent(PGN)}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);

    // Coach tab: the whole board sits above the move buttons, and it is not tiny
    let m = await rects(page);
    if (!m.board || !m.bar) fail(where, 'board or move buttons missing');
    else if (m.board.bottom > m.bar.top + 1) fail(where, `move buttons cover the board's bottom ${Math.round(m.board.bottom - m.bar.top)}px`);
    else if (m.board.width < m.vw * 0.59) fail(where, `board only ${Math.round(m.board.width)}px wide`);
    else ok(where, `Coach tab: whole ${Math.round(m.board.width)}px board above the move buttons`);

    // Summary: the panel comes up under a thumbnail board, its content on screen at once
    await page.click('.tab-button[data-tab="summary"]');
    await page.waitForTimeout(300);
    m = await rects(page);
    if (!m.panelUp) fail(where, 'Summary did not pull the panel up');
    else if (!(m.board.width <= 151 && m.board.width >= 80)) fail(where, `thumbnail board is ${Math.round(m.board.width)}px`);
    else if (!m.stats || m.stats.top > m.bar.top - 60) fail(where, `summary starts at ${m.stats && Math.round(m.stats.top)}, move buttons at ${Math.round(m.bar.top)}`);
    else ok(where, `Summary on screen at ${Math.round(m.stats.top)}px under a ${Math.round(m.board.width)}px board`);

    // The review starts on the Summary tab: the evaluation graph and a key-moments button that jumps
    const review = await page.evaluate(() => {
        const g = document.querySelector('#summary-tab #game-analysis-graph')?.getBoundingClientRect();
        const b = document.querySelector('#summary-key-moments .summary-key-btn');
        const r = b?.getBoundingClientRect();
        return { graph: g ? g.height : 0, button: !!b, buttonH: r ? r.height : 0, label: b ? b.textContent : '' };
    });
    if (review.graph < 60) fail(where, `no evaluation graph on the Summary tab (${review.graph}px)`);
    else if (!review.button || review.buttonH < 44) fail(where, `no key-moments button on the Summary tab (${review.buttonH}px)`);
    else {
        const c0 = await page.$eval('#move-counter', el => el.innerText);
        await page.click('#summary-key-moments .summary-key-btn');
        await page.waitForTimeout(300);
        const c1 = await page.$eval('#move-counter', el => el.innerText);
        const caption = await page.evaluate(() => { const el = document.getElementById('thumb-caption'); const r = el && el.getBoundingClientRect(); return { text: el ? el.innerText.trim() : '', h: r ? r.height : 0 }; });
        if (c0 === c1) fail(where, `"${review.label}" did not jump`);
        else if (!caption.text || caption.h < 10) fail(where, 'the move on the thumbnail is not named under it');
        else ok(where, `Summary review: graph and "${review.label}" (${c0} → ${c1}), caption "${caption.text.replace(/\s+/g, ' ')}"`);
    }

    // The move buttons still step the game while the panel is up
    const before = await page.$eval('#move-counter', el => el.innerText);
    await page.click('#forward');
    await page.waitForTimeout(200);
    const after = await page.$eval('#move-counter', el => el.innerText);
    if (before === after) fail(where, 'forward did nothing with the panel up');
    else ok(where, `forward with the panel up: ${before} → ${after}`);

    // The More options menu stays inside the screen, and Escape closes it
    await page.click('#popup-quick-menu');
    await page.waitForTimeout(300);
    const menu = await page.evaluate(() => {
        const r = document.querySelector('#quick-menu').getBoundingClientRect();
        return { left: r.left, right: r.right, shown: document.querySelector('#quick-menu').classList.contains('show'), vw: innerWidth };
    });
    if (!menu.shown) fail(where, 'More options did not open');
    else if (menu.left < 0 || menu.right > menu.vw) fail(where, `More options runs off the screen (${Math.round(menu.left)} to ${Math.round(menu.right)} of ${menu.vw})`);
    else ok(where, 'More options fits on the screen');
    await page.keyboard.press('Escape');
    if (await page.$eval('#quick-menu', el => el.classList.contains('show'))) fail(where, 'Escape did not close More options');

    // Typing an "f" or an arrow key in a field does not flip or step the board
    await page.click('.tab-button[data-tab="games"]');
    await page.waitForTimeout(200);
    const flipped0 = await page.evaluate(() => window.centichessApp?.board?.flipped);
    const counter0 = await page.$eval('#move-counter', el => el.innerText);
    await page.fill('#games-tab .search-field', '');
    await page.type('#games-tab .search-field', 'ffoo');
    await page.keyboard.press('ArrowRight');
    const flipped1 = await page.evaluate(() => window.centichessApp?.board?.flipped);
    const counter1 = await page.$eval('#move-counter', el => el.innerText);
    if (flipped0 !== flipped1) fail(where, 'typing "f" in the username field flipped the board');
    else if (counter0 !== counter1) fail(where, 'an arrow key in the username field stepped the game');
    else ok(where, 'typing in a field leaves the board alone');
    await page.fill('#games-tab .search-field', '');

    // Settings opens at its top
    await page.click('.tab-button[data-tab="settings"]');
    await page.waitForTimeout(300);
    m = await rects(page);
    if (!m.settings || m.settings.top > m.bar.top - 60) fail(where, 'Settings not on screen after the tap');
    else ok(where, 'Settings on screen after the tap');

    // Every switch has a name and can be flipped by tapping its name
    const switches = await page.evaluate(() => [...document.querySelectorAll('#settings-tab .toggle-input')].map(i => ({ id: i.id, name: i.getAttribute('aria-label'), role: i.getAttribute('role') })));
    if (!switches.length || switches.some(s => !s.name || s.role !== 'switch')) fail(where, `switches without a name: ${JSON.stringify(switches)}`);
    else {
        const day0 = await page.evaluate(() => document.body.classList.contains('day_theme'));
        await page.click('label.setting-sub-label[for="toggle-dayTheme"]');
        await page.waitForTimeout(200);
        const day1 = await page.evaluate(() => document.body.classList.contains('day_theme'));
        if (day0 === day1) fail(where, 'tapping "Day Theme" did not switch the theme');
        else ok(where, `${switches.length} named switches; tapping "Day Theme" switched the theme`);
        await page.click('label.setting-sub-label[for="toggle-dayTheme"]');
        await page.waitForTimeout(200);
    }

    // Tapping the thumbnail brings back the Coach tab and the full board (and does not pick up a piece)
    await page.click('#chessboard');
    await page.waitForTimeout(400);
    m = await rects(page);
    const coach = await page.$eval('.tab-button[data-tab="coach"]', el => el.classList.contains('active'));
    if (!coach || m.panelUp) fail(where, 'tapping the thumbnail did not go back to the Coach tab');
    else if (m.board.width < 200) fail(where, `board still small after going back: ${Math.round(m.board.width)}px`);
    else ok(where, 'thumbnail tap: back to the Coach tab and the full board');

    if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
    await ctx.close();
}

async function checkPlainVisit(browser, vp) {
    const where = `plain visit ${vp.width}x${vp.height}`;
    const { ctx, page, errors } = await open(browser, vp, '');
    const m = await rects(page);
    const games = await page.$eval('.tab-button[data-tab="games"]', el => el.classList.contains('active'));
    if (!games) fail(where, 'did not open on the Games tab');
    else if (!m.search || m.search.bottom > m.bar.top - 4) fail(where, `the username field is hidden (bottom ${m.search && Math.round(m.search.bottom)}, move buttons at ${Math.round(m.bar.top)})`);
    else ok(where, 'username field on screen without scrolling');
    // PGN tab: paste a game, load it, open it: it opens on the Coach tab with the full board
    await page.click('#games-tab .tag:has-text("PGN")');
    await page.fill('#pgn-textarea', PGN);
    await page.click('.pgn-load-button');
    const item = page.locator('.pgn-game-item').first();
    await item.waitFor({ timeout: 10000 });
    const label = await item.getAttribute('aria-label');
    if (!label || !/against|with/.test(label)) fail(where, `game row has no spoken label: ${label}`);
    else ok(where, `game row label: "${label}"`);
    await item.click();
    await page.waitForTimeout(600);
    await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 300000 });
    await page.waitForTimeout(300);
    const after = await rects(page);
    const coach = await page.$eval('.tab-button[data-tab="coach"]', el => el.classList.contains('active'));
    if (!coach || after.panelUp) fail(where, 'a game opened from the list did not go to the Coach tab');
    else ok(where, 'a game opened from the PGN list goes to the Coach tab and the full board');

    if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
    await ctx.close();
}

// Short desktop windows: the board and the player bar under it fit without scrolling
async function checkShortDesktop(browser, vp) {
    const where = `desktop ${vp.width}x${vp.height}`;
    const { ctx, page, errors } = await open(browser, vp, `?pgn=${encodeURIComponent(PGN)}`);
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
        const r = sel => document.querySelector(sel)?.getBoundingClientRect();
        const b = r('#chessboard'), p = r('.nameplate.bottom'), s = r('.sidebar');
        return { top: b.top, bottom: b.bottom, width: b.width, plate: p ? p.bottom : b.bottom, sidebar: s ? s.bottom : 0, vh: innerHeight };
    });
    console.log(`     ${where}: board ${Math.round(m.width)}px from ${Math.round(m.top)}, player bar ends ${Math.round(m.plate)}, sidebar ends ${Math.round(m.sidebar)}`);
    if (m.plate > m.vh + 1) fail(where, `the board's player bar ends below the window (${Math.round(m.plate)} > ${m.vh})`);
    else ok(where, 'board and player bar in the window');
    if (m.sidebar > m.vh + 1) fail(where, `the side panel ends below the window (${Math.round(m.sidebar)})`);
    if (m.width < Math.min(vp.width, vp.height) * 0.5 - 1) fail(where, `board too small (${Math.round(m.width)}px)`);
    if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
    await ctx.close();
}

async function checkDesktop(browser) {
    const where = 'desktop 1280x800';
    const { ctx, page, errors } = await open(browser, { width: 1280, height: 800 }, `?pgn=${encodeURIComponent(PGN)}`);
    const w0 = (await rects(page)).board.width;
    await page.click('.tab-button[data-tab="summary"]');
    await page.waitForTimeout(300);
    const m = await rects(page);
    if (m.panelUp || Math.abs(m.board.width - w0) > 1) fail(where, 'the wide layout changed on a tab tap');
    else ok(where, 'wide layout unchanged');
    if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
    await ctx.close();
}

// Upright tablets: the tab buttons sit above the fixed move buttons without scrolling
async function checkTablet(browser, vp) {
    const where = `tablet ${vp.width}x${vp.height}`;
    const { ctx, page, errors } = await open(browser, vp, `?pgn=${encodeURIComponent(PGN)}`);
    await page.waitForTimeout(300);
    const m = await rects(page);
    const scale = await page.evaluate(() => document.documentElement.style.getPropertyValue('--board-scale'));
    console.log(`     ${where}: board ${Math.round(m.board.width)}px at ${Math.round(m.board.top)}, tabs end ${Math.round(m.nav.bottom)}, move bar from ${Math.round(m.bar.top)}, scale ${scale || '80 (css)'}`);
    if (m.scrollY > 0) fail(where, `page opened scrolled (${m.scrollY})`);
    if (m.nav.bottom > m.bar.top + 1) fail(where, `the move buttons cover the tab buttons (tabs end ${Math.round(m.nav.bottom)}, bar starts ${Math.round(m.bar.top)})`);
    else ok(where, 'tab buttons above the move buttons');
    if (m.board.width < Math.min(vp.width, vp.height) * 0.5 - 1) fail(where, `board too small (${Math.round(m.board.width)}px)`);
    if (m.board.top < 0 || m.board.bottom > m.bar.top) fail(where, 'board not fully in view');
    // A plain tap on a tab works (Playwright refuses to click a covered button)
    await page.click('.tab-button[data-tab="summary"]', { timeout: 5000 });
    await page.waitForTimeout(300);
    if (!(await page.locator('#summary-tab.active').count())) fail(where, 'Summary tab did not open');
    else ok(where, 'Summary opens with a tap');
    if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
    await ctx.close();
}

// Sideways tablet: left alone (no fitted scale)
async function checkLandscapeTablet(browser) {
    const where = 'tablet 1024x768';
    const { ctx, page, errors } = await open(browser, { width: 1024, height: 768 }, `?pgn=${encodeURIComponent(PGN)}`);
    const scale = await page.evaluate(() => document.documentElement.style.getPropertyValue('--board-scale'));
    if (scale) fail(where, `landscape board was resized (scale ${scale})`);
    else ok(where, 'landscape layout unchanged');
    if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
    await ctx.close();
}

(async () => {
    const browser = await chromium.launch();
    try {
        for (const vp of PHONES) {
            try { await checkPhone(browser, vp); } catch (e) { fail(`phone ${vp.width}x${vp.height}`, e.message.split('\n')[0]); }
        }
        for (const vp of [PHONES[0], PHONES[3]]) {
            try { await checkPlainVisit(browser, vp); } catch (e) { fail(`plain visit ${vp.width}x${vp.height}`, e.message.split('\n')[0]); }
        }
        for (const vp of [{ width: 768, height: 1024 }, { width: 768, height: 920 }, { width: 820, height: 1180 }]) {
            try { await checkTablet(browser, vp); } catch (e) { fail(`tablet ${vp.width}x${vp.height}`, e.message.split('\n')[0]); }
        }
        try { await checkLandscapeTablet(browser); } catch (e) { fail('tablet 1024x768', e.message.split('\n')[0]); }
        try { await checkDesktop(browser); } catch (e) { fail('desktop', e.message.split('\n')[0]); }
        for (const vp of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
            try { await checkShortDesktop(browser, vp); } catch (e) { fail(`desktop ${vp.width}x${vp.height}`, e.message.split('\n')[0]); }
        }
    } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} phone layout check(s) FAILED` : 'phone layout tests passed');
    process.exit(failures.length ? 1 : 0);
})();
