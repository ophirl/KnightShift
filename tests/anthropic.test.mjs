// The coach's API client (anthropicClient.js) against a fake server: streaming text, tool calls,
// and every kind of failure must surface as an error the coach can show, never as an empty reply.
import assert from 'node:assert/strict';
import { streamMessage, friendlyError, SseParser, ApiError, API_URL } from '../src/assistant/anthropicClient.js';

const ev = o => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
function sse(events, { chunkSize = 7, trailing = true } = {}) {
    let body = events.map(ev).join('');
    if (!trailing) body = body.replace(/\n\n$/, '');
    const bytes = new TextEncoder().encode(body);
    let i = 0;
    return {
        ok: true, status: 200,
        body: { getReader: () => ({ read: async () => i >= bytes.length ? { done: true } : { done: false, value: bytes.slice(i, i += chunkSize) } }) },
    };
}
const textReply = (text, stop = 'end_turn') => [
    { type: 'message_start', message: { usage: { input_tokens: 12, cache_read_input_tokens: 3 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    ...[...text.matchAll(/.{1,5}/gs)].map(m => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: m[0] } })),
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 9 } },
    { type: 'message_stop' },
];

// 1. streamed text arrives in order, split across arbitrary chunk boundaries (including inside UTF-8 characters)
{
    const text = 'Knight to f3 is fine — it develops. ♞ Then castle.';
    let seen = '', sent;
    const r = await streamMessage({ apiKey: 'k', body: { a: 1 }, onText: t => seen += t, fetchImpl: async (url, opt) => { sent = { url, opt }; return sse(textReply(text), { chunkSize: 3 }); } });
    assert.equal(r.text, text); assert.equal(seen, text);
    assert.equal(r.stopReason, 'end_turn');
    assert.deepEqual(r.usage, { input: 12, cacheRead: 3, cacheWrite: 0, output: 9 });
    // the key goes only to Anthropic, in the header, never in the URL or body
    assert.equal(sent.url, API_URL); assert.match(API_URL, /^https:\/\/api\.anthropic\.com\//);
    assert.equal(sent.opt.headers['x-api-key'], 'k');
    assert.ok(!sent.opt.body.includes('"k"'));
}

// 2. the last event is kept even when the stream ends without a blank line
{
    const r = await streamMessage({ apiKey: 'k', body: {}, fetchImpl: async () => sse(textReply('Hi.').slice(0, -1), { trailing: false }) });
    assert.equal(r.stopReason, 'end_turn', 'stop reason from the final unterminated event');
    assert.equal(r.usage.output, 9);
}

// 3. tool calls: JSON input arrives in pieces and is put back together
{
    const events = [
        { type: 'message_start', message: { usage: { input_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu_1', name: 'evaluate_position', input: {} } },
        { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"fen": "8/8/8/8/8/8/8/K6k w - -' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: ' 0 1", "depth": 12}' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 4 } },
    ];
    const r = await streamMessage({ apiKey: 'k', body: {}, fetchImpl: async () => sse(events) });
    assert.equal(r.stopReason, 'tool_use');
    assert.equal(r.content[0].name, 'evaluate_position');
    assert.deepEqual(r.content[0].input, { fen: '8/8/8/8/8/8/8/K6k w - - 0 1', depth: 12 });
    assert.equal(r.content[0]._json, undefined);
}

// 4. failures become ApiErrors with a plain message (the Dec 12 coach run failed on exactly this: a rejected key)
const failing = (status, message) => async () => ({ ok: false, status, json: async () => ({ error: { message } }) });
for (const [status, msg, kind, re] of [
    [401, 'invalid x-api-key', 'auth', /rejected the key/],
    [403, 'forbidden', 'auth', /not allowed/],
    [429, 'rate', 'rate', /Too many requests/],
    [400, 'Your credit balance is too low', 'credit', /no credit/],
    [400, 'messages: bad', 'bad', /could not process.*messages: bad/],
    [413, '', 'bad', /too large/],
    [529, 'overloaded', 'server', /busy/],
    [500, '', 'server', /busy/],
    [418, '', 'unknown', /Unexpected response \(418\)/],
]) {
    await assert.rejects(streamMessage({ apiKey: 'k', body: {}, fetchImpl: failing(status, msg) }),
        e => e instanceof ApiError && e.kind === kind && re.test(e.message), `status ${status}`);
}
await assert.rejects(streamMessage({ apiKey: 'k', body: {}, fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), e => e.kind === 'network');
// an error event in the middle of the stream
await assert.rejects(streamMessage({ apiKey: 'k', body: {}, fetchImpl: async () => sse([{ type: 'message_start', message: {} }, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]) }), e => e.kind === 'server');
// a dropped connection mid-reply
await assert.rejects(streamMessage({ apiKey: 'k', body: {}, fetchImpl: async () => ({ ok: true, status: 200, body: { getReader: () => ({ read: async () => { throw new TypeError('network'); } }) } }) }), e => e.kind === 'network');
// the user pressing Stop is not reported as an error message
const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
await assert.rejects(streamMessage({ apiKey: 'k', body: {}, fetchImpl: async () => { throw abort; } }), e => e.name === 'AbortError');
assert.equal(friendlyError(401)[1], 'auth');

// 5. SSE parser: CRLF, comments, several data lines, malformed JSON ignored
{
    const p = new SseParser();
    assert.deepEqual(p.feed(': ping\r\n\r\n'), []);
    assert.deepEqual(p.feed('data: {"a":1}\r\n\r\ndata: {"b"'), [{ a: 1 }]);
    assert.deepEqual(p.feed(':2}\n\n'), [{ b: 2 }]);
    assert.deepEqual(p.feed('data: not json\n\n'), []);
}

console.log('anthropic client tests passed');
