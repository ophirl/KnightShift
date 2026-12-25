import assert from 'node:assert/strict';
import { buildSystem, boardContext, userMessage, trimHistory, buildRequestBody, splitReply, MODEL } from '../src/assistant/prompt.js';
import { SseParser, streamMessage, friendlyError } from '../src/assistant/anthropicClient.js';
import { sanToSpeech, speakMoves, splitSentences, pageSentences, SpokenTextFilter, isEcho, isEchoFragment, userTail, restartDelay } from '../src/assistant/speech.js';

let n = 0; const t = (name, fn) => { fn(); n++; };
const ta = async (name, fn) => { await fn(); n++; };

t('prompt', () => {
  const sys = buildSystem('DOSSIER');
  assert.equal(sys[1].cache_control.type, 'ephemeral');
  assert.ok(sys[1].text.includes('DOSSIER'));
  assert.equal(MODEL, 'claude-sonnet-5-5');
  assert.match(boardContext({ ply: 6, san: 'Nf3', fen: 'x' }), /ply 6 \(Nf3\); FEN x/);
  assert.match(boardContext({ ply: 66, san: 'Ra5', fen: 'x', label: 'excellent' }), /ply 66 \(Ra5\), labelled "excellent" on the board; FEN x/);
  assert.doesNotMatch(boardContext({ ply: 0, fen: 'x', label: 'best' }), /labelled/);
  assert.match(boardContext({ ply: -1, fen: 'x' }), /outside the main game/);
  const msgs = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: String(i) }));
  const tr = trimHistory(msgs);
  assert.ok(tr.length <= 12 && tr[0].role === 'user');
  const body = buildRequestBody({ dossierMarkdown: 'D', messages: [userMessage('hi', { ply: 0 })] });
  assert.equal(body.stream, true);
  assert.equal(body.thinking, undefined); assert.equal(body.temperature, undefined);
  assert.equal(body.output_config.effort, 'medium');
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
  const a = p.feed('event: x\ndata: {"type":"a"}\n\nevent: y\nda');
  const b = p.feed('ta: {"type":"b"}\n\n');
  assert.deepEqual(a.map(e => e.type), ['a']); assert.deepEqual(b.map(e => e.type), ['b']);
});

const sse = evs => evs.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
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
    { type: 'message_start', message: { usage: { input_tokens: 10, cache_read_input_tokens: 5, cache_creation_input_tokens: 2 } } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello ' } },
    { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'secret' } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'there.' } },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } },
  ]);
  const got = [];
  const r = await streamMessage({ apiKey: 'sk-test', body: { a: 1 }, onText: d => got.push(d), fetchImpl: fakeFetch(200, body, cap) });
  assert.equal(r.text, 'Hello there.'); assert.deepEqual(got, ['Hello ', 'there.']);
  assert.equal(r.stopReason, 'end_turn'); assert.deepEqual(r.usage, { input: 10, cacheRead: 5, cacheWrite: 2, output: 7 });
  assert.equal(cap.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(cap.init.headers['x-api-key'], 'sk-test');
  assert.equal(cap.init.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.ok(!cap.init.body.includes('sk-test'));
});

await ta('errors never contain key', async () => {
  for (const [st, kind] of [[401, 'auth'], [429, 'rate'], [529, 'server'], [400, 'bad']]) {
    try { await streamMessage({ apiKey: 'sk-SECRET', body: {}, fetchImpl: fakeFetch(st, JSON.stringify({ error: { message: 'x' } })) }); assert.fail(); }
    catch (e) { assert.equal(e.kind, kind); assert.ok(!e.message.includes('SECRET')); }
  }
  assert.equal(friendlyError(400, 'Your credit balance is too low')[1], 'credit');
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
  assert.ok(buildRequestBody({ dossierMarkdown: 'D', messages: [] }).max_tokens <= 2000);
});

t('speakMoves reads written moves aloud', () => {
  assert.equal(speakMoves('Black took with Nxd4 and then Qd6+.'), 'Black took with knight takes d4 and then queen to d6, check.');
  assert.equal(speakMoves('13...Ne6 or O-O, then exd5'), '13...knight to e6 or castles kingside, then e takes d5');
  assert.equal(speakMoves('Rae1 is checkmate: Qh7#'), 'rook a to e1 is checkmate: queen to h7, checkmate');
  assert.equal(speakMoves('The Bad idea and a pawn on e6'), 'The Bad idea and a pawn on e6');
  const f = new SpokenTextFilter();
  assert.deepEqual(f.push('You played Nxf3. '), ['You played knight takes f3.']);
});

