import assert from 'node:assert/strict';
import { buildSystem, boardContext, userMessage, trimHistory, buildRequestBody, splitReply, MODEL } from '../src/assistant/prompt.js';
import { SseParser, streamMessage, friendlyError } from '../src/assistant/geminiClient.js';
import { splitSentences, pageSentences } from '../src/assistant/pages.js';

let n = 0; const t = (name, fn) => { fn(); n++; };
const ta = async (name, fn) => { await fn(); n++; };

t('prompt', () => {
  const sys = buildSystem('DOSSIER');
  assert.ok(sys[1].text.includes('DOSSIER'));
  assert.equal(MODEL, 'gemini-3.5-flash-lite');
  assert.match(boardContext({ ply: 6, san: 'Nf3', fen: 'x' }), /ply 6 \(Nf3\); FEN x/);
  assert.match(boardContext({ ply: 66, san: 'Ra5', fen: 'x', label: 'excellent' }), /ply 66 \(Ra5\), labelled "excellent" on the board; FEN x/);
  assert.doesNotMatch(boardContext({ ply: 0, fen: 'x', label: 'best' }), /labelled/);
  assert.match(boardContext({ ply: -1, fen: 'x' }), /outside the main game/);
  const msgs = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: String(i) }));
  const tr = trimHistory(msgs);
  assert.ok(tr.length <= 12 && tr[0].role === 'user');
  const body = buildRequestBody({ dossierMarkdown: 'D', messages: [userMessage('hi', { ply: 0 })] });
  assert.ok(Array.isArray(body.systemInstruction.parts));
  assert.equal(body.contents[0].role, 'user');
  assert.equal(body.generationConfig.maxOutputTokens, 1500);
});

t('splitReply only reads fenced blocks', () => {
  const r = splitReply('Clear advantage for White.\n```viewer\nshow 6\narrows e2e4\n```');
  assert.equal(r.text, 'Clear advantage for White.');
  assert.equal(r.commands, 'show 6\narrows e2e4');
  assert.equal(splitReply('clear\nshow 3').commands, '');
  assert.equal(splitReply('Hi ```viewer\nshow 1').commands, 'show 1'); // unterminated
});

t('sse parser across chunks', () => {
  const p = new SseParser();
  const a = p.feed('data: {"type":"a"}\n\nda');
  const b = p.feed('ta: {"type":"b"}\n\n');
  assert.deepEqual(a.map(e => e.type), ['a']); assert.deepEqual(b.map(e => e.type), ['b']);
});

const sse = evs => evs.map(e => `data: ${JSON.stringify(e)}\n\n`).join('');
const fakeFetch = (status, bodyText, capture) => async (url, init) => {
  if (capture) capture.url = url, capture.init = init;
  const enc = new TextEncoder().encode(bodyText);
  // split into awkward chunks
  const chunks = [enc.slice(0, 17), enc.slice(17, 60), enc.slice(60)];
  let i = 0;
  return { ok: status < 400, status, json: async () => JSON.parse(bodyText),
    body: { getReader: () => ({ read: async () => i < chunks.length ? { done: false, value: chunks[i++] } : { done: true } }) } };
};

