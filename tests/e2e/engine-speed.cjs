// Browser check: which Stockfish build each "Engine Type" really runs, how long it takes to start,
// and how long a full game review takes. Served like GitHub Pages (no cross-origin isolation),
// phone-sized window. The Lichess online lookup is blocked so the times measure the engine in the
// browser, unless ONLINE=1. Writes a JSON summary to stdout (and to $SPEED_OUT if set).
//
// Fails when: the default engine is not Stockfish 17 Lite, a review falls back to another engine,
// a position gets no evaluation, a review of the sample game (87 half-moves, depth 14) takes longer
// than BUDGET_MS, or engine workers are left running after a review.
const { chromium } = require('playwright');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://localhost:8161/centichess';
const BUDGET_MS = Number(process.env.BUDGET_MS || 60000);
const PER_ENGINE_TIMEOUT_MS = Number(process.env.PER_ENGINE_TIMEOUT_MS || 300000);
const ONLINE = process.env.ONLINE === '1';
const ENGINES = (process.env.ENGINES || 'stockfish-17-lite,stockfish-16-nnue,stockfish-16-lite,stockfish-11,stockfish-11-classic').split(',');
const DEPTH = Number(process.env.DEPTH || 14);

// Kasparov - Topalov, Wijk aan Zee 1999
const PGN = `1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7 12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1 36. Bf1 Rd2 37. Rd7 Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3 41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7 1-0`;

async function newPage(browser) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('page error:', e.message.slice(0, 200)));
    if (!ONLINE) await page.route(/lichess\.org/, r => r.abort());
    // Count engine workers that are started and stopped
    await page.addInitScript(() => {
        const W = window.Worker;
        window.__workers = { started: 0, terminated: 0, scripts: {} };
        window.Worker = class extends W {
            constructor(url, opts) {
                super(url, opts);
                window.__workers.started++;
                const s = String(url).split('/').pop();
                window.__workers.scripts[s] = (window.__workers.scripts[s] || 0) + 1;
            }
            terminate() { window.__workers.terminated++; return super.terminate(); }
        };
    });
    await page.goto(`${BASE}/index.html?debug=1`);
    await page.waitForTimeout(1500);
    return { ctx, page };
}

(async () => {
    const browser = await chromium.launch();
    const results = [];
    let failed = [];

    for (const engineType of ENGINES) {
        const { ctx, page } = await newPage(browser);
        const run = page.evaluate(async ({ engineType, PGN, DEPTH }) => {
            const root = location.pathname.replace(/\/index\.html$/, '');
            const { Engine } = await import(`${root}/src/evaluation/Engine.js`);
            const { MoveEvaluator } = await import(`${root}/src/evaluation/MoveEvaluator.js`);
            const out = { engineType, isolated: self.crossOriginIsolated, cores: navigator.hardwareConcurrency };

            // 1. Which build is it, and how long does it take to be ready?
            const probe = new Engine({ engineType });
            const t0 = performance.now();
            out.idName = await new Promise(res => {
                let name = null;
                const timer = setTimeout(() => res(name || 'no answer'), 60000);
                probe.worker.addEventListener('message', e => {
                    const m = String(e.data);
                    if (m.startsWith('id name')) name = m.slice(8);
                    if (m === 'readyok') { clearTimeout(timer); res(name); }
                });
                probe.worker.postMessage('isready');
            });
            out.readyMs = Math.round(performance.now() - t0);
            out.wrapperName = probe.engine.name;
            probe.terminate();

            // 2. A full game review, as the app runs it
            const t1 = performance.now();
            const analysis = await MoveEvaluator.analyzeGame(
                { pgn: PGN, white: { name: 'W', elo: 2812 }, black: { name: 'B', elo: 2700 } },
                () => {}, { engineType, engineDepth: DEPTH });
            out.reviewMs = Math.round(performance.now() - t1);
            out.plies = analysis.moves.length;
            out.enginesUsed = [...new Set(analysis.moves.map(m => m.engine))];
            out.emptyPositions = analysis.moves.filter(m => !m.lines || !m.lines.length).length;
            out.minDepth = Math.min(...analysis.moves.filter(m => m.lines && m.lines.length).map(m => m.lines[0].depth));
            await new Promise(r => setTimeout(r, 500));
            out.workers = window.__workers;
            return out;
        }, { engineType, PGN, DEPTH });

        let r;
        try {
            r = await Promise.race([run, new Promise((_, rej) => setTimeout(() => rej(new Error('timed out')), PER_ENGINE_TIMEOUT_MS))]);
        } catch (e) {
            r = { engineType, error: e.message };
        }
        await ctx.close();
        results.push(r);
        console.log(JSON.stringify(r));
    }
    await browser.close();

    // Checks
    const def = results.find(r => r.engineType === 'stockfish-17-lite');
    if (def) {
        if (def.error) failed.push(`default engine: ${def.error}`);
        else {
            if (!/Stockfish 17/.test(def.idName || '')) failed.push(`default engine is "${def.idName}", not Stockfish 17`);
            if (def.reviewMs > BUDGET_MS) failed.push(`default engine review took ${def.reviewMs} ms (budget ${BUDGET_MS})`);
        }
    }
    for (const r of results) {
        if (r.error) { failed.push(`${r.engineType}: ${r.error}`); continue; }
        const label = r.wrapperName;
        if (r.enginesUsed.some(n => n !== label && n !== 'Stockfish Cloud')) failed.push(`${r.engineType}: fell back to ${r.enginesUsed.join(', ')}`);
        if (r.emptyPositions) failed.push(`${r.engineType}: ${r.emptyPositions} positions without evaluation`);
        if (r.workers.started !== r.workers.terminated) failed.push(`${r.engineType}: ${r.workers.started - r.workers.terminated} engine workers left running`);
    }
    const summary = { depth: DEPTH, online: ONLINE, budgetMs: BUDGET_MS, results, failed };
    if (process.env.SPEED_OUT) fs.writeFileSync(process.env.SPEED_OUT, JSON.stringify(summary, null, 2));
    if (failed.length) { failed.forEach(f => console.error('FAIL: ' + f)); process.exit(1); }
    console.log('ok: engines identified, reviews complete within budget, no fallbacks, no leaked workers');
})();