t('bubble pages are short and follow sentence indexes', () => {
  assert.deepEqual(splitSentences('One. Two! Three? And a tail'), ['One.', 'Two!', 'Three?', 'And a tail']);
  // move numbers are not sentence ends (transcripts 2026-12-17T2147, 2026-12-18T1107)
  assert.deepEqual(splitSentences('After 13. f4, you took the pawn. Then 13... e takes f4. Fine.'), ['After 13. f4, you took the pawn.', 'Then 13... e takes f4.', 'Fine.']);
  assert.deepEqual(splitSentences('Should I move on to 13... e takes f4 instead?'), ['Should I move on to 13... e takes f4 instead?']);
  assert.deepEqual(splitSentences('You were winning at move 34.'), ['You were winning at move 34.']);
  // the streamed voice keeps a move number with its move too (screen recording 2026-12-18: "On screen is 26." alone)
  { const f = new SpokenTextFilter(); const got = [];
    for (const part of ['On screen is 26.', '.. ', 'Rxd4, the red arrow. Your rook', ' left.']) got.push(...f.push(part));
    got.push(...f.flush());
    assert.equal(got.length, 2); assert.match(got[0], /^On screen is 26\.\.\. .*red arrow\.$/); assert.match(got[1], /^Your rook left\.$/); }
  // a list of moves: each move number starts its own piece (in the voice and the bubble alike), so a played line
  // can step the board as each number is said, and no piece ends on a bare number
  { const text = 'The moves are: 15. Bxg6 Qb6, 16. Bd3 Nd7, 17. Ng3 Nxe5. You end up worse.';
    const f = new SpokenTextFilter(), got = [];
    for (const part of text.match(/.{1,6}/gs)) got.push(...f.push(part)); got.push(...f.flush());
    assert.deepEqual(got, ['The moves are:', '15. bishop takes g6 queen to b6,', '16. bishop to d3 knight to d7,', '17. knight to g3 knight takes e5.', 'You end up worse.']);
    assert.equal(splitSentences(text).length, got.length); }
  const long = 'This is a long first sentence about the pin on the e file, and it keeps going on and on with more detail than fits in a small bubble at all, honestly.';
  const pages = pageSentences(['Short one.', long, 'Last.'], 130);
  assert.ok(pages.length >= 3 && pages.every(p => p.text.length <= 130), JSON.stringify(pages));
  assert.equal(pages[0].first, 0);
  assert.equal(pages[pages.length - 1].last, 2);
  assert.deepEqual(pageSentences(['A.', 'B.'], 130).map(p => [p.text, p.first, p.last]), [['A. B.', 0, 1]]);
  assert.deepEqual(pageSentences([]), []);
});

t('notebook status reaches the coach only when it is not connected', () => {
  const on = buildSystem('D', '', true).map(b => b.text).join('\n');
  const off = buildSystem('D', '', false).map(b => b.text).join('\n');
  assert.ok(!on.includes('notebook_status'));
  assert.match(off, /NOT connected[\s\S]*do not call save_note/);
  assert.ok(JSON.stringify(buildRequestBody({ dossierMarkdown: 'D', messages: [], memoryConnected: false }).system).includes('notebook_status'));
});

t('sanToSpeech', () => {
  const c = { 'O-O': 'castles kingside', 'O-O-O+': 'castles queenside, check', Nf3: 'knight to f3', Bxe5: 'bishop takes e5',
    exd5: 'e takes d5', 'Qh5#': 'queen to h5, checkmate', e4: 'pawn to e4', 'e8=Q+': 'pawn to e8, promotes to queen, check',
    Nbd7: 'knight b to d7', 'Rxd1+': 'rook takes d1, check' };
  for (const [k, v] of Object.entries(c)) assert.equal(sanToSpeech(k), v, k);
});

