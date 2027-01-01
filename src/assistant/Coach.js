// Coach tab: typed questions, written answers. Uses the Google Gemini API (x-goog-api-key header).
// The API key is held in memory and optionally saved in localStorage when "Remember key" is checked.

import { findSecret, scrubSecrets } from './secrets.js';
import { DossierPanel } from '../components/report/DossierPanel.js';
import { dossierToMarkdown } from '../analysis/dossier.js';
import { buildRequestBody, userMessage, splitReply, trimHistory, stripThinking } from './prompt.js';
import { streamMessage } from './geminiClient.js';
import { engineLinesText } from './engineLines.js';
import { engineLabel } from '../evaluation/Engine.js';
import { ClassicalEval, classicalForCoach } from '../evaluation/ClassicalEval.js';
import { openingBook, canonicalSans } from '../analysis/openingBook.js';
import { TOOLS, MAX_TOOL_ROUNDS, resolveToolInput, gameOverText, formatToolResult, formatFactsResult, formatOpeningResult } from './tools.js';
import { Analyzer } from './analyzer.js';
import { Memory } from './memory.js';
import { transcriptMarkdown, reportFileName } from './report.js';
import { tokenStore } from './tokenStore.js';
import { StageHeader } from '../components/moves/StageHeader.js';
import { parseCommands } from '../commands/parser.js';
import { splitSentences, pageSentences } from './pages.js';

const GEMINI_KEY_ITEM = 'centichess.geminiKey';
const looksLikeGoogleKey = s => /^(?:AIza[\w-]{35}|AQ\.[A-Za-z0-9._~+/=-]{20,})$/.test(String(s || '').trim());

export class Coach {
    #key = null;
    #chessUI;
    #messages = [];
    #replyText = ''; #pages = []; #pageAt = 0;
    #transcript = []; // everything said, verbatim: [{ role, text, board? }]
    #abort = null;
    #busy = false;
    #dossierCache = { id: null, md: null };
    #probe = null;
    #memory = new Memory();
    #pendingRemember = null;
    #boardReport = '';
    #analyzer = null;
    #refreshBadge = () => {};

    constructor(chessUI) {
        this.#chessUI = chessUI;
        this.#bind();
        this.#refreshUi();
        this.#loadMemory();
    }

    onGameLoaded() {
        this.#refreshBadge();
        this.#cancelAll();
        this.#messages = [];
        this.#transcript = [];
        this.#dossierCache = { id: null, md: null };
        this.#boardReport = '';
        $('#coach-log').empty(); this.#clearStageText();
        this.#status('');
    }

