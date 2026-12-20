// Browser test of the coach's "compare" command: named moves become red and blue arrows from the
// position the move was played from, and a numbered game move is shown first if another position is
// on the board (live coach test 2026-12-19: compare of a move two plies back was rejected).
const { chromium } = require('playwright');

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PGN = '[White "Morphy"]\n[Black "Allies"]\n[Result "1-0"]\n\n1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+ Nxb8 17.Rd8# 1-0';
let failed = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(got)}${ok ? '' : ` (wanted ${JSON.stringify(want)})`}`); };

(async () => {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
    await p.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
    await p.route('https://lichess.org/api/cloud-eval**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    await p.goto(`${BASE}?debug=1&pgn=${encodeURIComponent(PGN)}`);
    await p.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
    await p.waitForFunction(() => !document.querySelector('.analysis-overlay.active'), null, { timeout: 240000 });
    const run = (text, spoken = null) => p.evaluate(async ([t, sp]) => {
        const cr = window.centichessApp.commandRunner || window.centichessApp.commands;
        let error = null;
        try { await cr.run(t, sp); } catch (e) { error = e.message; }
        await new Promise(r => setTimeout(r, 400));
        const tree = cr.ui.moveTree;
        return { ply: tree.getNodeIndex(tree.currentNode), arrows: cr.describeArrows().sort(), error, ran: cr.lastCommands, lines: cr.lastLines };
    }, [text, spoken]);

    let r = await run('show 9... b5\ncompare 9... b5 9... Qc7\nvariation 10. Nxb5');
    check('compare on the shown move', [r.ply, r.arrows], [18, ['b7-b5 red', 'c3-b5 gold', 'e7-c7 blue']]);
    r = await run('show 15... Nxd7\ncompare 9... b5 9... Qc7\nvariation 10. Nxb5');
    check('compare of another game move shows that move first', [r.ply, r.arrows], [18, ['b7-b5 red', 'c3-b5 gold', 'e7-c7 blue']]);
    r = await run('show 3. d4\ncompare 3... Bg4 3... exd4\nplay 4. dxe5');
    check('compare of the next move goes to it, so a line can follow', [r.ply, r.arrows.filter(a => !a.endsWith('gold'))], [6, ['c8-g4 red', 'e5-d4 blue']]);
    r = await run('show 9... b5\ncompare 9... b5 9... Qc7\nvariation 11. Bxb5+ Nbd7');
    // three arrows end on b5, so the board keeps one of them; Nbd7 and Bxb5+ show the line was drawn
    check('a line that starts later in the game draws the game moves leading to it', [r.ply, r.error, ['b8-d7 gold', 'c4-b5 gold'].every(x => r.arrows.includes(x))], [18, null, true]);
    // the board keeps to what the coach says
    r = await run('show 9... b5\ncompare 9... b5 9... Qc7\nvariation 10. Bxf6 gxf6', 'Pawn to b5 on move nine was the mistake; better was queen to c7.');
    check('a reply the coach does not say is not drawn', r.arrows, ['b7-b5 red', 'e7-c7 blue']);
    r = await run('show 15... Nxd7\ncompare 15... Nxd7 15... Qxd7', 'Knight takes d7 was the mistake; better was queen takes d7. Queen to b8, check, and after knight takes b8, rook to d8 is mate.');
    check('game moves the coach names are added from the shown position', [r.ply, r.ran.split('\n').pop()], [30, 'variation Qb8+ Nxb8 Rd8#']);
    r = await run('show 15... Nxd7\nvariation 16. Qb8+ Nxb8', 'From here, queen to b8 forces knight takes b8, and rook to d8 is mate.');
    check('a game line the coach names further is drawn to its end', [r.ply, r.ran.split('\n').pop()], [30, 'variation Qb8+ Nxb8 Rd8#']);
    r = await run('show 8... c6', 'White has a clear lead; the bishop on g5 will pin the knight on f6.');
    check('a square only mentioned does not pull in game moves', [r.ply, r.ran, r.arrows], [16, 'show 8... c6', []]);
    r = await run('show 9... b5\ncompare 9... b5 9... Qc7\nvariation 10. Bxf6 Qb6', 'Pawn to b5 was the mistake; better was queen to c7, and after bishop takes f6, queen to b6 Black holds.');
    check('a line after the better move is drawn from it', [r.error, r.arrows.includes('c7-b6 gold')], [null, true]);
    // a side line said only in words is drawn from the position it starts in (here: after the better move)
    r = await run('show 9... b5\ncompare 9... b5 9... Na6', 'Pawn to b5 on move nine was the mistake; better was knight to a6. After knight to a6, bishop takes on f6, pawn takes on f6, bishop takes on a6, pawn takes on a6.');
    check('a line said in words is drawn', [r.ply, r.lines.map(l => l.moves.join(' ')), r.ran.split('\n').pop()], [18, ['g5-f6 g7-f6 c4-a6 b7-a6'], 'variation Bxf6 gxf6 Bxa6 bxa6']);
    r = await run('show 9... b5\ncompare 9... b5 9... Na6', 'Pawn to b5 on move nine was the mistake; better was knight to a6. The knight on c3 and the bishop on g5 are both strong.');
    check('pieces named by square draw nothing more', [r.lines, r.arrows], [[], ['b7-b5 red', 'b8-a6 blue']]);
    r = await run('show 15. Bxd7+\ncompare 15... Nxd7\nplay 15... Nxd7 16. Qb8+');
    check('a line that starts with the move just compared plays from before it', [r.error, r.ran.split('\n').pop()], [null, 'play 15... Nxd7 16. Qb8+']);
    r = await run('show before 10. Bxb5\nplay 10. Bxb5 cxb5');
    check('"show before" a move the game did not play shows the position before that move number', [r.ply, r.error], [18, null]);
    r = await run('show 15... Nxd7\ncompare 9... b5 9... Qc7', 'Knight takes d7 opens the d-file for White.');
    check('a compare the text never names is left off the board', [r.ply, r.arrows], [30, []]);
    await b.close();
    process.exit(failed ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
