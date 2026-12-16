// Conversation transcript: the app saves exactly what the person said and what the coach
// answered (no model call, nothing summarised or cut) as a Markdown file in the private notes
// repository, so the developer (Claude Code) can read it and improve the app. Pure helpers.

const SECRET = /(sk-ant-[A-Za-z0-9_-]+|github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9]{20,})/g;

export function scrub(text) { return String(text || '').replace(SECRET, '[removed]'); }

export function reportFileName(date = new Date()) {
    return `reports/${date.toISOString().slice(0, 16).replace(':', '')}.md`;
}

/**
 * entries: [{ role: 'person' | 'coach', text, board? }] in order. "board" is an optional note of
 * what the coach put on the board with that reply. Returns the whole conversation, verbatim.
 */
export function transcriptMarkdown(entries, { game = '', date = new Date(), pgn = '', version = '', engine = '', micLog = '' } = {}) {
    const body = entries.map(e => {
        const who = e.role === 'person' ? 'PERSON' : 'COACH';
        const board = e.board ? `\n(board: ${scrub(e.board).replace(/\s+/g, ' ').trim()})` : '';
        return `**${who}:** ${scrub(e.text).trim()}${board}`;
    }).join('\n\n');
    const head = `${game ? `Game: ${game}\n` : ''}${version ? `App version: ${scrub(version)}\n` : ''}${engine ? `Engine: ${scrub(engine)}\n` : ''}`;
    const pgnBlock = pgn && String(pgn).trim() ? `\n\n## Game PGN\n\n\`\`\`\n${scrub(pgn).trim()}\n\`\`\`` : '';
    const micBlock = micLog && String(micLog).trim() ? `\n\n## Mic log\n\n\`\`\`\n${scrub(micLog).trim()}\n\`\`\`` : '';
    return `# Coach transcript ${date.toISOString()}\n\n${head ? head + '\n' : ''}${body}${pgnBlock}${micBlock}\n`;
}
