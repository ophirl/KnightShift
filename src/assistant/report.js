// Conversation report: the coach summarises its own difficulties, and the app stores the summary
// plus a trimmed transcript as a Markdown file in the private notes repository, so the developer
// (Claude Code) can read it and improve the app. Pure helpers, no browser APIs.

export const MAX_TRANSCRIPT_CHARS = 24000;
const SECRET = /(sk-ant-[A-Za-z0-9_-]+|github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9]{20,})/g;

export function scrub(text) { return String(text || '').replace(SECRET, '[removed]'); }

function blockText(b) {
    if (typeof b === 'string') return b;
    if (!b || typeof b !== 'object') return '';
    if (b.type === 'text') return b.text || '';
    if (b.type === 'tool_use') return `[tool ${b.name} ${JSON.stringify(b.input || {}).slice(0, 200)}]`;
    if (b.type === 'tool_result') { const t = Array.isArray(b.content) ? b.content.map(blockText).join(' ') : String(b.content || ''); return `[tool result${b.is_error ? ' (error)' : ''}: ${t.slice(0, 300)}]`; }
    return ''; // thinking blocks are never included
}

/** Plain-text transcript of the conversation, newest messages kept when it is too long. */
export function transcriptText(messages, max = MAX_TRANSCRIPT_CHARS) {
    const lines = messages.map(m => {
        const body = Array.isArray(m.content) ? m.content.map(blockText).filter(Boolean).join(' ') : blockText(m.content);
        return `${m.role === 'user' ? 'PERSON' : 'COACH'}: ${scrub(body).replace(/\s+/g, ' ').trim()}`;
    }).filter(l => !/^(PERSON|COACH): $/.test(l));
    let out = lines.join('\n');
    if (out.length > max) out = '[earlier part cut]\n' + out.slice(out.length - max);
    return out;
}

export const REPORT_SYSTEM = `You are the chess coach inside a small web app. The developer (an AI coding assistant) will read your report and improve the app, so be specific and honest. Plain text, no markdown headings, under 250 words.`;

export function reportPrompt(transcript) {
    return `Here is the conversation you just had with the person using the app:\n\n<transcript>\n${transcript}\n</transcript>\n\nWrite a report for the developer with these parts, each one or two sentences or short bullets:\n1. What the person was trying to do.\n2. Where you struggled, were wrong, or had to guess (misheard words, missing context, tools that failed or were missing, wrong claims you made).\n3. What the person seemed frustrated by.\n4. Concrete changes to the app, your instructions or your tools that would have helped.\nOnly use what is in the transcript. Do not invent problems.`;
}

export function reportRequestBody(transcript, model) {
    return {
        model, max_tokens: 1024, stream: true,
        system: REPORT_SYSTEM,
        messages: [{ role: 'user', content: reportPrompt(transcript) }],
        output_config: { effort: 'low' },
    };
}

export function reportFileName(date = new Date()) {
    return `reports/${date.toISOString().slice(0, 16).replace(':', '')}.md`;
}

export function reportMarkdown({ summary, transcript, game = '', date = new Date() }) {
    return `# Coach report ${date.toISOString()}\n\n${game ? `Game: ${game}\n\n` : ''}## Coach summary\n\n${scrub(summary).trim()}\n\n## Transcript\n\n${transcript}\n`;
}
