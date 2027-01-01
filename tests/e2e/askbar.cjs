// Browser test: the coach works by typing and reading only. No voice code runs and no voice control is left;
// on a phone the dock's button opens the question field, a long answer is read page by page from its start,
// Stop works, and the board keeps its size. Run: node tests/e2e/askbar.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');
const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const ANSWER = 'Knight to f6 on move three was the mistake; better was pawn to g6. It attacks the queen but leaves the f7 pawn to the king alone, and queen takes f7 is checkmate. Want to see how pawn to g6 holds?';
const failures = [];
const check = (cond, msg) => { if (cond) console.log(`ok   ${msg}`); else { failures.push(msg); console.log(`FAIL ${msg}`); } };
const words = s => s.replace(/…/g, ' ').replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean).join(' ');

async function run(browser, vp) {
    const phone = vp.width <= 655, at = `${vp.width}x${vp.height}`;
    const ctx = await browser.newContext({ viewport: vp, isMobile: phone, hasTouch: phone });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
        window.__voice = [];
        localStorage.setItem('centichess.bargeIn', '0');   // left behind by an older version
        const spy = name => Object.defineProperty(window, name, { configurable: true, get() { window.__voice.push(name); return undefined; } });
        ['speechSynthesis', 'SpeechSynthesisUtterance', 'SpeechRecognition', 'webkitSpeechRecognition'].forEach(spy);
    });
    let hang = false, asked = 0;
    await page.route('https://lichess.org/**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    await page.route('https://generativelanguage.googleapis.com/**', r => {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
        asked++;
        if (hang) return;   // never answers
        r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: ANSWER }] }, finishReason: 'STOP' }] })}\n\n` });
    });
    await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
    await page.waitForFunction(() => window.centichessApp && !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
    await page.click('.tab-button[data-tab="coach"]');
    await page.fill('#coach-key', 'AIzaTESTKEY0000000000000000000000000000');
    await page.press('#coach-key', 'Enter');
    await page.waitForTimeout(1200);
    const board = () => page.$eval('#chessboard', b => Math.round(b.getBoundingClientRect().width));
    const before = await board();
    const bubble = () => page.$eval('#coach-stage-text', e => e.textContent);
    const open = async () => { if (phone) await page.click('#dock-ask'); };

    if (phone) check(!(await page.isVisible('#coach-text')), `${at}: the question field is closed until asked for`);
    await open();
    check(await page.isVisible('#coach-text') && await page.isVisible('#coach-send'), `${at}: question field and Send show`);
    if (phone) {
        check(await page.evaluate(() => document.activeElement.id === 'coach-text'), `${at}: the field is ready to type in`);
        const g = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { left: r('#ask-bar').left, right: r('#coach-send').right, bottom: r('#ask-bar').bottom, dock: r('.bottom-content').top, w: innerWidth }; });
        check(g.left >= 0 && g.right <= g.w && Math.abs(g.bottom - g.dock) <= 2, `${at}: the bar sits on the dock ${JSON.stringify(g)}`);
        check(await board() === before, `${at}: the board keeps its size`);
        // the on-screen keyboard covers the lower part of the page: the bar moves above it
        const lifted = await page.evaluate(() => {
            const vv = window.visualViewport;
            Object.defineProperty(vv, 'height', { configurable: true, value: innerHeight - 300 });
            vv.dispatchEvent(new Event('resize'));
            const b = document.getElementById('ask-bar').getBoundingClientRect().bottom;
            delete vv.height; vv.dispatchEvent(new Event('resize'));
            return { b, limit: innerHeight - 300 };
        });
        check(lifted.b <= lifted.limit, `${at}: the bar moves above the keyboard ${JSON.stringify(lifted)}`);
        await page.screenshot({ path: `/tmp/askbar-open-${at}.png` });
    }
    await page.fill('#coach-text', 'why did I lose?');
    await page.click('#coach-send');
    await page.waitForFunction(() => /^Tokens/.test(document.getElementById('coach-status').textContent), null, { timeout: 20000 });
    check(asked === 1, `${at}: Send asks the coach once`);
    if (phone) check(!(await page.isVisible('#coach-text')), `${at}: the field closes after sending`);

    // the arrows never cover the answer or the player's name
    const clear = async when => {
        const o = await page.evaluate(() => {
            const pager = document.getElementById('coach-pager');
            if (!pager.offsetWidth) return { none: true };
            const p = pager.getBoundingClientRect(), range = document.createRange();
            range.selectNodeContents(document.getElementById('coach-stage-text'));
            const hit = r => r.left < p.right && r.right > p.left && r.top < p.bottom - 1 && r.bottom > p.top + 1;
            return { text: [...range.getClientRects()].some(hit), name: hit(document.querySelector('.nameplate.top .profile').getBoundingClientRect()), pager: [p.left, p.top, p.right, p.bottom].map(Math.round) };
        });
        check(!o.text && !o.name && (!phone || !o.none), `${at}: the page arrows cover nothing ${when} ${JSON.stringify(o)}`);
    };
    await clear('at the start');

    // the answer starts at its first words, and the arrows lead through all of it
    check((await bubble()).startsWith('Knight to f6'), `${at}: the answer opens on its first page`);
    await page.screenshot({ path: `/tmp/askbar-answer-${at}.png` });
    const pages = [await bubble()];
    while (await page.isVisible('#coach-next') && await page.isEnabled('#coach-next') && pages.length < 12) { await page.click('#coach-next'); pages.push(await bubble()); }
    if (phone) check(pages.length > 1, `${at}: a long answer has ${pages.length} pages`);
    check(words(pages.join(' ')) === words(ANSWER), `${at}: every word of the answer can be read`);
    const cut = await page.$eval('#coach-stage-text', e => e.scrollHeight - e.clientHeight);
    check(cut <= 2, `${at}: the last page is not cut off (${cut}px)`);
    if (pages.length > 1) { await page.click('#coach-prev'); check(await bubble() === pages[pages.length - 2], `${at}: the back arrow returns a page`); }
    check(await board() === before, `${at}: the board has the same size with an answer`);

    // Stop ends a question that gets no answer, and the next one works
    hang = true;
    await open();
    await page.fill('#coach-text', 'and now?');
    await page.press('#coach-text', 'Enter');
    await page.waitForTimeout(400);
    if (phone) { check(await page.getAttribute('#dock-ask', 'aria-label') === 'Stop the coach', `${at}: the dock button is Stop while the coach answers`); await page.click('#dock-ask'); }
    else await page.click('#coach-stop');
    await page.waitForTimeout(200);
    check(await page.evaluate(() => !document.querySelector('#coach-stage-bubble.thinking') && !document.querySelector('#coach-controls.busy')), `${at}: Stop leaves no thinking dots behind`);
    hang = false;
    for (let i = 0; i < 6; i++) await page.click('#forward');   // on a move, the bubble has a title row too
    await page.waitForTimeout(300);
    await open();
    await page.fill('#coach-text', 'again');
    await page.press('#coach-text', 'Enter');
    await page.waitForFunction(() => document.getElementById('coach-stage-text').textContent.startsWith('Knight to f6'), null, { timeout: 20000 }).then(() => check(true, `${at}: asking again works`), () => check(false, `${at}: asking again works`));
    await page.waitForTimeout(300);
    await clear('under a title row');
    await page.screenshot({ path: `/tmp/askbar-title-${at}.png` });

    const left = await page.evaluate(() => ({
        used: window.__voice, stored: localStorage.getItem('centichess.bargeIn'),
        controls: [...document.querySelectorAll('button, label, select, input')].map(e => `${e.id} ${e.textContent} ${e.getAttribute('aria-label') || ''} ${e.placeholder || ''}`).filter(t => /\b(mic|microphone|voice|speak|listen|talk|interrupt)/i.test(t)),
    }));
    check(!left.used.length, `${at}: no browser speech feature is touched ${left.used.join(',')}`);
    check(!left.controls.length, `${at}: no voice control is left ${left.controls.join(' | ')}`);
    check(left.stored === null, `${at}: the old talk-over setting is removed from the phone`);
    check(!errors.length, `${at}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
}

(async () => {
    const browser = await chromium.launch();
    try { for (const vp of [{ width: 360, height: 640 }, { width: 412, height: 915 }, { width: 1280, height: 800 }]) await run(browser, vp); }
    catch (e) { check(false, e.message.split('\n')[0]); } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} ask bar check(s) FAILED` : 'ask bar tests passed');
    process.exit(failures.length ? 1 : 0);
})();
