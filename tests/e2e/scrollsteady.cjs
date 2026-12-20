// Browser test: on phones the Review board keeps one size and stays whole while the page scrolls, and a
// key never shows in the coach's question box.
// Owner's screenshots 2026-12-20 (Android Chrome, in a tab): the board changed size as he scrolled
// (Chrome's address bar hides and shows, and the old fit followed it), its top went under the tabs when
// he scrolled down to the coach's box, the bubble cut the move's name to "Q..", and his Claude key
// showed in plain text in the question box. Checked on several phone sizes and games.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
// screenshots for the design and accessibility review, only when asked for (SHOTS_DIR)
const SHOTS = process.env.SHOTS_DIR || null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null;

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const GAMES = [
    { name: 'Morphy', pgn: '[White "Morphy"]\n[Black "Allies"]\n[Result "1-0"]\n\n1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+ Nxb8 17.Rd8# 1-0' },
    { name: 'blitz with clocks', pgn: '[Event "Live Chess"]\n[Site "Chess.com"]\n[White "RealMasterking"]\n[Black "OmerZ95"]\n[WhiteElo "855"]\n[BlackElo "854"]\n[Result "1-0"]\n\n1. e4 {[%clk 0:04:58]} e5 {[%clk 0:04:57]} 2. Nf3 {[%clk 0:04:55]} Nc6 {[%clk 0:04:50]} 3. Bc4 {[%clk 0:04:49]} Nf6 {[%clk 0:04:45]} 4. Ng5 {[%clk 0:04:40]} d5 {[%clk 0:04:30]} 5. exd5 {[%clk 0:04:28]} Nxd5 {[%clk 0:04:20]} 6. Nxf7 {[%clk 0:04:10]} Kxf7 {[%clk 0:04:00]} 7. Qf3+ {[%clk 0:03:55]} Ke6 {[%clk 0:03:40]} 1-0' },
];
const PHONES = [{ width: 360, height: 640 }, { width: 360, height: 740 }, { width: 393, height: 760 }, { width: 411, height: 777 }, { width: 412, height: 915 }];
const KEY = 'sk-ant-api03-' + 'A1b2C3d4E5'.repeat(9);
const failures = [];
const fail = (where, msg) => { failures.push(`${where}: ${msg}`); console.log(`FAIL ${where}: ${msg}`); };
const ok = (where, msg) => console.log(`ok   ${where}: ${msg}`);

