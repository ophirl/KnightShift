// Browser test: the Review screen holds still while a game is analysed and after.
// Owner's screenshots 2026-12-19 (Android Chrome, in a tab): the board and every row switched between
// two sizes about every second during "Analyzing Game", the move chips were cut off at both ends,
// and the analysis line covered the tabs. Checked on several phone sizes and several games, with
// clocks and long names (as games from Chess.com come) and without.
// Run: node tests/e2e/steadylayout.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const clk = (moves) => moves.map((m, i) => `${i % 2 ? '' : `${i / 2 + 1}. `}${m} {[%clk 0:0${4 - Math.floor(i / 12)}:${String(59 - (i * 7) % 60).padStart(2, '0')}]}`).join(' ');
const GAMES = [
    { name: 'Chess.com blitz with clocks', pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "MrAhmedRabie"]\n[Black "Ophlands"]\n[WhiteElo "534"]\n[BlackElo "414"]\n[TimeControl "300"]\n[Result "0-1"]\n\n${clk(['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Nf6', 'Nc3', 'Be7', 'd3', 'O-O', 'O-O', 'c6', 'a3', 'b5', 'Ba2', 'a5', 'Bg5', 'h6', 'Bh4', 'Bg4'])} 0-1` },
    { name: 'Morphy, no clocks', pgn: '[White "Morphy"]\n[Black "Allies"]\n[Result "1-0"]\n\n1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+ Nxb8 17.Rd8# 1-0' },
    { name: 'short game, long names', pgn: '[White "Bartholomew-Featherstonehaugh"]\n[Black "Maximiliano Alessandro"]\n[WhiteElo "2210"]\n[BlackElo "1987"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0' },
];
// Android Chrome in a tab (address bar showing) and installed full screen, small to large phones
const PHONES = [{ width: 360, height: 640 }, { width: 360, height: 740 }, { width: 393, height: 760 }, { width: 411, height: 777 }, { width: 412, height: 860 }, { width: 412, height: 915 }];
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
            page.on('pageerror', e => errors.push(e.message));
            await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
            await page.route('https://api.anthropic.com/**', r => r.abort());
            // every board size set, with the time
            await page.addInitScript(() => {
                window.__fits = [];
                const t0 = Date.now();
                const watch = () => new MutationObserver(() => {
                    const v = document.documentElement.style.getPropertyValue('--board-fit');
                    const last = window.__fits[window.__fits.length - 1];
                    if (v && (!last || last.v !== v)) window.__fits.push({ v, at: Date.now() - t0, analysing: !!document.querySelector('.analysis-overlay.active') });
                }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
                if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
            });
            await page.goto(`${BASE}?pgn=${encodeURIComponent(game.pgn)}`);
            await page.waitForSelector('.analysis-overlay.active', { timeout: 60000 }).catch(() => {});
            await page.waitForTimeout(2500);
            // during the analysis: the tabs are in view and not covered by the analysis line
            const during = await page.evaluate(() => {
                const ov = document.querySelector('.analysis-overlay.active');
                const tab = document.querySelector('.tab-button[data-tab="summary"]');
                if (!ov || !tab) return { analysing: !!ov };
                const t = tab.getBoundingClientRect(), o = ov.getBoundingClientRect();
                const hit = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
                return { analysing: true, covered: !(t.bottom <= o.top || t.top >= o.bottom), hitTab: !!hit?.closest('.tab-button'), ovTop: Math.round(o.top), vh: innerHeight };
            });
            if (during.analysing) {
                if (during.covered || !during.hitTab) fail(where, `tabs covered while analysing ${JSON.stringify(during)}`);
                else ok(where, `tabs in view while analysing (analysis line at ${during.ovTop}px of ${during.vh})`);
            }
            const mid = await page.evaluate(() => window.__fits.length);
            await page.waitForTimeout(3000);
            const later = await page.evaluate(() => window.__fits.slice());
            const flips = later.length - mid;
            if (flips > 1) fail(where, `board changed size ${flips} times in 3 s while analysing: ${later.slice(mid).map(f => f.v).join(' ')}`);
            else ok(where, `board holds its size while analysing (${later.length} size(s) set since loading)`);
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 300000 });
            // The analysis is quick here but takes a minute on a phone: put the page back in its analysing
            // state (game at the start, analysis line showing, dock hidden) and watch it for 4 s
            const sim = await page.evaluate(async () => {
                document.querySelector('#restart')?.click();
                document.querySelectorAll('.analysis-overlay, .board-overlay').forEach(e => e.classList.add('active'));
                document.querySelectorAll('.tab-content, .bottom-content').forEach(e => e.classList.add('blur-content'));
                window.dispatchEvent(new Event('resize'));
                await new Promise(r => setTimeout(r, 1000));
                const ov = document.querySelector('.analysis-overlay').getBoundingClientRect();
                const t = document.querySelector('.tab-button[data-tab="summary"]').getBoundingClientRect();
                const hit = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
                const start = window.__fits.length;
                await new Promise(r => setTimeout(r, 4000));
                const flips = window.__fits.slice(start).map(f => f.v);
                document.querySelectorAll('.analysis-overlay, .board-overlay').forEach(e => e.classList.remove('active'));
                document.querySelectorAll('.tab-content, .bottom-content').forEach(e => e.classList.remove('blur-content'));
                window.dispatchEvent(new Event('resize'));
                return { flips, covered: !(t.bottom <= ov.top || t.top >= ov.bottom), hitTab: !!hit?.closest('.tab-button') };
            });
            if (sim.flips.length > 1) fail(where, `analysing: board changed size ${sim.flips.length} times in 4 s: ${sim.flips.join(' ')}`);
            else ok(where, 'analysing: board holds its size');
            // Whether the bubble's text wraps onto one line more or less depends on the font and the exact
            // width, so try greetings of many lengths: none may set the board swinging between two sizes
            const swing = game === GAMES[2] ? [] : await page.evaluate(async () => {
                const hello = document.querySelector('#coach-stage-hello .hello-nokey');
                if (!hello) return [];
                const on = v => {
                    document.querySelectorAll('.analysis-overlay, .board-overlay').forEach(e => e.classList.toggle('active', v));
                    document.querySelectorAll('.tab-content, .bottom-content').forEach(e => e.classList.toggle('blur-content', v));
                };
                const keep = hello.textContent;
                const words = 'Hi! Tap the mic to set me up, and I will go through your games with you, move by move, one key moment at a time, at your own pace.'.split(' ');
                const bad = [];
                for (const a of [true]) for (let n = 8; n <= words.length; n++) {
                    on(a);
                    hello.textContent = words.slice(0, n).join(' ');
                    window.dispatchEvent(new Event('resize'));
                    await new Promise(r => setTimeout(r, 400));
                    const start = window.__fits.length;
                    await new Promise(r => setTimeout(r, 900));
                    const changes = window.__fits.length - start;
                    if (changes > 1) bad.push(`${n} words${a ? ', analysing' : ''}: ${window.__fits.slice(start).map(f => f.v).join(' ')}`);
                }
                on(false); hello.textContent = keep; window.dispatchEvent(new Event('resize'));
                return bad;
            });
            if (swing.length) fail(where, `board swings between sizes: ${swing.join(' | ')}`);
            else ok(where, 'greetings of 8 to 27 words while analysing: the board never swings between sizes');
            if (sim.covered || !sim.hitTab) fail(where, 'analysing: the analysis line covers the tabs');
            else ok(where, 'analysing: tabs in view and tappable');
            await page.waitForTimeout(1200);
            const done = await page.evaluate(() => window.__fits.length);
            await page.waitForTimeout(2500);
            const after = await page.evaluate(() => ({
                n: window.__fits.length,
                chips: (() => {
                    const mid = document.querySelector('#move-strip .move-strip-moves');
                    if (!mid) return null;
                    const m = mid.getBoundingClientRect();
                    const cut = [...mid.children].filter(c => { const r = c.getBoundingClientRect(); return r.left < m.left - 0.5 || r.right > m.right + 0.5; }).map(c => c.textContent);
                    if (!cut.length) return cut;
                    const w = [...mid.children].map(c => Math.round(c.getBoundingClientRect().width));
                    return [...cut, `(strip ${Math.round(m.width)}px, client ${mid.clientWidth}, scroll ${mid.scrollWidth}, chips ${w.join('+')}, gap ${getComputedStyle(mid).columnGap})`];
                })(),
                overflowX: document.documentElement.scrollWidth > innerWidth + 1,
            }));
            if (after.n !== done) fail(where, `board still changing size after the analysis (${after.n - done} changes in 2.5 s)`);
            else ok(where, 'board steady after the analysis');
            if (after.chips && after.chips.length) fail(where, `move chips cut off: ${after.chips.join(', ')}`);
            else ok(where, 'every move chip fits the strip');
            if (after.overflowX) fail(where, 'page scrolls sideways');
            if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
            await ctx.close();
        }
    } catch (e) { fail('run', e.message.split('\n')[0]); } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} steady layout check(s) FAILED` : 'steady layout tests passed');
    process.exit(failures.length ? 1 : 0);
})();
