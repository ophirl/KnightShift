// Coach quality: the owner's standard (2026-12-18) is short, on point, plain chess talk in one even
// manner, not preachy, and in step with the board. These tests check the grader that measures it
// (src/assistant/replyCheck.js), the rules that ask for it (prompt.js), and that the voice stops
// where the bubble stops. The live coach is graded by the same functions in tests/coach/run.py.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gradeReply, styleIssues, boardSyncIssues, mentionedMoves } from '../src/assistant/replyCheck.js';
import { buildSystem, limitReply, splitReply } from '../src/assistant/prompt.js';
import { SpokenTextFilter, speakable } from '../src/assistant/speech.js';

let fails = 0;
const tests = []; const t = (name, fn) => tests.push([name, fn]);
const load = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));

const golden = load('./coach/golden-replies.json').replies;
const saved = load('./coach/saved-replies.json').replies;

t('every golden reply passes the grader', () => {
    for (const g of golden) assert.deepEqual(gradeReply(g.reply, g.board), [], g.id);
});

t('the grader flags at least 9 in 10 of the coach replies saved before the rework', () => {
    const bad = saved.filter(r => gradeReply(r.reply, r.board).length);
    assert.ok(bad.length / saved.length >= 0.9, `${bad.length} of ${saved.length}`);
});

