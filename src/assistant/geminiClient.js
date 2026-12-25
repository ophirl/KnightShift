// Direct browser -> Google Gemini API streaming client.
// The API key is passed per call in the x-goog-api-key header (never in the URL)
// and is never stored or logged here.

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export function apiUrl(model = DEFAULT_MODEL) {
    return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
}

export class ApiError extends Error {
    constructor(message, kind) { super(message); this.kind = kind; }
}

export function friendlyError(status, apiMessage = '') {
    const m = String(apiMessage || '');
    if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(m)) {
        return ['Google rejected the API key. Check it and paste it again.', 'auth'];
    }
    if (status === 401 || status === 403) {
        if (/referer|referrer|API_KEY_HTTP_REFERRER_BLOCKED/i.test(m)) {
            return ['This Google key is restricted to other websites. Allow this site in Google Cloud.', 'auth'];
        }
        return ['Google refused this key. Check that the Generative Language API is enabled.', 'auth'];
    }
    if (status === 429) {
        return ['Too many requests or quota reached. Wait a moment and try again.', 'rate'];
    }
    if (status === 400) {
        return ['Google could not process the request.' + (m ? ' ' + m : ''), 'bad'];
    }
    if (status === 404) {
        return ['The selected Gemini model was not found.', 'bad'];
    }
    if (status >= 500) {
        return ['Google Gemini is busy or down. Try again in a moment.', 'server'];
    }
    return [`Unexpected response (${status}).`, 'unknown'];
}

/** Incremental SSE parser. feed(chunk) returns parsed JSON events. */
export class SseParser {
    constructor() { this.buf = ''; }
    feed(chunk) {
        this.buf += chunk;
        const events = [];
        let i;
        while ((i = this.buf.search(/\r?\n\r?\n/)) !== -1) {
            const raw = this.buf.slice(0, i);
            this.buf = this.buf.slice(i).replace(/^\r?\n\r?\n/, '');
            const data = raw.split(/\r?\n/)
                .filter(l => l.startsWith('data:'))
                .map(l => l.slice(5).trimStart())
                .join('\n');
            if (!data || data === '[DONE]') continue;
            try { events.push(JSON.parse(data)); } catch { /* ignore malformed */ }
        }
        return events;
    }
}

/**
 * Streams a Gemini reply.
 * Resolves { text, stopReason, usage, content } where `content` is an array of raw Gemini parts
 * (suitable to send back as a `model` turn in `contents`).
 * onText(delta) is called for each piece of visible text.
 */
export async function streamMessage({ apiKey, model = DEFAULT_MODEL, body, signal, onText, fetchImpl }) {
    const doFetch = fetchImpl || ((...a) => fetch(...a));
    let res;
    try {
        res = await doFetch(apiUrl(model), {
            method: 'POST',
            signal,
            headers: {
                'content-type': 'application/json',
                'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(body),
        });
    } catch (e) {
        if (e && e.name === 'AbortError') throw e;
        throw new ApiError('Could not reach Google Gemini. Check your internet connection.', 'network');
    }

    if (!res.ok) {
        let msg = '';
        try { msg = (await res.json())?.error?.message || ''; } catch { /* ignore */ }
        const [text, kind] = friendlyError(res.status, msg);
        throw new ApiError(text, kind);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    let text = '', finishReason = null;
    const parts = [];
    const usage = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };

    const appendText = delta => {
        if (!delta) return;
        text += delta;
        const last = parts[parts.length - 1];
        if (last && typeof last.text === 'string' && !last.thought) {
            last.text += delta;
        } else {
            parts.push({ text: delta });
        }
        onText && onText(delta);
    };

    const handle = ev => {
        if (ev.error) {
            const [t, kind] = friendlyError(ev.error.code || 500, ev.error.message);
            throw new ApiError(t, kind);
        }
        const u = ev.usageMetadata;
        if (u) {
            if (u.promptTokenCount != null) usage.input = u.promptTokenCount;
            if (u.cachedContentTokenCount != null) usage.cacheRead = u.cachedContentTokenCount;
            if (u.candidatesTokenCount != null) usage.output = u.candidatesTokenCount;
        }
        const cand = ev.candidates?.[0];
        if (!cand) return;
        if (cand.finishReason) finishReason = cand.finishReason;
        for (const p of cand.content?.parts || []) {
            if (p.thought) {
                parts.push(p);
            } else if (typeof p.text === 'string') {
                appendText(p.text);
            } else if (p.functionCall) {
                parts.push({ functionCall: p.functionCall, ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {}) });
            }
        }
    };

    for (;;) {
        let chunk;
        try {
            chunk = await reader.read();
        } catch (e) {
            if (e && e.name === 'AbortError') throw e;
            throw new ApiError('The connection dropped mid-reply.', 'network');
        }
        if (chunk.done) {
            for (const ev of parser.feed(decoder.decode() + '\n\n')) handle(ev);
            break;
        }
        for (const ev of parser.feed(decoder.decode(chunk.value, { stream: true }))) handle(ev);
    }

    const hasCalls = parts.some(p => p.functionCall);
    const stopReason = hasCalls ? 'tool_use'
        : ['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST'].includes(finishReason) ? 'refusal'
        : 'end_turn';
    return { text, stopReason, usage, content: parts };
}