(async () => {
    const browser = await chromium.launch();
    try {
        for (const game of GAMES) for (const vp of PHONES) {
            const where = `${vp.width}x${vp.height} ${game.name}`;
            const ctx = await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true });
            const page = await ctx.newPage();
            // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
            await page.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
            const errors = [];
            const sent = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
            await page.route('https://api.anthropic.com/**', r => { sent.push(r.request().postData() || ''); r.abort(); });
            await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(game.pgn)}`);
            await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
            await page.click('.tab-button[data-tab="coach"]');
            await page.waitForTimeout(800);
            // a move with a verdict on the board, as in his screenshot
            await page.evaluate(() => { const t = window.centichessApp.chessUI?.moveTree || window.centichessApp.moveTree; const n = t?.mainline?.[Math.min(12, t.mainline.length - 1)]; if (n) (window.centichessApp.chessUI?.moveNavigator || window.centichessApp.moveNavigator)?.handleTreeNodeClick(n); }).catch(() => {});
            await page.waitForTimeout(800);
            await shot(page, `${vp.width}x${vp.height}-${game.name.replace(/\W+/g, '-')}-top`);
            const size = () => page.evaluate(() => Math.round(document.getElementById('chessboard').getBoundingClientRect().width));
            const before = await size();

            // 1. Chrome's address bar hides (the visible height grows) and the keyboard opens (it shrinks)
            for (const dh of [70, -300, 0]) {
                await page.evaluate(dh => {
                    const h = 0 + (window.__h0 ||= window.innerHeight) + dh;
                    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => h });
                    if (window.visualViewport) Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => h });
                    window.dispatchEvent(new Event('resize'));
                    window.visualViewport?.dispatchEvent(new Event('resize'));
                }, dh);
                await page.waitForTimeout(500);
                const now = await size();
                if (now !== before) fail(where, `board went from ${before}px to ${now}px when the visible height changed by ${dh}px`);
            }
            ok(where, `board stays ${before}px as the address bar and keyboard come and go`);

            // 2. scrolled to the bottom (the coach's key box): the board stays whole and still, under the tabs
            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            await page.waitForTimeout(500);
            const s = await page.evaluate(() => {
                const r = document.getElementById('chessboard').getBoundingClientRect();
                const tabs = document.querySelector('.tab-buttons').getBoundingClientRect();
                const key = document.getElementById('coach-key');
                const k = key && key.offsetParent ? key.getBoundingClientRect() : null;
                const base = { stuck: document.body.classList.contains('board-stuck'), top: r.top, bottom: r.bottom, tabs: tabs.bottom, width: Math.round(r.width), scrolled: window.scrollY };
                if (!k) return { ...base, keyFree: true };
                // as a tap or the keyboard would bring it up: into view, clear of the stuck board and the dock
                key.scrollIntoView({ block: 'center', behavior: 'instant' });
                const k2 = key.getBoundingClientRect();
                const hit = document.elementFromPoint(k2.left + k2.width / 2, k2.top + k2.height / 2);
                const name = hit ? (hit.id ? '#' + hit.id : (hit.getAttribute('class') || hit.tagName).split(' ')[0]) : 'nothing';
                return { ...base, keyFree: hit === key, coveredBy: name };
            });
            await shot(page, `${vp.width}x${vp.height}-${game.name.replace(/\W+/g, '-')}-scrolled`);
            if (s.width !== before) fail(where, `board changed size when scrolled (${before} -> ${s.width})`);
            if (s.stuck && s.top < s.tabs - 1) fail(where, `stuck board's top is under the tabs (${Math.round(s.top)} < ${Math.round(s.tabs)})`);
            if (!s.stuck && s.scrolled > 0) ok(where, 'small screen: the board scrolls as before, so the coach box has room');
            if (!s.keyFree) fail(where, `the key box is covered by ${s.coveredBy} when scrolled to it`);
            else ok(where, `scrolled down: board ${s.stuck ? 'stays whole under the tabs' : 'scrolls'}, key box reachable`);
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.waitForTimeout(300);
            const back = await size();
            if (back !== before) fail(where, `board changed size after scrolling back (${before} -> ${back})`);

            // 3. the bubble shows the whole move name and never stands empty
            const b = await page.evaluate(() => {
                const t = document.querySelector('#coach-stage-head .stage-title');
                if (!t) return null;
                const best = document.querySelector('#coach-stage-head .stage-best');
                return { cut: t.scrollWidth > t.clientWidth + 1 || /\.\.|…$/.test(t.textContent), text: t.textContent, best: best && getComputedStyle(best).display !== 'none' ? best.textContent : '' };
            });
            if (b && b.cut) fail(where, `move name cut off in the bubble: "${b.text}"`);
            if (b && !b.best) fail(where, 'the silent bubble has nothing under the move name');
            if (b) ok(where, `bubble head "${b.text}" whole, then "${b.best}"`);

            // 4. a key in the question box: cleared at once, never sent, never on screen
            if (vp.width === 412 && vp.height === 915) {
                await page.fill('#coach-key', KEY);
                await page.waitForTimeout(300);
                await page.evaluate(() => { document.getElementById('coach-controls').hidden = false; });
                await page.fill('#coach-text', KEY);
                await page.waitForTimeout(300);
                const box = await page.inputValue('#coach-text');
                const shown = await page.evaluate(k => document.body.innerText.includes(k) || [...document.querySelectorAll('input,textarea')].some(e => e.value.includes(k)), KEY);
                await page.fill('#coach-text', 'my key is ' + KEY);
                await page.press('#coach-text', 'Enter');
                await page.waitForTimeout(500);
                if (box) fail(where, 'the key stayed in the question box');
                if (shown) fail(where, 'the key is on screen');
                if (sent.some(b => b.includes(KEY))) fail(where, 'the key was sent as a question');
                if (!box && !shown && !sent.some(b => b.includes(KEY))) ok(where, 'a key in the question box is cleared, not shown and not sent');
            }
            if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
            await ctx.close();
        }
    } finally { await browser.close(); }
    if (failures.length) { console.log(`${failures.length} failed`); process.exit(1); }
    console.log('all passed');
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