const has = (issues, rule, re) => issues.some(i => i.rule === rule && (!re || re.test(i.detail)));
t('engine talk is caught ("the engine preferred", "cost about 9.8 pawns", "+2.58", "by the numbers")', () => {
    for (const s of ['The engine preferred queen to b6.', 'That cost about 9.8 pawns.', 'The +2.58 is the score.', 'By the numbers, g6 was first.', 'I measured it at depth 14.'])
        assert.ok(has(styleIssues(s), 'engine talk'), s);
    for (const s of ['That cost you about two pawns of advantage.', 'a swing of about four and a half pawns your way.', 'It keeps you far ahead, about twelve pawns.'])
        assert.ok(has(styleIssues(s), 'engine talk'), 'score in words: ' + s);
    assert.ok(!has(styleIssues('You are a piece up and White is two pawns down.'), 'engine talk'));
    assert.ok(!has(styleIssues('White wins a pawn, and you are a pawn up after that.'), 'engine talk'));
});
t('reporting the checking is caught (transcript 2026-12-22)', () => {
    for (const s of ['The other tries I checked all lose the knight.', 'I found that knight to c3 was better.', 'I tried bishop to e3 as well.'])
        assert.ok(has(styleIssues(s), 'hedging or thinking aloud'), s);
    assert.ok(!has(styleIssues('Knight to c3 was better; it keeps the pawn.'), 'hedging or thinking aloud'));
});
t('preaching, hedging and apologies are caught', () => {
    assert.ok(has(styleIssues('Before any capture, ask whether the move uncovers an attack.'), 'preachy'));
    assert.ok(has(styleIssues('I think queen to b6 kept it, but I haven\'t checked that line.'), 'hedging or thinking aloud'));
    assert.ok(has(styleIssues('I took "fortnite" to mean how was the game.'), 'hedging or thinking aloud'));
    assert.ok(has(styleIssues('Sorry, that was confusing.'), 'apology or filler'));
});
t('length: over about 45 words, more than four sentences or two paragraphs fails', () => {
    assert.ok(has(styleIssues('word '.repeat(46) + '.'), 'too long'));
    assert.ok(has(styleIssues('A. B. C. D. E.'), 'too long'));
    assert.ok(has(styleIssues('One.\n\nTwo.'), 'too long'));
    assert.ok(!has(styleIssues('On move 26... Rxd4 the rook left e4. Better was Re6.'), 'too long'), 'a move number is not a sentence end');
});
t('focus: two separate game moves fail, the punishing reply and a closing offer do not', () => {
    assert.ok(has(styleIssues('Your 11... Rc8 lost time, and 3... Bg7 and 8... e5 were loose too.'), 'off point'));
    assert.ok(!has(styleIssues('After 9... Qf6, 10. Qa4+ wins the knight. Want to see move 18, where you could win a rook?'), 'off point'));
    assert.ok(has(styleIssues('Better was knight to e7. Want to see move 18 next?'), 'off point', /bare offer/), 'a bare offer says nothing about the move');
    assert.ok(has(styleIssues('Want to see it? Or move 18?'), 'off point'), 'two questions');
});
t('board sync: a named move must be drawn (transcript 2026-12-18T2332, queen to a4)', () => {
    const r = saved.find(x => /White's queen to a4 comes with check/.test(x.reply));
    assert.ok(r, 'fixture present');
    assert.ok(has(boardSyncIssues(r.reply, r.board), 'board', /a4/));
    assert.ok(!has(boardSyncIssues(r.reply, r.board + '\nvariation 10. Qa4+'), 'board', /a4/));
});
t('board sync: a drawn move must be named, and a named arrow colour must exist', () => {
    assert.ok(has(boardSyncIssues('Queen to f6 was the mistake.', 'show 9... Qf6\narrows d8f6:red,d8b6:blue'), 'board', /b6 it never mentions/));
    assert.ok(has(boardSyncIssues('The blue arrow shows queen to f6.', 'show 9... Qf6\narrows d8f6:red'), 'board', /blue arrow/));
    assert.ok(has(boardSyncIssues('Knight to f3 develops.', ''), 'board', /shows nothing/));
});
t('compare draws the played and better moves from the position before, by name', async () => {
    const { parseCommands } = await import('../src/commands/parser.js');
    const { commands, errors } = parseCommands('show 9... Qf6\ncompare 9... Qf6 9... Ne7\nvariation 10. Qa4+');
    assert.deepEqual(errors, []);
    assert.deepEqual(commands[1], { cmd: 'compare', played: 'Qf6', better: 'Ne7', playedRef: { n: 9, black: true, san: 'Qf6' }, line: 2, text: 'compare 9... Qf6 9... Ne7' });
    assert.deepEqual(boardSyncIssues('Queen to f6 was the decisive mistake. White answers queen to a4, check. Better was knight to e7.', 'show 9... Qf6\ncompare 9... Qf6 9... Ne7\nvariation 10. Qa4+'), []);
    assert.ok(parseCommands('compare').errors.length && parseCommands('compare a b c').errors.length);
});
t('the length cut never breaks a sentence at a move number (live test 2026-12-19: "Better was 3...")', () => {
    const out = limitReply('Bishop to g4 gave White an edge that Black did not need to give at all in this quiet opening position. After 4. dxe5 Bxf3 5. Qxf3 dxe5, White is clearly better with the bishop pair. White then plays 6. Bc4, aiming at f7. Better was 3... Nf6.');
    assert.ok(!/(^|\s)\d+\.{1,3}$/.test(out.trim()), out);
    assert.ok(out.length > 20, 'something is kept');
    assert.ok(out.split(/\s+/).length <= 45);
});
t('moves are read from words and from notation', () => {
    assert.deepEqual(mentionedMoves('Rook takes d4, then queen to c6 and 27. Qxc6 or exf4.').sort(), ['c6', 'd4', 'f4']);
    assert.deepEqual(mentionedMoves('Your knight on b4 was loose. Want to see queen to a4?'), [], 'piece placement and a closing question are not moves');
});

const rules = buildSystem('D')[0].text;
t('rules ask for chess talk, not engine talk', () => {
    assert.match(rules, /Never mention the engine/);
    assert.match(rules, /Better was queen to b6/);
    for (const bad of [/say what the engine preferred/i, /Say "I measured"/, /tie it to the person's three-step thinking routine/i, /there was a second big mistake at move/i])
        assert.doesNotMatch(rules, bad);
});
t('rules set one length, one move per reply, and the board rule both ways', () => {
    assert.match(rules, /At most three sentences and 35 words/);
    assert.match(rules, /Explain one game move per reply/);
    assert.match(rules, /Every move you name in words must be drawn on the board in that same reply, and everything you draw must be named in words/);
    assert.match(rules, /Do not preach/);
    assert.match(rules, /same even manner in every reply/);
});
t("the owner's thinking routine is kept for when he asks how to avoid a mistake", () => {
    for (const q of ['opponent scan', 'strategic scan', 'blunder check']) assert.ok(rules.includes(q), q);
});

t('the voice stops where the bubble stops (2026-12-18T2332: four sentences shown, seven spoken)', () => {
    const reply = 'Sorry, that was confusing. The board shows the position after Black\'s ninth move, queen to f6. The red arrow is that move, from d8 to f6. The blue arrow is the better move, queen to b6.\n\nAfter queen to f6, White plays queen to a4, check. Black\'s king is on e8, so the check comes along the diagonal through d7. The queen on a4 also attacks the knight on b4. I\'ll mark those squares now.';
    const f = new SpokenTextFilter();
    let shown = '', spoken = [], cut = false;
    for (const part of reply.match(/.{1,7}/gs)) {
        shown += part;
        for (const s of f.push(part)) { if (cut || !speakable(spoken.length, splitReply(shown).text)) { cut = true; continue; } spoken.push(s); }
    }
    for (const s of f.flush()) { if (cut || !speakable(spoken.length, splitReply(shown).text)) { cut = true; continue; } spoken.push(s); }
    const bubble = limitReply(reply);
    assert.ok(spoken.length >= 4 && spoken.length < 8, `spoke ${spoken.length}`);
    assert.equal(spoken.length, bubble.split(/(?<=[.!?])\s+/).length, `bubble: ${bubble}`);
});

t('a line of four or more moves may run to 90 words; a normal answer stops at 45 (live run 2026-12-19)', () => {
    const line = 'Here is the sequence after nine b5: knight takes b5, pawn takes b5, bishop takes b5 with check, knight to d7, castles long, rook to d8, rook takes d7, rook takes d7, rook to d1. White gets both pawns back and owns the d-file, with Black still stuck in the centre and the bishop on g5 pinning the knight.';
    assert.equal(limitReply(line), line.trim());
    assert.deepEqual(gradeReply(line, 'show before 10. Nxb5\nplay 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1').filter(i => i.rule === 'too long'), []);
    const plain = 'Bg4 was a small inaccuracy, not a blunder. It pins the knight, but after pawn takes on e5 Black has to give up the bishop for the knight on f3. White recaptures with the queen, develops quickly and keeps a clear lead in development for the rest of the opening phase.';
    assert.ok(limitReply(plain).split(/\s+/).length <= 45);
});
t('"lost a pawn" is material, "lost about four pawns" is a score', () => {
    assert.deepEqual(styleIssues('Nine b5 lost a pawn by force and left the king in the centre.').filter(i => i.rule === 'engine talk'), []);
    assert.ok(styleIssues('That lost about four pawns of your lead.').some(i => i.rule === 'engine talk'));
    assert.ok(styleIssues('You gave back two and a half pawns there.').some(i => i.rule === 'engine talk'));
});
t('the rules ask the coach to say the better move it draws', () => {
    assert.match(rules, /Say the better move in words too/);
});

t('a played line names its first three moves; later ones may be summed up', () => {
    const cmds = 'show before 17... Be6\nplay 17... Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+';
    assert.deepEqual(boardSyncIssues('The queen sacrifice is 17... Be6. After 18. Bxb6 Black plays bishop takes c4 with check, and the knight keeps checking.', cmds), []);
    assert.ok(boardSyncIssues('The queen sacrifice is 17... Be6, and the knight keeps checking.', cmds).some(i => /c4|b6/.test(i.detail)));
});

t('a sentence past the limit is kept when it names the move the board shows (live test 2026-12-19: Rd8#)', () => {
    const raw = 'From move 16, White finishes with a queen sacrifice: queen to b8, check. Black\'s knight on d7 has to take it, because the king has no other way out. Then rook to d8 is checkmate, since the knight is gone from d7 and the rook on d1 now has a clear file.\n```viewer\nshow before 16. Qb8+\nplay 16. Qb8+ Nxb8 17. Rd8#\n```';
    const { text, commands } = splitReply(raw);
    assert.match(text, /rook to d8 is checkmate/);
    assert.deepEqual(gradeReply(text, commands), []);
    const other = raw.replace('Then rook to d8 is checkmate, since', 'That is the end, since');
    assert.doesNotMatch(splitReply(other).text, /That is the end/);
});

t('the bubble is one paragraph; "hasn\'t castled" is not a move', () => {
    assert.ok(!splitReply('White is better.\n\nThe line: knight takes b5, pawn takes b5.').text.includes('\n'));
    assert.deepEqual(mentionedMoves('It pushes a pawn in front of a king that hasn\'t castled.'), []);
    assert.deepEqual(mentionedMoves('Then White castles long.'), ['castle']);
});

t('past the limit, a later sentence naming the board move is kept and a middle one dropped (live test: qf6-summary)', () => {
    const raw = "The game turned on Black's queen to f6 on move nine, which let you play queen to a4, check. That move hit the king and the loose knight on b4 at once, and after Black blocked with knight to c6, knight takes c6 kept you winning a piece. Better for Black was knight to e7.\n```\nshow 9... Qf6\ncompare 9... Qf6 9... Ne7\nvariation 10. Qa4+\n```";
    const { text, commands } = splitReply(raw);
    assert.equal(text, "The game turned on Black's queen to f6 on move nine, which let you play queen to a4, check. Better for Black was knight to e7.");
    assert.deepEqual(gradeReply(text, commands), []);
});

t('a numbered list becomes one sentence (live test 2026-12-19: "The line goes: 1. Bishop to e6. 2. ...")', () => {
    const raw = "The queen sacrifice is bishop to e6. The line goes:\n1. Bishop to e6.\n2. Bishop takes b6.\n3. Bishop takes c4, check.\n4. King to g1.\n```\nshow before 17... Be6\nplay 17... Be6 18. Bxb6 Bxc4+ 19. Kg1\n```";
    const { text, commands } = splitReply(raw);
    assert.equal(text, 'The queen sacrifice is bishop to e6. The line goes: bishop to e6, bishop takes b6, bishop takes c4, check, king to g1.');
    assert.deepEqual(gradeReply(text, commands), []);
    assert.equal(splitReply('Play 12. Nxb5 now.\n13. Bxb5 follows.').text, 'Play 12. Nxb5 now. 13. Bxb5 follows.');
});

for (const [name, fn] of tests) { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message); } }
if (fails) { console.log(`${fails} failed`); process.exit(1); }
