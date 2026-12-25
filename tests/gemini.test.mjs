// The coach's Gemini API client (geminiClient.js) against a fake server: streaming text,
// function calls, error mapping, and header-only key handling.
import assert from 'node:assert/strict';
import { streamMessage, friendlyError, SseParser, ApiError, apiUrl } from '../src/assistant/geminiClient.js';

const sseStream = chunks => new ReadableStream({
    start(c) { for (const s of chunks) c.enqueue(new TextEncoder().encode(s)); c.close(); },
});

const ev = o => `data: ${JSON.stringify(o)}\n\n`;

// 1. SseParser handles split chunks, CRLF, and [DONE]
{
    const p = new SseParser();
    assert.deepEqual(p.feed('data: {"a":1}\r\n'), []);
    assert.deepEqual(p.feed('\r\ndata: [DONE]\n\ndata: {"b":2}\n\n'), [{ a: 1 }, { b: 2 }]);
}

// 2. streamMessage streams text, collects usage, and sends key in x-goog-api-key header only
{
    let seenUrl = '', seenHeaders = null;
    const fakeFetch = async (url, init) => {
        seenUrl = url;
        seenHeaders = init.headers;
        return {
            ok: true,
            body: sseStream([
                ev({ candidates: [{ content: { parts: [{ text: 'Queen to f6 ' }] } }] }),
                ev({
                    candidates: [{ content: { parts: [{ text: 'was the mistake.' }] }, finishReason: 'STOP' }],
                    usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 40, candidatesTokenCount: 12 },
                }),
            ]),
        };
    };
    const deltas = [];
    const res = await streamMessage({
        apiKey: 'AIzaTestKey12345678901234567890123456789',
        body: { contents: [] },
        onText: d => deltas.push(d),
        fetchImpl: fakeFetch,
    });
    assert.equal(seenUrl, apiUrl('gemini-3.5-flash-lite'));
    assert.ok(!seenUrl.includes('AIza'), 'key must never appear in URL');
    assert.equal(seenHeaders['x-goog-api-key'], 'AIzaTestKey12345678901234567890123456789');
    assert.equal(res.text, 'Queen to f6 was the mistake.');
    assert.deepEqual(deltas, ['Queen to f6 ', 'was the mistake.']);
    assert.equal(res.stopReason, 'end_turn');
    assert.deepEqual(res.usage, { input: 100, cacheRead: 40, cacheWrite: 0, output: 12 });
    assert.deepEqual(res.content, [{ text: 'Queen to f6 was the mistake.' }]);
}

// 3. Function call parts set stopReason = 'tool_use'
{
    const res = await streamMessage({
        apiKey: 'AIzaTestKey12345678901234567890123456789',
        body: { contents: [] },
        fetchImpl: async () => ({
            ok: true,
            body: sseStream([
                ev({ candidates: [{ content: { parts: [{ functionCall: { name: 'evaluate_position', args: { moves: 'Qh5' } } }] }, finishReason: 'STOP' }] }),
            ]),
        }),
    });
    assert.equal(res.stopReason, 'tool_use');
    assert.deepEqual(res.content, [{ functionCall: { name: 'evaluate_position', args: { moves: 'Qh5' } } }]);
}

// 4. Safety finishReason maps to 'refusal'
{
    const res = await streamMessage({
        apiKey: 'AIzaTestKey12345678901234567890123456789',
        body: { contents: [] },
        fetchImpl: async () => ({
            ok: true,
            body: sseStream([ev({ candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] })]),
        }),
    });
    assert.equal(res.stopReason, 'refusal');
}

// 5. friendlyError maps invalid key, referrer block, rate limit, and server errors
{
    assert.equal(friendlyError(400, 'API key not valid. Please pass a valid API key.')[1], 'auth');
    assert.equal(friendlyError(403, 'API_KEY_HTTP_REFERRER_BLOCKED')[1], 'auth');
    assert.equal(friendlyError(429, 'Resource exhausted')[1], 'rate');
    assert.equal(friendlyError(503, 'Service unavailable')[1], 'server');
    await assert.rejects(
        () => streamMessage({ apiKey: 'AIzaBad', body: {}, fetchImpl: async () => { throw new TypeError('offline'); } }),
        err => err instanceof ApiError && err.kind === 'network',
    );
}

console.log('gemini client tests passed');
