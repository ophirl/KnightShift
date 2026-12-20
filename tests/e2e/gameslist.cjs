// Games list rows on a narrow phone, with made-up Chess.com answers (the real site can't be reached
// from the test machine). Each row says when the game was played, and stays on one line.
// Run: node tests/e2e/gameslist.cjs (needs a static server; see tests/e2e/app.cjs)
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const failures = [];
const fail = msg => { failures.push(msg); console.log(`FAIL ${msg}`); };
const ok = msg => console.log(`ok   ${msg}`);

const now = Math.floor(Date.now() / 1000);
const game = (i, opp, endTime) => ({
    url: `https://www.chess.com/game/live/${1000 + i}`,
    end_time: endTime,
    rated: true,
    pgn: `[White "hikaru"]\n[Black "${opp}"]\n[Result "1-0"]\n[WhiteElo "3300"]\n[BlackElo "${2800 + i}"]\n[TimeControl "180"]\n\n1. e4 e5 1-0`,
});
const GAMES = [
    game(1, 'A_really_long_opponent_name_here', now - 3600),
    game(2, 'superman', now - 3 * 86400),
    game(3, 'shortname', now - 400 * 86400),
];
const json = body => ({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

(async () => {
    const browser = await chromium.launch();
    try {
        const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
        await page.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('https://lichess.org/**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
        await page.route('https://api.anthropic.com/**', r => r.abort());
        await page.route('https://api.chess.com/**', r => {
            const u = r.request().url();
            if (u.endsWith('/games/archives')) return r.fulfill(json({ archives: ['https://api.chess.com/pub/player/hikaru/games/2026/12'] }));
            if (/\/games\/\d{4}\/\d{2}$/.test(u)) return r.fulfill(json({ games: GAMES }));
            return r.fulfill(json({}));
        });
        await page.goto(BASE);
        await page.click('.tab-button[data-tab="games"]');
        const field = page.locator('#games-tab input[placeholder*="username" i]').first();
        await field.fill('hikaru');
        await field.press('Enter');
        await page.waitForSelector('#games-tab .game-item', { timeout: 30000 });
        await page.waitForTimeout(300);
        const rows = await page.$$eval('#games-tab .game-item', els => els.map(el => {
            const b = el.getBoundingClientRect();
            return {
                label: el.getAttribute('aria-label'), date: el.querySelector('.game-date')?.textContent || '',
                height: b.height, right: b.right, overflow: el.scrollWidth > el.clientWidth + 1,
                result: el.querySelector('.result')?.getBoundingClientRect().right || 0,
            };
        }));
        console.log(rows.map(r => `     ${r.date} | ${r.label} | ${Math.round(r.height)}px`).join('\n'));
        if (rows.length !== GAMES.length) fail(`${rows.length} rows for ${GAMES.length} games`);
        if (rows[0]?.date !== 'Today' && rows[0]?.date !== 'Yesterday') fail(`newest game dated "${rows[0]?.date}"`);
        if (!/\d{4}$/.test(rows[2]?.date || '')) fail(`a game from last year shows no year ("${rows[2]?.date}")`);
        if (rows.some(r => !r.date)) fail('a row has no date');
        else ok('every row says when the game was played');
        if (rows.some(r => !r.label || !r.label.includes(r.date))) fail('a row label leaves out the date');
        const tall = rows.filter(r => r.height > 70 || r.overflow || r.result > 360);
        if (tall.length) fail(`${tall.length} row(s) wrap or spill past the screen (long names should be cut with "...")`);
        else ok('rows stay on one line at 360 px, long names cut');
        if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
        await ctx.close();
    } catch (e) { fail(e.message.split('\n')[0]); } finally { await browser.close(); }
    console.log(failures.length ? `${failures.length} games list check(s) FAILED` : 'games list tests passed');
    process.exit(failures.length ? 1 : 0);
})();
