// Browser test: lines are shown the way Chess.com does (owner's screen recording, 2026-12-19) on phones.
// A `play` line slides each move in with its squares tinted, the move strip shows the line's moves,
// the banner says where in the line the board is, Back/Forward step through the line (not the game),
// Back from the start or "Back to game" returns to the game, and the "Best line" button plays the
// engine's line from before the move. Checked at four phone sizes.
// Run: node tests/e2e/lineplay.cjs (needs the local server, see CLAUDE.md).
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "Morphy"]\n[Black "Allies"]\n[Result "1-0"]\n\n1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+ Nxb8 17.Rd8# 1-0';
const PHONES = [{ width: 360, height: 640 }, { width: 375, height: 667 }, { width: 412, height: 780 }, { width: 412, height: 915 }];
const failures = [];
const fail = (where, msg) => { failures.push(`${where}: ${msg}`); console.log(`FAIL ${where}: ${msg}`); };
const ok = (where, msg) => console.log(`ok   ${where}: ${msg}`);

const state = page => page.evaluate(() => {
    const cr = window.centichessApp.commandRunner || window.centichessApp.commands;
    const tree = cr.ui.moveTree;
    const squares = [...document.querySelectorAll(`#squares-${cr.ui.board.id} .square`)];
    const cls = c => squares.filter(x => x.classList.contains(c)).length;
    const r = el => el && el.getBoundingClientRect();
    const banner = document.getElementById('line-banner');
    const strip = document.getElementById('move-strip');
    const btn = document.querySelector('.stage-line-btn');
    const bubble = document.querySelector('#coach-stage .coach-msg.coach');
    return {
        ply: tree.getNodeIndex(tree.currentNode), detached: cr.detached, at: cr.lines.line ? cr.lines.line.at : null,
        fen: (cr.shownFen || '').split(' ')[0], boardFen: cr.ui.board.chess.fen().split(' ')[0], gameFen: tree.currentNode.fen.split(' ')[0],
        banner: banner && !banner.hidden ? banner.querySelector('.line-banner-text').textContent : null,
        stripLine: strip.classList.contains('is-line'), chips: [...strip.querySelectorAll('.move-strip-item')].map(b => b.textContent),
        current: strip.querySelector('[aria-current="step"]')?.textContent || null,
        moved: cls('move-dest'), check: cls('line-check'), best: cls('perfect-move'),
        btn: btn ? { right: r(btn).right, height: r(btn).height, text: btn.innerText.trim() } : null,
        bubbleRight: bubble ? r(bubble).right : null, vw: innerWidth, overflowX: document.documentElement.scrollWidth > innerWidth + 1,
    };
});

(async () => {
    const browser = await chromium.launch();
    try {
        for (const vp of PHONES) {
            const where = `${vp.width}x${vp.height}`;
            const ctx = await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
            await page.route('https://generativelanguage.googleapis.com/**', r => r.abort());
            // This test covers controls that golden.css hides on phones (parked, not removed), so it runs without that sheet.
            await page.route('**/assets/css/golden.css', r => r.fulfill({ contentType: 'text/css', body: '' }));
            await page.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
            await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
            await page.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 300000 });
            await page.evaluate(() => { const cr = window.centichessApp.commandRunner || window.centichessApp.commands; cr.playDelay = 700; });

            // a coach line to mate, played by itself
            await page.evaluate(() => (window.centichessApp.commandRunner || window.centichessApp.commands).run('show before 15. Bxd7+\nplay 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#'));
            let s = await state(page);
            if (s.banner !== 'Line · start' || !s.stripLine || s.chips[0] !== '15. Bxd7+') fail(where, `line start: ${JSON.stringify([s.banner, s.stripLine, s.chips])}`);
            else ok(where, 'line starts: banner, strip shows the line\'s moves');
            await page.waitForFunction(() => (window.centichessApp.commandRunner || window.centichessApp.commands).lines.line?.at === 4, null, { timeout: 15000 });
            await page.waitForTimeout(400);
            s = await state(page);
            if (s.banner !== 'Line · checkmate' || s.check !== 1 || s.moved !== 1 || s.current !== '17. Rd8#' || s.fen !== s.boardFen) fail(where, `line end: ${JSON.stringify(s)}`);
            else ok(where, 'line ends in mate: red king, tinted move, last chip marked, board = line');
            if (s.ply !== 28) fail(where, `the game moved while the line played (ply ${s.ply})`);

            // the dock's Back steps through the line, not the game
            await page.click('#backward'); await page.waitForTimeout(350);
            await page.click('#backward'); await page.waitForTimeout(350);
            s = await state(page);
            if (s.at !== 2 || s.banner !== 'Line · 3 of 5' || s.ply !== 28 || s.check !== 1 || s.fen !== s.boardFen) fail(where, `Back x2: ${JSON.stringify(s)}`);
            else ok(where, 'Back steps back in the line (captured knight put back), game untouched');
            await page.click('#forward'); await page.waitForTimeout(350);
            s = await state(page);
            if (s.at !== 3 || s.fen !== s.boardFen) fail(where, `Forward: ${JSON.stringify([s.at, s.fen, s.boardFen])}`);
            else ok(where, 'Forward steps on in the line');
            // a chip jumps there
            await page.$eval('#move-strip .move-strip-item', b => b.click()); await page.waitForTimeout(350);
            s = await state(page);
            if (s.fen !== s.boardFen || !s.current) fail(where, `chip tap: ${JSON.stringify(s)}`);
            else ok(where, `tapping a chip goes to that move (${s.current})`);

            // Back to game
            await page.click('#line-banner button'); await page.waitForTimeout(300);
            s = await state(page);
            if (s.detached || s.banner || s.stripLine || s.boardFen !== s.gameFen || s.moved < 1) fail(where, `Back to game: ${JSON.stringify(s)}`);
            else ok(where, 'Back to game: game position with its last move tinted, game strip back');

            // "Best line" in the bubble: on the mistake 14... Qe6
            await page.evaluate(() => { const app = window.centichessApp; const cr = app.commandRunner || app.commands; cr.run('show 14... Qe6'); });
            await page.waitForTimeout(500);
            s = await state(page);
            if (!s.btn) fail(where, 'no Best line button on the mistake');
            else {
                if (s.btn.right > s.bubbleRight + 0.5 || s.overflowX) fail(where, `Best line button sticks out: ${s.btn.right} > ${s.bubbleRight}`);
                else ok(where, `"${s.btn.text}" button inside the bubble (${Math.round(s.btn.height)}px tall)`);
                await page.click('.stage-line-btn');
                await page.waitForFunction(() => (window.centichessApp.commandRunner || window.centichessApp.commands).lines.line?.at === 0, null, { timeout: 8000 });
                await page.waitForTimeout(300);
                s = await state(page);
                if (!/^Best line · 1 of/.test(s.banner || '') || s.best < 2 || s.fen !== s.boardFen) fail(where, `Best line first move: ${JSON.stringify(s)}`);
                else ok(where, 'Best line: first move with the Best tint and badge');
                // Back from the start returns to the game
                await page.click('#backward'); await page.waitForTimeout(350);
                await page.click('#backward'); await page.waitForTimeout(350);
                s = await state(page);
                if (s.detached || s.ply !== 28) fail(where, `Back from the line's start: ${JSON.stringify([s.detached, s.ply])}`);
                else ok(where, 'Back from the line\'s start returns to the game');
            }
            if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
            await ctx.close();
        }
    } catch (e) { fail('run', e.message.split('\n')[0]); } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} line check(s) FAILED` : 'line play tests passed');
    process.exit(failures.length ? 1 : 0);
})();