await ta('stream ok', async () => {
  const cap = {};
  const body = sse([
    { candidates: [{ content: { parts: [{ text: 'Hello ' }] } }] },
    { candidates: [{ content: { parts: [{ text: 'secret', thought: true }] } }] },
    { candidates: [{ content: { parts: [{ text: 'there.' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, cachedContentTokenCount: 5, candidatesTokenCount: 7 } },
  ]);
  const got = [];
  const r = await streamMessage({ apiKey: 'AIzaTestKey12345678901234567890123456789', body: { contents: [] }, onText: d => got.push(d), fetchImpl: fakeFetch(200, body, cap) });
  assert.equal(r.text, 'Hello there.'); assert.deepEqual(got, ['Hello ', 'there.']);
  assert.equal(r.stopReason, 'end_turn'); assert.deepEqual(r.usage, { input: 10, cacheRead: 5, cacheWrite: 0, output: 7 });
  assert.ok(cap.url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent'));
  assert.equal(cap.init.headers['x-goog-api-key'], 'AIzaTestKey12345678901234567890123456789');
  assert.ok(!cap.url.includes('AIza'));
  assert.ok(!cap.init.body.includes('AIza'));
});

await ta('errors never contain key', async () => {
  for (const [st, kind] of [[401, 'auth'], [429, 'rate'], [503, 'server'], [400, 'bad']]) {
    try { await streamMessage({ apiKey: 'AIzaSECRET123456789012345678901234567', body: {}, fetchImpl: fakeFetch(st, JSON.stringify({ error: { message: 'x' } })) }); assert.fail(); }
    catch (e) { assert.equal(e.kind, kind); assert.ok(!e.message.includes('SECRET')); }
  }
  assert.equal(friendlyError(400, 'API key not valid')[1], 'auth');
  try { await streamMessage({ apiKey: 'k', body: {}, fetchImpl: async () => { throw new TypeError('x'); } }); assert.fail(); }
  catch (e) { assert.equal(e.kind, 'network'); }
});

t('numbers are rare and measured from the right position', () => {
  const rules = buildSystem('D')[0].text;
  assert.match(rules, /Never quote a score/);
  assert.match(rules, /The better move for a game move is measured from the position before that move/);
});

t('limitReply caps paragraphs and words', async () => {
  const { limitReply } = await import('../src/assistant/prompt.js');
  assert.equal(limitReply('A one. A two.\n\nB one.\n\nC one.'), 'A one. A two. B one.');   // two paragraphs kept, shown as one
  const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} has six words.`).join(' ');
  const out = limitReply(long);
  assert.ok(out.split(/\s+/).length <= 55 && out.endsWith('.'));
  assert.equal(limitReply('Short.'), 'Short.');
});

t('follow-ups stay on the move being discussed', () => {
  assert.match(buildSystem('D')[0].text, /never jump to a different move of the game/);
});

t('the three-step routine is used only when asked how to avoid a mistake', () => {
  const rules = buildSystem('D')[0].text;
  for (const q of ['opponent scan', 'strategic scan', 'blunder check']) assert.ok(rules.includes(q), q);
  assert.ok(!/Tactical scan|checks, captures/i.test(rules), 'checks/captures/threats routine step is gone');
  assert.match(rules, /unless the person asks how to avoid the mistake/);
});

t('answers are kept short', () => {
  const rules = buildSystem('D')[0].text;
  assert.match(rules, /At most three sentences and 35 words, in one paragraph/);
  assert.match(rules, /First sentence answers the question/);
  assert.ok(buildRequestBody({ dossierMarkdown: 'D', messages: [] }).generationConfig.maxOutputTokens <= 2000);
});

t('bubble pages are short and keep every word', () => {
  assert.deepEqual(splitSentences('One. Two! Three? And a tail'), ['One.', 'Two!', 'Three?', 'And a tail']);
  // move numbers are not sentence ends (transcripts 2026-12-17T2147, 2026-12-18T1107)
  assert.deepEqual(splitSentences('After 13. f4, you took the pawn. Then 13... e takes f4. Fine.'), ['After 13. f4, you took the pawn.', 'Then 13... e takes f4.', 'Fine.']);
  assert.deepEqual(splitSentences('Should I move on to 13... e takes f4 instead?'), ['Should I move on to 13... e takes f4 instead?']);
  assert.deepEqual(splitSentences('You were winning at move 34.'), ['You were winning at move 34.']);
  // a list of moves: each move number starts its own piece, and no piece ends on a bare number
  assert.deepEqual(splitSentences('The moves are: 15. Bxg6 Qb6, 16. Bd3 Nd7, 17. Ng3 Nxe5. You end up worse.'),
    ['The moves are:', '15. Bxg6 Qb6,', '16. Bd3 Nd7,', '17. Ng3 Nxe5.', 'You end up worse.']);
  const long = 'This is a long first sentence about the pin on the e file, and it keeps going on and on with more detail than fits in a small bubble at all, honestly.';
  const pages = pageSentences(['Short one.', long, 'Last.'], 130);
  assert.ok(pages.length >= 3 && pages.every(p => p.text.length <= 130), JSON.stringify(pages));
  assert.equal(pages.map(p => p.text).join(' '), `Short one. ${long} Last.`);
  assert.deepEqual(pageSentences(['A.', 'B.'], 130), [{ text: 'A. B.' }]);
  assert.deepEqual(pageSentences([]), []);
});

t('coach memory block reaches system prompt when present', () => {
  const on = buildSystem('D', '- note 1').map(b => b.text).join('\n');
  const off = buildSystem('D', '').map(b => b.text).join('\n');
  assert.ok(on.includes('<coach_memory>'));
  assert.ok(!off.includes('<coach_memory>'));
});

console.log(`assistant tests passed: ${n}`);
{
  const { engineLinesText, pvToText } = await import('../src/assistant/engineLines.js');
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  assert.equal(pvToText(fen, ['d1h5', 'b8c6', 'f1c4']), '2. Qh5 Nc6 3. Bc4');
  const bf = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
  assert.equal(pvToText(bf, ['g8f6', 'b1c3']), '2... Nf6 3. Nc3');
  const txt = engineLinesText(fen, [{ id: 2, score: -20, type: 'cp', pv: ['g1f3'] }, { id: 1, score: 85, type: 'cp', pv: ['d1h5', 'b8c6'] }]);
  assert.match(txt, /1\) \+0\.85 \(White's view\): 2\. Qh5 Nc6/); assert.match(txt, /2\) -0\.20/);
  assert.equal(engineLinesText(fen, undefined), '');
  console.log('engine line tests passed');
}
{
  const { resolveToolInput, formatToolResult, gameOverText, TOOLS } = await import('../src/assistant/tools.js');
  const start = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const r = resolveToolInput({ moves: '2. Qh5 Nc6 3. Bc4', depth: 99 }, start);
  assert.deepEqual(r.played, ['Qh5', 'Nc6', 'Bc4']); assert.equal(r.depth, 16);
  assert.match(resolveToolInput({ moves: 'Qh7' }, start).error, /Illegal/);
  assert.match(resolveToolInput({ fen: 'garbage' }, start).error, /FEN/);
  assert.equal(resolveToolInput({}, start).fen, start);
  assert.equal(resolveToolInput({ fen: 'rnbqkbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' }, start).depth, 12);
  assert.match(gameOverText('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'), /Checkmate: Black/);
  const txt = formatToolResult({ fen: start, played: [], depth: 12, lines: [{ id: 1, score: 30, type: 'cp', pv: ['g1f3', 'b8c6'] }] });
  assert.match(txt, /White to move\. Depth 12/); assert.match(txt, /1\) \+0\.30 .*2\. Nf3 Nc6/);
  assert.equal(TOOLS[0].name, 'evaluate_position');
  assert.equal(trimHistory([{ role: 'user', content: [{ type: 'tool_result' }] }, { role: 'user', content: 'q' }]).length, 1);

  // functionCall + thought parts survive streaming intact
  const ev = o => `data: ${JSON.stringify(o)}\n\n`;
  const body = [
    { candidates: [{ content: { parts: [{ text: 'Checking.', thought: true }] } }] },
    { candidates: [{ content: { parts: [{ text: 'Checking.' }, { functionCall: { name: 'evaluate_position', args: { moves: 'Qh5' } } }] }, finishReason: 'STOP' }], usageMetadata: { candidatesTokenCount: 5 } },
  ].map(ev).join('');
  const fetchImpl = async () => { const enc = new TextEncoder().encode(body); let d = false; return { ok: true, status: 200, body: { getReader: () => ({ read: async () => d ? { done: true } : (d = true, { done: false, value: enc }) }) } }; };
  const res = await streamMessage({ apiKey: 'k', body: {}, fetchImpl });
  assert.equal(res.stopReason, 'tool_use');
  assert.equal(res.content[0].thought, true);
  assert.deepEqual(res.content[2], { functionCall: { name: 'evaluate_position', args: { moves: 'Qh5' } } });
  console.log('tool tests passed');
}
{
  const { Memory, validateNote, appendToText, repoFromLocation } = await import('../src/assistant/memory.js');
  assert.deepEqual(repoFromLocation({ hostname: 'ophirl.github.io', pathname: '/centichess/index.html' }), { owner: 'ophirl', repo: 'centichess' });
  assert.deepEqual(repoFromLocation({ hostname: 'localhost', pathname: '/x/' }), { owner: 'ophirl', repo: 'KnightShift' });
  assert.ok(validateNote('x'.repeat(301)).error); assert.ok(validateNote('  ').error); assert.ok(validateNote('my key sk-ant-abc').error);
  assert.equal(validateNote(' prefers  short answers ').note, 'prefers short answers');
  assert.match(appendToText('', 'hello', '2026-01-02').text, /# Coach notes[\s\S]*- 2026-01-02: hello\n$/);
  assert.ok(appendToText('x'.repeat(20000), 'y').error);

  // fake GitHub
  let file = null, sha = 0, calls = [], conflictOnce = false;
  const gh = async (url, init = {}) => {
    calls.push({ url, init });
    const j = o => ({ ok: true, status: 200, json: async () => o, text: async () => '' });
    if (!String(url).startsWith('https://api.github.com')) return file ? { ok: true, status: 200, text: async () => file } : { ok: false, status: 404, text: async () => '' };
    if ((init.method || 'GET') === 'GET' && !String(url).includes('/contents/')) return j({ permissions: { push: false } });
    if ((init.method || 'GET') === 'GET') return file === null ? { ok: false, status: 404 } : j({ content: Buffer.from(file).toString('base64'), sha: 's' + sha });
    if (conflictOnce) { conflictOnce = false; return { ok: false, status: 409 }; }
    const body = JSON.parse(init.body); file = Buffer.from(body.content, 'base64').toString('utf8'); sha++;
    return j({ content: { sha: 's' + sha } });
  };
  const m = new Memory({ fetchImpl: gh, repo: { owner: 'o', repo: 'r' } });
  assert.match((await m.save('x')).error, /not connected/);
  assert.equal((await m.load()).ok, true); assert.equal(m.text, '');
  m.setToken('ghp_TESTTOKEN');
  assert.equal((await m.save('Likes concise answers — ünïcode ✓')).ok, true);
  assert.match(file, /Likes concise answers — ünïcode ✓/);
  conflictOnce = true;
  assert.equal((await m.save('second')).ok, true);
  assert.equal((file.match(/^- /gm) || []).length, 2);
  const put = calls.filter(c => c.init.method === 'PUT').pop();
  assert.ok(put.url.startsWith('https://api.github.com/repos/o/centichess-notes/contents/notes.md'));
  assert.ok(put.init.headers.Authorization.includes('ghp_TESTTOKEN') && !put.url.includes('ghp_') && !put.init.body.includes('ghp_'));
  m.forgetToken();
  assert.equal(m.connected, false);
  const ro = new Memory({ fetchImpl: gh, repo: { owner: 'o', repo: 'r' } }); await ro.load();
  assert.match(ro.text, /second/); // read without token via the served file
  assert.ok(buildSystem('D', 'NOTES')[2].text.includes('NOTES') && !buildSystem('D', 'NOTES')[2].cache_control && buildSystem('D', '').length === 2);
  // the remembered token must not be able to change the app repo
  const mk = perm => new Memory({ repo: { owner: 'o', repo: 'r' }, fetchImpl: async url => ({ ok: true, status: 200, json: async () => ({ permissions: perm }) }) });
  const strong = mk({ push: true }); strong.setToken('t'); assert.equal(await strong.tokenCanWriteApp(), true);
  const weak = mk({ push: false, pull: true }); weak.setToken('t'); assert.equal(await weak.tokenCanWriteApp(), false);
  // missing notes repo gives a clear error
  const missing = new Memory({ repo: { owner: 'o', repo: 'r' }, fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) });
  missing.setToken('t'); assert.match((await missing.load()).error, /centichess-notes.*not found/);
  console.log('memory tests passed');
}

// position_facts tool
{
    const { resolveToolInput, formatFactsResult, TOOLS } = await import('../src/assistant/tools.js');
    if (!TOOLS.some(t => t.name === 'position_facts')) throw new Error('facts tool missing');
    const r = resolveToolInput({ moves: 'e4 e5 Qh5' }, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    const out = formatFactsResult(r);
    if (!/After e4 e5 Qh5: Black to move/.test(out) || !/"hanging"/.test(out) || !/"king_safety"/.test(out)) throw new Error('facts result wrong: ' + out.slice(0, 200));
    console.log('facts tool ok');
}

// thinking blocks from earlier turns are dropped (their signature binds to the old prefix)
{
    const { stripThinking } = await import('../src/assistant/prompt.js');
    const out = stripThinking([
        { role: 'user', content: 'q' },
        { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: 'a' }] },
        { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'y' }] },
        { role: 'assistant', content: 'plain' },
    ]);
    if (out[1].content.length !== 1 || out[1].content[0].type !== 'text') throw new Error('thinking not stripped');
    if (out[2].content[0].text !== '(no reply)') throw new Error('empty assistant message not repaired');
    if (out[3].content !== 'plain' || out[0].content !== 'q') throw new Error('other messages changed');
    console.log('stripThinking ok');
}

// side-line context
{
    const { boardContext, buildSystem } = await import('../src/assistant/prompt.js');
    const c = boardContext({ ply: -1, san: 'Ng6', fen: 'x', variation: { from: 37, sans: ['Bxb5', 'Ng6'] } });
    if (!/side line that branches from game ply 37 and shows these moves: Bxb5 Ng6/.test(c)) throw new Error('variation context missing: ' + c);
    if (!/same depth/.test(buildSystem('D')[0].text) || !/ask ONE short question/.test(buildSystem('D')[0].text)) throw new Error('prompt rules missing');
    console.log('clarity prompt ok');
}

// conversation transcript
{
    const { transcriptMarkdown, reportFileName, scrub } = await import('../src/assistant/report.js');
    const { Memory } = await import('../src/assistant/memory.js');
    const entries = [
        { role: 'person', text: 'why pond b5 key sk-ant-SECRET123456' },
        { role: 'coach', text: 'Black had b5.', board: 'show before 7. b5\nvariation red b5' },
        { role: 'person', text: 'and then?' },
        { role: 'coach', text: 'Then Qd4.' },
    ];
    const md = transcriptMarkdown(entries, { game: 'A vs B, 1-0', date: new Date('2026-12-13T17:45:10Z') });
    if (/SECRET|sk-ant/.test(md)) throw new Error('transcript leaked: ' + md);
    if (!/^# Coach transcript 2026-12-13T17:45:10/.test(md) || !/Game: A vs B, 1-0/.test(md)) throw new Error('header: ' + md);
    if (!/\*\*PERSON:\*\* why pond b5/.test(md) || !/\*\*COACH:\*\* Black had b5\.\n\(board: show before 7\. b5 variation red b5\)/.test(md) || !/\*\*COACH:\*\* Then Qd4\./.test(md)) throw new Error('transcript wrong: ' + md);
    if (md.indexOf('why pond') > md.indexOf('and then?') || md.indexOf('and then?') > md.indexOf('Then Qd4')) throw new Error('order');
    const long = Array.from({ length: 400 }, (_, i) => ({ role: i % 2 ? 'coach' : 'person', text: 'line ' + i + ' ' + 'x'.repeat(200) }));
    const withPgn = transcriptMarkdown(entries, { game: 'A vs B, 1-0', pgn: '1. e4 e5 1-0', version: 'page last updated X github_pat_SECRET123' });
    if (!/## Game PGN\n\n```\n1\. e4 e5 1-0\n```/.test(withPgn)) throw new Error('PGN missing');
    if (!/App version: page last updated X \[removed\]/.test(withPgn)) throw new Error('version missing or not scrubbed');
    if (/github_pat_SECRET/.test(withPgn)) throw new Error('secret leaked');
    if (!/line 0 /.test(transcriptMarkdown(long)) || !/line 399 /.test(transcriptMarkdown(long))) throw new Error('long transcript was cut');
    if (!/^reports\/2026-12-13T1745\.md$/.test(reportFileName(new Date('2026-12-13T17:45:10Z')))) throw new Error('file name');
    if (scrub('x github_pat_AAA111 y') !== 'x [removed] y') throw new Error('scrub');
    const calls = [];
    const gh = async (url, init = {}) => { calls.push({ url, init }); return { ok: true, status: 201, json: async () => ({}) }; };
    const m = new Memory({ fetchImpl: gh, repo: { owner: 'o', repo: 'r' } });
    if ((await m.saveReport('reports/2026-12-13T1745.md', 'x')).ok) throw new Error('should need token');
    m.setToken('github_pat_T');
    if (!(await m.saveReport('reports/2026-12-13T1745.md', 'x')).ok) throw new Error('save failed');
    if (!calls[0].url.endsWith('/repos/o/centichess-notes/contents/reports/2026-12-13T1745.md') || calls[0].init.method !== 'PUT') throw new Error('url ' + calls[0].url);
    if ((await m.saveReport('../evil.md', 'x')).ok) throw new Error('path not validated');
    console.log('report tests ok');
}

// board hygiene rules in the prompt
{
    const { buildSystem } = await import('../src/assistant/prompt.js');
    const t = buildSystem('D')[0].text;
    for (const needle of [/Keep the board clean/, /single command "clear"/, /Never claim you drew, cleared/, /Never mention the dossier/]) {
        if (!needle.test(t)) throw new Error('prompt rule missing: ' + needle);
    }
    console.log('board hygiene prompt ok');
}

// engine label (page badge + transcript header)
{
    const { engineLabel } = await import('../src/evaluation/Engine.js');
    assert.equal(engineLabel({ engineType: 'stockfish-17-lite', online: true, isolated: true }), 'Stockfish 17 Lite · online lookup (Lichess cloud) on');
    assert.equal(engineLabel({ engineType: 'stockfish-17-lite', online: false, isolated: false }), 'Stockfish 17 Lite (single-thread) · online lookup off');
    assert.equal(engineLabel({ engineType: 'stockfish-11-classic', online: true }), 'Stockfish 11 classic (local, with breakdown) · online lookup off (classic mode)');
    const { transcriptMarkdown } = await import('../src/assistant/report.js');
    const md = transcriptMarkdown([], { game: 'A vs B', engine: 'Stockfish 17 Lite · online lookup on' });
    assert.match(md, /Engine: Stockfish 17 Lite/);
    console.log('engine label ok');
}