t('SpokenTextFilter', () => {
  const f = new SpokenTextFilter(); const out = [];
  const feed = s => out.push(...f.push(s));
  ['You ', 'blundered. Next **sent', 'ence** here. ``', '`viewer\nshow 3\narr', 'ows e2e4\n`', '``', ' Tail text'].forEach(feed);
  out.push(...f.flush());
  assert.deepEqual(out, ['You blundered.', 'Next sentence here.', 'Tail text']);
  assert.ok(!out.join(' ').includes('show'));
  const g = new SpokenTextFilter(); const o2 = [...g.push('Eval is 1.5 pawns. ok'), ...g.flush()];
  assert.deepEqual(o2, ['Eval is 1.5 pawns.', 'ok']);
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

  // tool_use + thinking blocks survive streaming intact
  const ev = (o) => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
  const body = [
    { type: 'message_start', message: { usage: { input_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'SIG' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Checking.' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'tu_1', name: 'evaluate_position', input: {} } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"moves":' } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '"Qh5"}' } },
    { type: 'content_block_stop', index: 2 },
    { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 5 } },
  ].map(ev).join('');
  const fetchImpl = async () => { const enc = new TextEncoder().encode(body); let d = false; return { ok: true, status: 200, body: { getReader: () => ({ read: async () => d ? { done: true } : (d = true, { done: false, value: enc }) }) } }; };
  const res = await streamMessage({ apiKey: 'k', body: {}, fetchImpl });
  assert.equal(res.stopReason, 'tool_use');
  assert.deepEqual(res.content[0], { type: 'thinking', thinking: '', signature: 'SIG' });
  assert.deepEqual(res.content[2], { type: 'tool_use', id: 'tu_1', name: 'evaluate_position', input: { moves: 'Qh5' } });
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

// voice ranking
{
    const { rankVoices } = await import('../src/assistant/speech.js');
    const r = rankVoices([
        { name: 'eSpeak English', lang: 'en-US', localService: true },
        { name: 'Google US English', lang: 'en-US', localService: false },
        { name: 'Microsoft Aria Online (Natural)', lang: 'en-US', localService: false },
        { name: 'Amelie', lang: 'fr-FR' },
    ], 'en-US');
    if (r[0].name !== 'Microsoft Aria Online (Natural)' || r[1].name !== 'Google US English' || r.length !== 3) throw new Error('voice ranking wrong: ' + r.map(v => v.name));
    console.log('voice ranking ok');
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

assert.equal(isEcho('knight takes f3', 'Black could have played knight takes f3 here'), true);
assert.equal(isEcho('wait why not rook', 'Black could have played knight takes f3 here'), false);
assert.equal(isEcho('yes', 'anything'), true);
// garbled / partial echo of the coach's own words is still echo; a short command is not
assert.equal(isEcho('knight takes d four the pawn', 'The knight takes d4 and the pawn falls'), true);
assert.equal(isEcho('stop', 'Black could have played knight takes f3'), false);
// transcripts 2026-12-17T2029 / T2116: the recogniser writes a file letter as the word it sounds like
assert.equal(isEcho('to be 7 because', 'Rook to b7, because you were totally winning'), true);
assert.equal(isEcho('the engine preferred King to see one and the pond', 'The engine preferred king to c1, and the pawn move cost you'), true);
// transcript 2026-12-17T2128: "sure" 1.9 s after the coach's question was thrown away as echo
assert.equal(isEcho('sure', 'Want to go through that one?'), true);
assert.equal(isEcho('sure', 'Want to go through that one?', 1), false);
assert.equal(isEcho('go', 'Want to go through that one?', 1), true);
assert.equal(isEcho('stop', 'You should stop and check'), true);
assert.equal(isEcho('what about the bishop instead', 'Black could have played knight takes f3'), false);
assert.equal(isEcho('knight takes f3 here wait why not rook', 'Black could have played knight takes f3 here'), false);   // person talking over the coach
console.log('echo ok');

// beeps: restarts must slow down while nothing is heard, and be capped
assert.equal(restartDelay(0), 500);
assert.ok(restartDelay(3) > restartDelay(1));
assert.equal(restartDelay(20), 30000);
// worst case: one restart per 30 s => at most 2 beeps a minute once settled
console.log('restart delay ok');

// Real phone log (2026-12-16T1255): pure echo stays echo, the person's first new words interrupt sooner
{
    const ref = 'Black missed it, then walked the king into your attack. Your check ignored the threat, so the engine rated the position as good for black. The first real slip was nine. queen to g4, check.';
    assert.equal(isEcho('bishop to b3 which stops that', ref + ' bishop to b3, which stops that.'), true);
    assert.equal(isEcho('ner', ref), true);
    assert.equal(isEcho('the first real slip was nine', ref), true);
    assert.equal(isEcho('black mist hit', ref), false);
    assert.equal(isEcho('queen to g4 check okay so what was', ref), false);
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

// Real phone log (2026-12-16T1551): the coach's own voice misheard must not interrupt it or be sent as a question
{
    const { isEcho, isEchoLoose, echoSimilarity } = await import('../src/assistant/speech.js');
    const ref = "You had a fine Caro-Kann and were slightly better after White's 12th move. The first turning point was 14...Ne4, which gave the advantage back. The engine preferred b5. Want me to go deeper into either? After White's 12th move, castling queenside, you were clearly better.";
    assert.equal(isEcho("You had a fine Car O'Conn and we're", ref), true);
    assert.equal(isEcho('After whites 12 move castle in queen', ref), true);
    assert.equal(isEcho("You had a fine Car O'", ref), true);
    assert.equal(isEchoLoose("You had a fine Car O'Conn and we're", ref), true);
    // a person really talking over the coach still gets through
    assert.equal(isEcho('yeah of course but what you need to show me is move seven', ref), false);
    assert.equal(isEcho('wait why was that move a mistake exactly', ref), false);
    assert.ok(echoSimilarity('the engine preferred b5', ref) > 0.9);
    assert.ok(echoSimilarity('completely different words about rooks and pawns', ref) < 0.6);
    console.log('misheard echo ok');
}

// Real phone log (2026-12-16T1602): the coach's last words glued to the front of the person's reply
{
    const { stripEchoPrefix } = await import('../src/assistant/speech.js');
    const ref = "I think you're saying the arrows on move 15 aren't showing. I'll redraw them from the position before h5. Your h5 was red, and the engine's Bishop takes g6 was blue. Is that what you meant?";
    const r = stripEchoPrefix("I think you're saying okay anyway let's start from the beginning tell me walk me through movement", ref);
    assert.match(r, /^(okay )?anyway let's start from the beginning/);
    assert.equal(stripEchoPrefix('walk me through the whole game from the beginning please', ref), 'walk me through the whole game from the beginning please');
    assert.equal(stripEchoPrefix("I think you're saying the arrows on move 15 aren't showing", ref), '');
    // a garbled start, then the coach's words heard cleanly, then the person (transcript 2026-12-18T1818)
    const ref2 = "That cost about 9.8 pawns. Before any capture, ask whether the move uncovers an attack on one of your pieces.";
    assert.equal(stripEchoPrefix('capture I have one attack on one of your pieces why could play what exactly sorry', ref2), 'why could play what exactly sorry');
    // the person quoting the coach keeps their own words
    assert.equal(stripEchoPrefix('what do you mean attack on one of your pieces', ref2), 'what do you mean attack on one of your pieces');
    assert.equal(stripEchoPrefix('why is that an attack on one of your pieces exactly', ref2), 'why is that an attack on one of your pieces exactly');
    console.log('echo prefix ok');
}

// short garbled re-hearing of an echo line (transcript 2026-12-17T1409: "to B5" then "to be fine")
assert.equal(isEchoFragment('to be fine', 'to B5'), true);
assert.equal(isEchoFragment('stop', 'to B5'), false);
assert.equal(isEchoFragment('wait to be fine', 'to B5'), false);
assert.equal(isEchoFragment('why not rook', 'the bishop pins'), false);
assert.equal(isEchoFragment('so what was the best move', 'to B5'), false);
console.log('echo fragment ok');

// the person's words glued behind the coach's own, and long speech made of words the coach used
// (transcript 2026-12-17T1847)
{
    const ref1 = "It's the same missed idea as on move 34 and it cost you about seven pawns. Earlier, 14. g3 was the next biggest. It left your f3 knight loose, and the engine preferred a4.";
    assert.equal(userTail("it's the same missed idea as on move 34 and it cost you about seven pounds earlier 14 no I'm not talking", ref1), "no I'm not talking");
    assert.equal(userTail("it's the same missed idea as on move 34 and it cost you about seven pounds earlier", ref1), '');
    assert.equal(userTail('no I am not talking about that', ref1), '');   // no coach words in front
    const ref2 = "After your rook to e7, queen to d1 check would have turned the game around, and Black missed it.";
    assert.equal(userTail('after your rookie7 queen to D1 check would have turned the game around and black missed it', ref2), '');
    const ref3 = 'I took your question as what was my biggest mistake before rook e7. Black\'s bishop on c3 had just taken your knight.';
    assert.equal(isEcho("that was not my question my question was what was Black's biggest", ref3), false);
    assert.equal(isEcho("I'm not asking about my biggest mistake I'm asking about Black's biggest mistake", ref3), false);
    assert.equal(isEcho('I took your question as what was my biggest mistake before', ref3), true);
    assert.equal(isEcho('stop', ref3), false);
}
console.log('mixed speech ok');