    async #loadMemory() {
        const saved = !this.#memory.connected && tokenStore.get();
        if (saved) {
            this.#memory.setToken(saved);
            $('#coach-token-row').prop('hidden', true);
            $('#coach-forget-token').prop('hidden', false);
        }
        const r = await this.#memory.load();
        if (saved && !r.ok && r.fatal) { // GitHub says the token is expired, revoked or cannot see the repository: drop it.
            // A network blip or a GitHub hiccup keeps the saved token, so it is not lost on a bad connection.
            this.#memory.forgetToken(); tokenStore.clear();
            $('#coach-token-row').prop('hidden', false);
            $('#coach-forget-token').prop('hidden', true);
        }
        this.#memStatus(r.ok ? this.#memSummary() : r.error, !r.ok);
    }

    #memSummary() {
        return this.#memory.connected
            ? 'Transcripts: connected (Save transcript uploads to centichess-notes).'
            : 'Transcripts: add a GitHub token to save transcripts to centichess-notes.';
    }

    #memStatus(text, isError = false) { $('#coach-mem-status').text(text).toggleClass('error', !!isError); }

    #applyGoogleKey(v, remember = $('#coach-remember-key').prop('checked')) {
        this.#key = v;
        try {
            if (remember) localStorage.setItem(GEMINI_KEY_ITEM, v);
            else localStorage.removeItem(GEMINI_KEY_ITEM);
        } catch { /* storage may be blocked */ }
        try { this.#getAnalyzer().warm(); } catch { /* engine is optional */ }
        this.#refreshUi();
    }

    #bind() {
        $('#coach-use-token').on('click', async () => {
            const el = $('#coach-token');
            const v = String(el.val() || '').trim();
            el.val('');
            if (!v) return this.#memStatus('Paste the GitHub token first.', true);
            this.#memory.setToken(v);
            const r = await this.#memory.load();
            if (!r.ok) { this.#memory.forgetToken(); return this.#memStatus(r.error, true); }
            let remembered = false, refused = '';
            this.#pendingRemember = null;
            $('#coach-remember-anyway').prop('hidden', true);
            if ($('#coach-remember-token').prop('checked')) {
                // GitHub may report write access for the repository owner even when the token itself is limited.
                // Remembered anyway (the person's choice), with a warning so they can swap it for a notes-only token.
                remembered = tokenStore.set(v);
                if (remembered && await this.#memory.tokenCanWriteApp()) {
                    refused = ' Warning: GitHub says this token may also be able to change the app itself. For safety use a token limited to centichess-notes only.';
                }
            }
            $('#coach-token-row').prop('hidden', true);
            $('#coach-forget-token').prop('hidden', false);
            this.#memStatus(this.#memSummary() + (remembered ? ' Token remembered on this phone.' : '') + refused, false);
        });
        $('#coach-remember-anyway').on('click', () => {
            const ok = this.#pendingRemember && tokenStore.set(this.#pendingRemember);
            this.#pendingRemember = null;
            $('#coach-remember-anyway').prop('hidden', true);
            this.#memStatus(ok ? 'Token remembered on this phone.' : 'Could not remember the token.', !ok);
        });
        $('#coach-forget-token').on('click', async () => {
            this.#pendingRemember = null;
            $('#coach-remember-anyway').prop('hidden', true);
            this.#memory.forgetToken();
            tokenStore.clear();
            $('#coach-token').val('');
            $('#coach-token-row').prop('hidden', false);
            $('#coach-forget-token').prop('hidden', true);
            await this.#loadMemory();
        });
        $('#coach-view-notes').on('click', () => {
            const box = $('#coach-notes-view');
            box.text(this.#memory.text || '(no notes yet)').prop('hidden', !box.prop('hidden'));
        });
        $('#coach-use-key').on('click', () => {
            const el = $('#coach-key');
            const v = String(el.val() || '').trim();
            el.val('');
            if (!v) return this.#status('Paste your Google API key first.', true);
            if (!looksLikeGoogleKey(v)) return this.#status('That does not look like a Google API key (starts with AQ. or AIza).', true);
            const remember = $('#coach-remember-key').prop('checked');
            this.#applyGoogleKey(v, remember);
            el.trigger('blur');
            this.#status(remember ? 'Google key saved on this phone.' : 'Google key is held in memory for this tab only.');
        });
        // A key typed or pasted into the question box never stays on screen.
        $('#coach-text').on('input paste', () => setTimeout(() => {
            const box = $('#coach-text');
            const found = findSecret(box.val());
            if (!found) return;
            box.val('').trigger('blur');
            if (found.kind === 'google') {
                const remember = $('#coach-remember-key').prop('checked');
                this.#applyGoogleKey(found.value, remember);
                this.#status(remember ? 'That was your Google key, so I cleared the box and saved it on this phone.' : 'That was your Google key, so I cleared the box and used it for this tab only.');
            } else {
                this.#status('That looked like a key, so I cleared the box. Keys never go in the question box.', true);
            }
        }, 0));
        // Pasting a Google key applies it at once (no need to tap "Use key").
        $('#coach-key').on('input paste', () => setTimeout(() => {
            if (looksLikeGoogleKey($('#coach-key').val())) $('#coach-use-key').trigger('click');
        }, 0));
        // Phones hide "Use key" (golden.css): Enter does the same, and text that is not a key gets an answer.
        $('#coach-key').on('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#coach-use-key').trigger('click'); } });
        $('#coach-key').on('change', () => {
            const v = String($('#coach-key').val() || '').trim();
            if (v && !looksLikeGoogleKey(v)) this.#status('That does not look like a Google API key (starts with AQ. or AIza).', true);
        });
        $('#coach-forget-key').on('click', () => {
            this.#cancelAll();
            this.#key = null;
            try { localStorage.removeItem(GEMINI_KEY_ITEM); } catch { /* ignore */ }
            $('#coach-key').val('');
            this.#refreshUi();
            this.#status('Key forgotten.');
        });
        this.#dropOldStorage();
        try {
            const savedKey = localStorage.getItem(GEMINI_KEY_ITEM);
            if (looksLikeGoogleKey(savedKey)) {
                this.#key = savedKey;
                $('#coach-remember-key').prop('checked', true);
            }
        } catch { /* storage may be blocked */ }
        this.#refreshUi();
        $('#coach-report').on('click', () => this.#sendReport());
        // small print under the header: which engine is analysing (settings can change, so refresh).
        // It sits inside the header so it never covers the board.
        const $header = $('.header').first();
        const badge = $('<div id="engine-badge" aria-hidden="true"></div>').appendTo($header.length ? $header : 'body');
        const refreshBadge = () => { try { const t = this.#engineName(); if (badge.text() !== t) badge.text(t); } catch { /* settings not ready */ } };
        this.#refreshBadge = refreshBadge;
        refreshBadge();
        $('#settings-tab').on('change click', () => queueMicrotask(refreshBadge));
        // The key field stays open (the browser may restore an old closed state)
        const keyRow = document.getElementById('coach-key-row');
        if (keyRow) { keyRow.open = true; keyRow.addEventListener('toggle', () => { if (!keyRow.open) keyRow.open = true; }); }
        // Options stay open: reopen if anything tries to close them
        const opts = document.querySelector('details.coach-options');
        if (opts) opts.addEventListener('toggle', () => { if (!opts.open) opts.open = true; });
        $('#coach-text').on('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.#sendTyped(); } });
        $('#coach-send').on('click', () => this.#sendTyped());
        $('#coach-stop').on('click', () => { this.#cancelAll(); this.#status('Stopped.'); });
        // Stepping to another move clears the last answer, so the bubble never talks about the wrong move
        document.addEventListener('centichess:movechange', () => { if (!this.#busy) this.#clearStageText(); });
        $('#coach-prev').on('click', () => this.#page(-1));
        $('#coach-next').on('click', () => this.#page(1));
        $('#coach-reset').on('click', () => { this.#cancelAll(); this.#messages = []; this.#transcript = []; $('#coach-log').empty(); this.#clearStageText(); this.#status('New conversation.'); });
    }

    // Remove what older versions stored: an encrypted key, a voice key, the talk-over choice.
    #dropOldStorage() {
        try {
            for (const k of ['centichess.coachKeyLocked', 'centichess.coachKeyTries', 'centichess.voiceKey', 'centichess.bargeIn']) localStorage.removeItem(k);
            sessionStorage.removeItem('centichess.pinSkipped');
        } catch { /* storage may be blocked */ }
    }

    #refreshUi() {
        const has = !!this.#key;
        $('#coach-key-row').prop('hidden', has);
        $('#coach-forget-key').prop('hidden', !has);
        $('#coach-controls').prop('hidden', !has);
    }

    #status(text, isError = false) { $('#coach-status').text(text).toggleClass('error', !!isError); }


    // The coach's text sits in a speech bubble next to an avatar; while it is still
    // thinking it is a dotted thought bubble instead.
    #setText(b, text) {
        if (b.is('#coach-stage-bubble')) {
            $('#coach-stage-text').text(text);
            b.toggleClass('thinking', text === '…');
            StageHeader.refresh();
        } else b.text(text);
    }

    /** Answering or not: the Stop button and the phone's dock button follow the class. */
    #setBusy(on) { this.#busy = on; $('#coach-controls').toggleClass('busy', on); }

    // The bubble shows ONE short page (about 3 lines) at a time, from the first; the arrows turn the page.
    #showReply(text) {
        const pages = this.#pages = pageSentences(splitSentences(text), window.innerWidth <= 655 ? 78 : 130, this.#fitsBubble());
        const bubble = $('#coach-stage-bubble');
        if (!pages.length) { this.#setText(bubble, text || '…'); $('#coach-pager').prop('hidden', true); $('#coach-stage').removeClass('paged'); return; }
        const i = Math.min(this.#pageAt, pages.length - 1);
        // a page that is not the last ends with an ellipsis, so it does not look cut off (owner 2026-12-23)
        this.#setText(bubble, i < pages.length - 1 ? `${pages[i].text.replace(/[\s.…]+$/, '')}…` : pages[i].text);
        const many = pages.length > 1;
        $('#coach-stage').toggleClass('paged', many);
        $('#coach-pager').prop('hidden', !many);
        $('#coach-pageno').text(`${i + 1}/${pages.length}`);
        $('#coach-prev').prop('disabled', i === 0);
        $('#coach-next').prop('disabled', i === pages.length - 1);
    }

    /** A test for "does this text fit in three lines of the bubble", measured with the real font; null if it cannot be measured. */
    #fitsBubble() {
        const el = document.getElementById('coach-stage-text');
        if (!el || !el.offsetWidth) return undefined;
        const probe = this.#probe || (this.#probe = document.createElement('div'));
        probe.className = el.className;
        const cs = getComputedStyle(el);
        probe.style.cssText = `position:absolute;visibility:hidden;left:-9999px;top:0;width:${el.clientWidth}px;display:block;-webkit-line-clamp:unset;overflow:visible;font-size:${cs.fontSize};font-family:${cs.fontFamily};font-weight:${cs.fontWeight};line-height:${cs.lineHeight}`;
        if (!probe.isConnected) document.body.appendChild(probe);
        const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
        return t => { probe.textContent = t; return probe.scrollHeight <= line * 3 + 2; };
    }

    #page(delta) {
        this.#pageAt = Math.max(0, Math.min(this.#pages.length - 1, this.#pageAt + delta));
        this.#showReply(this.#replyText);
    }

    #clearStageText() {
        $('#coach-stage-text').text(''); $('#coach-stage-bubble').removeClass('thinking');
        $('#coach-pager').prop('hidden', true); $('#coach-stage').removeClass('paged');
        this.#replyText = ''; this.#pages = []; this.#pageAt = 0;
        StageHeader.refresh();
    }

    #bubble(role, text) {
        // Coach replies appear at the top, above the board, like chess.com's review: a big
        // avatar with a speech bubble. Your own words are not echoed. Notes go in the log.
        if (role === 'coach') {
            const b = $('#coach-stage-bubble');
            $('#coach-pager').prop('hidden', true); $('#coach-stage').removeClass('paged');
            this.#setText(b, text);
            b.scrollTop(0);
            return b;
        }
        const b = $('<div>').addClass('coach-msg ' + role);
        let row = b;
        this.#setText(b, text);
        if (role === 'user') return b;
        $('#coach-log').append(row);
        const log = document.getElementById('coach-log');
        log.scrollTop = log.scrollHeight;
        return b;
    }

    #cancelAll() {
        if (this.#abort) this.#abort.abort();
        this.#abort = null;
        this.#chessUI.commands.stopPlay();
        if (this.#analyzer) this.#analyzer.stop();
        this.#setBusy(false);
    }

    #sendTyped() {
        const v = String($('#coach-text').val() || '').trim();
        if (!v) return;
        $('#coach-text').val('');
        if (findSecret(v)) return this.#status('That looked like a key, so I cleared it and sent nothing.', true);
        this.ask(v);
    }

    #dossierMarkdown() {
        const ui = this.#chessUI;
        const id = `${ui.game?.pgn}|${ui.getUserSide()}`;
        if (this.#dossierCache.id === id) return this.#dossierCache.md;
        const made = DossierPanel.make();
        if (!made.dossier) return null;
        // memoized: the dossier footer has a timestamp, and the prompt cache needs identical bytes
        const md = dossierToMarkdown(made.dossier, { verbose: true });
        this.#dossierCache = { id, md };
        return md;
    }

    #boardCtx() {
        const ui = this.#chessUI;
        const node = ui.moveTree.currentNode;
        const idx = ui.moveTree.getNodeIndex(node);
        const ctx = { ply: idx, san: node.san, fen: node.move?.after || node.fen || ui.board.fen() };
        if (idx > 0 && typeof node.classification === 'string' && node.classification) ctx.label = node.classification;
        if (idx === -1) { // a side line: tell the coach which game move it branches from and the moves shown
            const sans = []; let n = node, guard = 0;
            while (n && ui.moveTree.getNodeIndex(n) === -1 && guard++ < 60) { sans.unshift(n.san); n = ui.moveTree.nodeMap.get(n.parentId); }
            if (n) ctx.variation = { from: ui.moveTree.getNodeIndex(n), sans: sans.filter(Boolean) };
        }
        return ctx;
    }

    /** What the app tells the model next turn, since it cannot see the board. */
    #makeReport(commands, r) {
        const b = this.#chessUI.board;
        const arrows = this.#chessUI.commands.describeArrows();
        const at = this.#boardCtx();
        const marks = `the board shows ${at.ply >= 0 ? `ply ${at.ply} (${at.san || 'start'})` : 'a side line'}; arrows on it: ${arrows.join(', ') || 'none'}; ${b.highlights?.length ?? 0} highlighted square(s)`;
        const bad = r.errors && r.errors.length ? ` Rejected: ${r.errors.join(' | ')}.` : '';
        const play = parseCommands(commands).commands.find(c => c.cmd === 'play');
        const playing = play ? ` A step-by-step playback of ${play.moves.length} moves (${play.moves.join(' ')}) is running by itself on the board, one move about every 1.2 seconds, so the board looks like the starting position only for a moment. It was shown to the person; do not replay it or say the board is back at the start unless they ask.` : '';
        return `[Your last board commands: ${r.applied} applied.${bad} ${marks}.${playing}]`;
    }

    #engineText() {
        try {
            const node = this.#chessUI.moveTree.currentNode;
            const fen = node.move?.after || node.fen;
            return engineLinesText(fen, node.evaluatedMove?.lines);
        } catch { return ''; }
    }

    #classical = null;
    /** Which engine analyses the game, as one line (also shown on the page). */
    #engineName() {
        const sm = this.#chessUI.settingsMenu;
        return engineLabel({ engineType: sm.getSettingValue('engineType') || 'stockfish-17-lite', online: sm.getSettingValue('onlineEngine') !== false, isolated: typeof crossOriginIsolated === 'undefined' || crossOriginIsolated });
    }

    #getAnalyzer() {
        return this.#analyzer ||= new Analyzer(() => this.#chessUI.settingsMenu.getSettingValue('engineType') || 'stockfish-17-lite');
    }

    async #runTool(call, round) {
        const ok = content => ({ type: 'tool_result', name: call.name, content });
        const fail = text => ({ type: 'tool_result', name: call.name, content: text, is_error: true });
        if (call.name === 'opening_book') {
            try {
                let sans;
                if (call.input && call.input.moves) {
                    const r = canonicalSans(call.input.moves);
                    if (r.error) return fail(r.error);
                    sans = r.sans;
                } else {
                    sans = (this.#chessUI.moveTree.mainline || []).map(n => n.move && n.move.san).filter(Boolean);
                }
                return ok(formatOpeningResult(openingBook(sans)));
            } catch { return fail('Could not look up the opening.'); }
        }
        if (call.name === 'position_facts') {
            try {
                const node = this.#chessUI.moveTree.currentNode;
                const r = resolveToolInput(call.input, node.move?.after || node.fen);
                if (r.error) return fail(r.error);
                // "Classic" engine switch: add the old Stockfish's evaluation breakdown (local, only the FEN)
                let classical = null;
                if (this.#chessUI.settingsMenu.getSettingValue('engineType') === 'stockfish-11-classic') {
                    classical = classicalForCoach(await (this.#classical ||= new ClassicalEval()).trace(r.fen));
                }
                return ok(formatFactsResult(r, classical));
            } catch { return fail('Could not measure that position.'); }
        }
        if (call.name !== 'evaluate_position') return fail('Unknown tool.');
        if (round >= MAX_TOOL_ROUNDS) return fail('Engine check limit reached for this question. Answer with what you already know.');
        try {
            const node = this.#chessUI.moveTree.currentNode;
            const current = node.move?.after || node.fen;
            const r = resolveToolInput(call.input, current);
            if (r.error) return fail(r.error);
            const over = gameOverText(r.fen);
            if (over) return ok(over);
            this.#getAnalyzer();
            const lines = await this.#analyzer.evaluate(r.fen, r.depth);
            return ok(formatToolResult({ ...r, lines }));
        } catch (e) {
            if (e && e.name === 'AbortError') throw e;
            return fail('The engine could not evaluate that position right now.');
        }
    }

    // Saves the whole conversation exactly as it happened (no summary, no model call).
    async #sendReport() {
        if (!this.#memory.connected) {
            // Open the notebook section and put the cursor in the token box so the person can paste it right away
            const det = document.querySelector('details.coach-memory'); if (det) det.open = true;
            $('#coach-token-row').prop('hidden', false);
            setTimeout(() => $('#coach-token').trigger('focus'), 50);
            return this.#status('Connect the notebook first: paste the GitHub token in the box that just opened (Options, Coach notebook), then tap Use token.', true);
        }
        if (!this.#transcript.some(e => e.role === 'coach')) return this.#status('Nothing to save yet. Ask the coach something first.', true);
        this.#status('Saving the transcript…');
        const game = (() => { try { const g = this.#chessUI.game; return g ? `${g.white?.name || '?'} vs ${g.black?.name || '?'}, ${g.result || ''}` : ''; } catch { return ''; } })();
        const r = await this.#memory.saveReport(reportFileName(), scrubSecrets(transcriptMarkdown(this.#transcript, { game, pgn: (() => { try { return this.#chessUI.game?.pgn || ''; } catch { return ''; } })(), version: `page last updated ${document.lastModified}`, engine: this.#engineName() })));
        this.#status(r.ok ? `Transcript saved (${r.path}). Claude Code can read it from the notes repository.` : r.error, !r.ok);
    }

    async ask(question) {
        if (!this.#key) return this.#status('Enter your key first.', true);
        // a key never becomes a question, a bubble or part of a saved transcript
        if (findSecret(question)) return this.#status('That looked like a key, so I sent nothing.', true);
        if (this.#busy) return this.#status('Still answering. Tap Stop first.', true);
        const md = this.#dossierMarkdown();
        if (!md) return this.#status('Analyse a game first.', true);

        this.#setBusy(true);
        this.#bubble('user', question);
        this.#transcript.push({ role: 'person', text: question });
        const ctx = this.#boardCtx();
        const extra = [this.#boardReport, this.#engineText()].filter(Boolean).join('\n');
        this.#boardReport = '';
        const turnStart = [userMessage(question, ctx, extra)];
        let msgs = [...stripThinking(trimHistory(this.#messages, 10)), ...turnStart];
        const bubble = this.#bubble('coach', '…');
        const ac = this.#abort = new AbortController();
        this.#pageAt = 0; this.#replyText = '';
        this.#chessUI.commands.stopPlay();
        let shown = '';
        const usage = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
        this.#status('Thinking…');

        try {
            for (let round = 0; ; round++) {
                const body = buildRequestBody({ dossierMarkdown: md, messages: msgs, tools: TOOLS, memoryText: this.#memory.text });
                const res = await streamMessage({
                    apiKey: this.#key, body, signal: ac.signal,
                    onText: d => {
                        shown += d;
                        this.#replyText = splitReply(shown).text || '…'; this.#showReply(this.#replyText === '…' ? '' : this.#replyText);
                    },
                });
                for (const k of Object.keys(usage)) usage[k] += res.usage[k] || 0;
                if (res.text) shown += ' ';
                const assistantMsg = { role: 'assistant', content: res.content.length ? res.content : [{ text: '(no reply)' }] };

                if (res.stopReason === 'tool_use') {
                    const calls = res.content
                        .filter(b => b.functionCall)
                        .map(b => ({ name: b.functionCall.name, input: b.functionCall.args || {} }));
                    const results = [];
                    for (const call of calls) {
                        this.#status('Checking with the engine…');
                        results.push(await this.#runTool(call, round));
                    }
                    msgs = [...msgs, assistantMsg, { role: 'user', content: results }];
                    this.#status('Thinking…');
                    if (round > MAX_TOOL_ROUNDS + 1) throw new Error('Too many engine checks in one question.');
                    continue;
                }

                if (res.stopReason === 'refusal') {
                    this.#replyText = 'The model declined to answer that. Try rephrasing.'; this.#showReply(this.#replyText);
                    this.#transcript.push({ role: 'coach', text: '(the model declined to answer)' });
                    this.#status('Declined.', true);
                } else {
                    const { text, commands } = splitReply(shown);
                    this.#replyText = text || '(no reply)'; this.#showReply(this.#replyText);
                    this.#transcript.push({ role: 'coach', text: text || '(no reply)', board: commands || '' });
                    this.#messages = [...msgs, assistantMsg];
                    let note = '';
                    if (commands) {
                        const r = await this.#chessUI.commands.run(commands, text);   // the board shows what is said
                        this.#boardReport = this.#makeReport(commands, r);
                        note = r.applied ? ` Showed ${r.applied} thing${r.applied === 1 ? '' : 's'} on the board.` : '';
                        if (r.errors && r.errors.length) note += ` ${r.errors.length} board command(s) ignored.`;
                    }
                    this.#status(`Tokens: ${usage.input} in, ${usage.cacheRead} cached, ${usage.output} out.${note}`);
                }
                break;
            }
        } catch (e) {
            if (e && e.name === 'AbortError') {
                const part = splitReply(shown).text;
                if (part) this.#transcript.push({ role: 'coach', text: part + ' (stopped)' });
                else if (this.#abort === null) this.#clearStageText();   // stopped before a word came: no thinking dots left behind
            }
            else { this.#replyText = 'Could not get an answer.'; this.#showReply(this.#replyText); this.#status(e.message || 'Something went wrong.', true); }
        } finally {
            if (this.#abort === ac || this.#abort === null) { this.#setBusy(false); this.#abort = null; }
        }
    }
}
