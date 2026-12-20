// Voice coach tab. The API key lives only in a private field of this object (memory of
// this page); it is never written to storage, the URL, the DOM after entry, or logs.

import { findSecret, scrubSecrets } from './secrets.js';
import { canLock, lockKey, unlockKey, loadLocked, saveLocked, forgetLocked, waitSeconds, noteWrong, noteRight, PIN_RE } from './keyLock.js';
import { DossierPanel } from '../components/report/DossierPanel.js';
import { dossierToMarkdown } from '../analysis/dossier.js';
import { buildRequestBody, userMessage, splitReply, trimHistory, stripThinking, MODEL } from './prompt.js';
import { streamMessage } from './anthropicClient.js';
import { engineLinesText } from './engineLines.js';
import { engineLabel } from '../evaluation/Engine.js';
import { planPlaySync } from './playSync.js';
import { ClassicalEval, classicalForCoach } from '../evaluation/ClassicalEval.js';
import { openingBook, canonicalSans } from '../analysis/openingBook.js';
import { TOOLS, MAX_TOOL_ROUNDS, resolveToolInput, gameOverText, formatToolResult, formatFactsResult, formatOpeningResult } from './tools.js';
import { Analyzer } from './analyzer.js';
import { Memory } from './memory.js';
import { transcriptMarkdown, reportFileName } from './report.js';
import { tokenStore } from './tokenStore.js';
import { StageHeader } from '../components/moves/StageHeader.js';
import { MicLog, runMicTest, UtteranceBuffer } from './micDiag.js';
import { parseCommands } from '../commands/parser.js';
import { VoiceSwitch, CloudSpeaker, CLOUD_VOICES, DEFAULT_CLOUD_VOICE, looksLikeGoogleKey } from './cloudVoice.js';
import { Speaker, Listener, SpokenTextFilter, splitSentences, speakable, pageSentences, isEcho, isEchoLoose, isEchoFragment, userTail, stripEchoPrefix, restartDelay } from './speech.js';

export class Coach {
    #key = null;
    #voiceNote = '';   // why the natural voice fell back to the phone voice during this answer
    #chessUI;
    #messages = [];
    #replyText = ''; #pages = []; #spoken = 0; #following = false; #manualPage = null;
    #transcript = []; // everything said, verbatim: [{ role, text, board? }]
    #abort = null;
    #busy = false;
    #dossierCache = { id: null, md: null };
    // the phone's own voice, or Google's natural voice when a voice key is set (cloudVoice.js)
    #speaker = new VoiceSwitch(new Speaker(), new CloudSpeaker());
    #listener = new Listener();
    #listening = false;
    #converse = false;       // conversation mode: keep listening after each answer
    #converseSince = 0;      // last time something was heard (ms)
    #resumeTimer = null;
    #micLog = new MicLog();
    #probe = null;
    #spokenText = '';
    #spokenHistory = [];     // [{ at, text }] what the coach said aloud recently, to recognise its echo
    #utterance = new UtteranceBuffer(t => {
        // the recogniser can glue the coach's last words onto the front of what the person said
        const clean = stripEchoPrefix(t, this.#echoReference());
        if (clean !== t) this.#micLog.add(`trimmed the coach's own words from the front: ${t}`);
        if (!clean) return;
        this.#micLog.add(`SUBMIT: ${clean}`);
        this.ask(clean);
    });
    #lastEcho = { text: '', at: 0 };   // the latest heard text judged to be the coach's own voice
    #startFails = 0;         // mic start errors in a row (reset when speech is heard)
    #emptyRuns = 0;          // listening sessions in a row that heard nothing (slows the restarts)
    #heard = false;
    #memory = new Memory();
    #pendingRemember = null;
    #boardReport = '';
    #analyzer = null;

    constructor(chessUI) {
        this.#chessUI = chessUI;
        this.#chessUI.commands.playSync = this.#playSync;
        this.#bind();
        this.#refreshUi();
        this.#loadMemory();
    }

    onGameLoaded() {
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
        const n = (this.#memory.text.match(/^- /gm) || []).length;
        return `Notebook: ${n} note${n === 1 ? '' : 's'}${this.#memory.connected ? ' (can save)' : ' (read only: add a GitHub token to let the coach save notes)'}.`;
    }

    #memStatus(text, isError = false) { $('#coach-mem-status').text(text).toggleClass('error', !!isError); }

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
            if (!v) return this.#status('Paste your key first.', true);
            this.#key = v;
            el.trigger('blur');   // close the keyboard, so nothing typed next lands in another box
            try { this.#getAnalyzer().warm(); } catch { /* engine is optional */ }
            this.#refreshUi();
            this.#offerPin();
            this.#status('Key is held in memory for this tab only.');
        });
        // A key typed or pasted into the question box (the phone's clipboard suggestion offers it there)
        // never stays on screen: the box is cleared at once, and a Claude key is used as the key.
        $('#coach-text').on('input paste', () => setTimeout(() => {
            const box = $('#coach-text');
            const found = findSecret(box.val());
            if (!found) return;
            box.val('').trigger('blur');
            if (found.kind === 'anthropic') {
                this.#key = found.value;
                this.#refreshUi();
                this.#offerPin();
                this.#status('That was your key, so I cleared the box and used it as the key. It is held in memory for this tab only.');
            } else {
                this.#status('That looked like a key, so I cleared the box. Keys never go in the question box.', true);
            }
        }, 0));
        // Pasting a key applies it at once (no need to tap "Use key"); the field is cleared as before.
        $('#coach-key').on('input paste', () => setTimeout(() => {
            if (/^sk-[\w-]{30,}$/.test(String($('#coach-key').val() || '').trim())) $('#coach-use-key').trigger('click');
        }, 0));
        $('#coach-forget-key').on('click', () => {
            this.#endConverse();
            this.#cancelAll();
            this.#key = null;
            $('#coach-key').val('');
            forgetLocked();
            this.#refreshUi();
            this.#status('Key forgotten, here and on this phone.');
        });
        this.#bindPin();
        this.#bindCloudVoice();
        $('#coach-report').on('click', () => this.#sendReport());
        $('#coach-mictest').on('click', () => this.#micTest());
        // small print under the header: which engine is analysing (settings can change, so refresh).
        // It sits inside the header so it never covers the board.
        const $header = $('.header').first();
        const badge = $('<div id="engine-badge" aria-hidden="true"></div>').appendTo($header.length ? $header : 'body');
        const refreshBadge = () => { try { const t = this.#engineName(); if (badge.text() !== t) badge.text(t); } catch { /* settings not ready */ } };
        refreshBadge();
        setInterval(refreshBadge, 2000);
        // the rooster's comb and wattles move while the coach is talking (CSS does the moving)
        const avatar = document.getElementById('coach-stage-avatar');
        setInterval(() => {
            const on = !!this.#speaker.talking;
            if (!avatar || avatar.classList.contains('talking') === on) return;
            avatar.classList.toggle('talking', on);
            this.#micLog.add(`avatar ${on ? 'talking' : 'still'}`);
        }, 120);
        this.#speaker.onEvent = m => this.#micLog.add(m);
        $('#coach-mic').on('click', () => this.#toggleMic());
        // talk-over choice is remembered on this phone (not secret); on unless switched off
        try { if (localStorage.getItem('centichess.bargeIn') === '0') $('#coach-barge').prop('checked', false); } catch { /* private mode */ }
        $('#coach-barge').on('change', e => { try { localStorage.setItem('centichess.bargeIn', e.target.checked ? '1' : '0'); } catch { /* ignore */ } if (this.#converse) { this.#endConverse(); this.#toggleMic(); } });
        // The key field stays open (the browser may restore an old closed state)
        const keyRow = document.getElementById('coach-key-row');
        if (keyRow) { keyRow.open = true; keyRow.addEventListener('toggle', () => { if (!keyRow.open) keyRow.open = true; }); }
        // Options stay open: reopen if anything tries to close them
        const opts = document.querySelector('details.coach-options');
        if (opts) opts.addEventListener('toggle', () => { if (!opts.open) opts.open = true; });
        $('#coach-text').on('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.#sendTyped(); } });
        $('#coach-stop').on('click', () => { this.#endConverse(); this.#cancelAll(); this.#status('Stopped. Tap the mic to talk again.'); });
        // Stepping to another move clears the last answer, so the bubble never talks about the wrong move
        document.addEventListener('centichess:movechange', () => { if (!this.#busy && !this.#speaker.synth?.speaking) this.#clearStageText(); });
        $('#coach-prev').on('click', () => this.#page(-1));
        $('#coach-next').on('click', () => this.#page(1));
        $('#coach-reset').on('click', () => { this.#cancelAll(); this.#messages = []; this.#transcript = []; $('#coach-log').empty(); this.#clearStageText(); this.#status('New conversation.'); });
        const fillVoices = (list, cur) => {
            const sel = $('#coach-voice').empty();
            list.forEach(v => sel.append($('<option>').val(v.name).text(`${v.name} (${v.lang})`)));
            if (cur) sel.val(cur.name);
            $('#coach-voice-row').prop('hidden', list.length < 1);
        };
        this.#speaker.onVoices = fillVoices; fillVoices(this.#speaker.voices, this.#speaker.voice);
        $('#coach-voice').on('change', e => this.#speaker.setVoice(e.target.value));
        $('#coach-voice-test').on('click', () => { this.#speaker.cancel(); this.#speaker.speak('Knight to f3, a calm developing move. How does this voice sound?'); });
        if (!this.#listener.supported) $('#coach-mic').prop('disabled', true).attr('title', 'Speech recognition is not available in this browser');
    }

    // Natural voice (Google Cloud Text-to-Speech). The key is the owner's; it goes only to
    // texttospeech.googleapis.com, and is kept on the phone only when "Remember" is ticked.
    #bindCloudVoice() {
        const KEY_ITEM = 'centichess.voiceKey', VOICE_ITEM = 'centichess.cloudVoice';
        const sel = $('#coach-cloud-voice').empty();
        CLOUD_VOICES.forEach(v => sel.append($('<option>').val(v.name).text(v.label)));
        let voice = DEFAULT_CLOUD_VOICE;
        try { const v = localStorage.getItem(VOICE_ITEM); if (CLOUD_VOICES.some(x => x.name === v)) voice = v; } catch { /* private mode */ }
        sel.val(voice); this.#speaker.cloud.voice = voice;
        sel.on('change', e => { this.#speaker.cloud.voice = e.target.value; try { localStorage.setItem(VOICE_ITEM, e.target.value); } catch { /* ignore */ } });
        const show = () => {
            const on = this.#speaker.cloud.ready;
            $('#coach-cloud-row').prop('hidden', on);
            $('#coach-cloud-on').prop('hidden', !on);
        };
        const apply = (k, remember) => {
            this.#speaker.setCloudKey(k);
            try { if (remember) localStorage.setItem(KEY_ITEM, k); else localStorage.removeItem(KEY_ITEM); } catch { /* private mode */ }
            show();
        };
        try { const saved = localStorage.getItem(KEY_ITEM); if (looksLikeGoogleKey(saved)) { this.#speaker.setCloudKey(saved); $('#coach-remember-voicekey').prop('checked', true); } } catch { /* ignore */ }
        show();
        $('#coach-use-voicekey').on('click', () => {
            const v = String($('#coach-voicekey').val() || '').trim();
            $('#coach-voicekey').val('');
            if (!looksLikeGoogleKey(v)) return this.#status('That does not look like a Google API key (it starts with AIza).', true);
            this.#speaker.unlock();
            apply(v, $('#coach-remember-voicekey').prop('checked'));
            this.#status('Natural voice is on. Tap Test to hear it.');
        });
        $('#coach-voicekey').on('input paste', () => setTimeout(() => {
            if (looksLikeGoogleKey($('#coach-voicekey').val())) $('#coach-use-voicekey').trigger('click');
        }, 0));
        $('#coach-forget-voicekey').on('click', () => { this.#speaker.cancel(); apply(null, false); this.#status('Voice key forgotten. The coach uses the phone voice.'); });
        $('#coach-cloud-test').on('click', () => {
            this.#speaker.unlock(); this.#speaker.cancel();
            this.#speaker.speak('Queen to f6 was the decisive mistake. Better was knight to e7.');
        });
        this.#speaker.onFallback = msg => { if (!msg) return; this.#voiceNote = msg; this.#micLog.add(`voice: ${msg}`); this.#status(msg, true); };
    }

    // The key kept on this phone, locked with the owner's PIN (keyLock.js). The PIN is never stored,
    // and the key is stored only encrypted.
    #offerPin() {
        if (!canLock() || loadLocked()) return;
        let skipped = false;
        try { skipped = sessionStorage.getItem('centichess.pinSkipped') === '1'; } catch { /* ignore */ }
        $('#coach-pin-row').prop('hidden', skipped);
    }

    #bindPin() {
        const unlockNow = async () => {
            const box = $('#coach-pin-unlock');
            const pin = String(box.val() || '').trim();
            const blob = loadLocked();
            if (!blob) return this.#refreshUi();
            const wait = waitSeconds();
            if (wait) { box.val(''); return this.#status(`Too many wrong PINs. Try again in ${wait} seconds.`, true); }
            if (!PIN_RE.test(pin)) return this.#status('Type your PIN (digits only).', true);
            box.prop('disabled', true);
            const key = await unlockKey(blob, pin);
            box.prop('disabled', false).val('');
            if (!key) {
                const t = noteWrong();
                const left = waitSeconds();
                return this.#status(left ? `Wrong PIN. Try again in ${left} seconds.` : `Wrong PIN${t.n >= 3 ? ` (${t.n} wrong so far)` : ''}.`, true);
            }
            noteRight();
            this.#key = key;
            box.trigger('blur');
            try { this.#getAnalyzer().warm(); } catch { /* engine is optional */ }
            this.#refreshUi();
            this.#status('Unlocked.');
        };
        $('#coach-unlock').on('click', unlockNow);
        $('#coach-pin-unlock').on('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); unlockNow(); } });
        // as soon as the PIN has its full length, try it (no button to tap)
        $('#coach-pin-unlock').on('input', () => {
            const box = $('#coach-pin-unlock');
            box.val(String(box.val() || '').replace(/\D/g, ''));
            const blob = loadLocked();
            if (blob && String(box.val()).length === blob.len) unlockNow();
        });
        $('#coach-pin-new').on('input', () => { const b = $('#coach-pin-new'); b.val(String(b.val() || '').replace(/\D/g, '')); });
        const saveNow = async () => {
            const box = $('#coach-pin-new');
            const pin = String(box.val() || '').trim();
            if (!this.#key) return;
            if (!PIN_RE.test(pin)) return this.#status('Choose a PIN of 4 to 8 digits.', true);
            box.val('').trigger('blur');
            try { saveLocked(await lockKey(this.#key, pin)); }
            catch { return this.#status('This browser could not keep the key. It stays for this tab only.', true); }
            $('#coach-pin-row').prop('hidden', true);
            this.#status('Kept on this phone. Next time, type your PIN to unlock it.');
        };
        $('#coach-pin-save').on('click', saveNow);
        $('#coach-pin-new').on('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveNow(); } });
        $('#coach-pin-skip').on('click', () => {
            try { sessionStorage.setItem('centichess.pinSkipped', '1'); } catch { /* ignore */ }
            $('#coach-pin-new').val('');
            $('#coach-pin-row').prop('hidden', true);
        });
        $('#coach-forget-locked').on('click', () => {
            forgetLocked();
            $('#coach-pin-unlock').val('');
            this.#refreshUi();
            this.#status('Saved key forgotten. Paste your key to use the coach.');
        });
        this.#refreshUi();
    }

    #refreshUi() {
        const has = !!this.#key;
        const locked = !has && !!loadLocked();
        $('#coach-unlock-row').prop('hidden', !locked);
        if (has || locked) $('#coach-pin-row').prop('hidden', true);
        $('#coach-key-row').prop('hidden', has || locked);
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

    // The bubble shows ONE short page (about 3 to 4 lines) at a time. While the coach speaks it
    // follows the voice; otherwise it shows the newest page. The arrows let you browse.
    #showReply(text) {
        const pages = this.#pages = pageSentences(splitSentences(text), window.innerWidth <= 655 ? 78 : 130, this.#fitsBubble());
        const bubble = $('#coach-stage-bubble');
        if (!pages.length) { this.#setText(bubble, text || '…'); $('#coach-pager').prop('hidden', true); $('#coach-stage').removeClass('paged'); return; }
        let i;
        if (this.#manualPage != null) i = Math.min(this.#manualPage, pages.length - 1);
        else if (this.#following) {
            const s = Math.max(this.#spoken - 1, 0);
            i = pages.findIndex(p => p.first <= s && s <= p.last);
            if (i < 0) i = pages.length - 1;
        } else i = pages.length - 1;
        this.#setText(bubble, pages[i].text);
        const many = pages.length > 1;
        $('#coach-stage').toggleClass('paged', many);
        $('#coach-pager').prop('hidden', !many);
        $('#coach-pageno').text(`${i + 1}/${pages.length}`).data('i', i);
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
        // three lines, or as many as the layout gives the bubble (--bubble-lines: four in the Game Review layout)
        const lines = parseInt(cs.getPropertyValue('--bubble-lines'), 10) || 3;
        return t => { probe.textContent = t; return probe.scrollHeight <= line * lines + 2; };
    }

    #page(delta) {
        const cur = Number($('#coach-pageno').data('i')) || 0;
        this.#manualPage = Math.max(0, Math.min(this.#pages.length - 1, cur + delta));
        this.#showReply(this.#replyText);
    }

    #clearStageText() {
        $('#coach-stage-text').text(''); $('#coach-stage-bubble').removeClass('thinking');
        $('#coach-pager').prop('hidden', true); $('#coach-stage').removeClass('paged');
        this.#replyText = ''; this.#pages = [];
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
        this.#speaker.cancel();
        this.#chessUI.commands.stopPlay();
        if (this.#analyzer) this.#analyzer.stop();
        if (this.#listening) this.#listener.abort();
        this.#listening = false;
        this.#busy = false;
        $('#coach-mic').removeClass('active');
    }

    // Conversation mode: tap the mic once and the coach keeps listening after every answer
    // (it waits until it has finished speaking, so it never hears itself). Tap again to end it.
    // It also ends by itself after 3 minutes without hearing anything.
    #toggleMic() {
        this.#speaker.unlock();   // a tap: lets the phone play the natural voice later
        if (this.#converse) { this.#endConverse(); this.#status('Conversation ended. Tap the mic to talk again.'); return; }
        this.#converse = true;
        this.#startFails = 0;
        this.#converseSince = Date.now();
        $('#coach-mic').addClass('live');
        // barge-in: stop speaking / stop an in-flight reply
        this.#speaker.cancel();
        if (this.#abort) { this.#abort.abort(); this.#abort = null; this.#busy = false; }
        this.#startListening();
    }

    #endConverse() {
        this.#converse = false;
        this.#utterance.cancel();
        clearTimeout(this.#resumeTimer);
        $('#coach-mic').removeClass('live active');
        if (this.#listening) this.#listener.abort();
    }

    #startListening() {
        if (!this.#converse || this.#listening) return;
        this.#listening = true;
        $('#coach-mic').addClass('active');
        this.#status('Listening…');
        this.#heard = false;
        this.#micLog.add(`mic start (coachTalking=${this.#coachTalking()})`);
        let lastLogged = '';
        this.#listener.start({
            continuous: true,
            onInterim: t => {
                if (t) { this.#converseSince = Date.now(); this.#heard = true; this.#startFails = 0; }
                if (t && t !== lastLogged) { lastLogged = t; this.#micLog.add(`heard interim [${this.#spokeRecently() ? (this.#echoNow(t) ? 'echo' : 'REAL') : 'idle'}]: ${t}`); }
                // the person talks over the coach: stop the coach as soon as real words are heard
                if (t && this.#spokeRecently() && !this.#echoNow(t)) { this.#interrupt(); this.#utterance.touch(); }
                else if (t && !this.#spokeRecently()) this.#utterance.touch();
                else if (!this.#coachTalking()) this.#status('Listening…');
            },
            onResult: t => {
                this.#converseSince = Date.now();
                this.#heard = true;
                this.#micLog.add(`heard final [${this.#spokeRecently() ? (this.#echoNow(t) ? 'echo' : 'REAL') : 'idle'}]: ${t}`);
                if (this.#echoNow(t)) return;   // the coach hearing itself
                this.#interrupt();
                this.#utterance.add(t);   // sent to the coach after a pause, as one question
            },
            onError: m => {
                this.#micLog.add(`mic error: ${m}`);
                if (/blocked|No microphone|not available|Could not start/.test(m)) {
                    // on a phone the first try right after the last session ended can fail for a moment
                    // (transcripts 2026-12-17T2116, T2128): give up only after three failures in a row
                    this.#startFails++;
                    this.#status(m, true);
                    if (this.#startFails >= 3) { this.#micLog.add('mic: giving up after 3 failed starts'); this.#endConverse(); }
                    else this.#micLog.add(`mic: start failed (${this.#startFails}/3), trying again`);
                }
                else if (!/didn't hear/.test(m)) this.#status(m, true);
            },
            onEnd: () => { this.#micLog.add('mic end'); this.#listening = false; $('#coach-mic').removeClass('active'); this.#emptyRuns = this.#heard ? 0 : this.#emptyRuns + 1; this.#resumeListening(); },
        });
    }

    #bargeIn() { return true; }   // talking over the coach is always on

    // true while the coach is answering or speaking, and for 2.5 s after (its voice still echoing in the room)
    #coachTalking() {
        const sy = this.#speaker.synth;
        return this.#busy || !!(sy && (sy.speaking || sy.pending)) || Date.now() - (this.#speaker.lastEnd || 0) < 4000;
    }

    /** Everything the coach has said or is saying, as spoken (for telling its echo from you). */
    #echoReference() {
        const cutoff = Date.now() - 90000;
        this.#spokenHistory = this.#spokenHistory.filter(h => h.at > cutoff);
        return `${this.#spokenHistory.map(h => h.text).join(' ')} ${this.#spokenText} ${this.#replyText}`;
    }

    /** Is this heard text the coach's own voice? Strict while it talks, gentle in the seconds after. */
    #echoNow(t) {
        const ref = this.#echoReference();
        if (this.#coachTalking()) {
            const now = Date.now();
            // the coach finished more than 1.5 s ago and is not answering: a one-word reply of the person's own
            // ("sure", "yes") is real; only words that are all the coach's own still count as echo
            const idle = !this.#busy && !(this.#speaker.talking) && now - (this.#speaker.lastEnd || 0) > 1500;
            if (isEcho(t, ref, idle ? 1 : 2)) {
                if (userTail(t, ref)) return false;   // the person's words glued behind the coach's own
                this.#lastEcho = { text: t, at: now };
                return true;
            }
            // a short garbled re-hearing of an echo line a moment ago is still the coach's own voice
            return now - this.#lastEcho.at < 1500 && isEchoFragment(t, this.#lastEcho.text);
        }
        return this.#spokeRecently() && isEchoLoose(t, ref) && !userTail(t, ref);
    }

    /** The coach is talking now, or spoke within the last 20 s (the recogniser reports echo late). */
    #spokeRecently() { return this.#coachTalking() || Date.now() - (this.#speaker.lastEnd || 0) < 20000; }

    /** Stop the coach (speech and any reply still arriving) so the person can speak. */
    #interrupt() {
        if (!this.#coachTalking()) return;
        this.#chessUI.commands.stopPlay();
        // log only when something is really being stopped (the 4 s tail after speech made this line repeat dozens of times)
        if (this.#busy || this.#speaker.talking || this.#abort) this.#micLog.add('INTERRUPT: stopping the coach');
        this.#speaker.cancel();
        if (this.#abort) { this.#abort.abort(); this.#abort = null; }
        this.#busy = false;
    }

    /** Listen again once the coach is idle and silent. */
    #resumeListening() {
        clearTimeout(this.#resumeTimer);
        if (!this.#converse) return;
        if (Date.now() - this.#converseSince > 180000) {
            this.#endConverse();
            this.#status('Stopped listening after a quiet while. Tap the mic to continue.');
            return;
        }
        const speaking = () => this.#speaker.synth && (this.#speaker.synth.speaking || this.#speaker.synth.pending);
        this.#resumeTimer = setTimeout(() => {
            if (!this.#converse || this.#listening) return;
            if ((this.#busy || speaking()) && !this.#bargeIn()) this.#resumeListening();
            else this.#startListening();
        }, restartDelay(this.#emptyRuns));   // back off while nothing is heard: fewer beeps
    }

    #sendTyped() {
        this.#speaker.unlock();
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
    #sentences = [];         // sentences of the current reply, as spoken
    #sentenceStarted = [];   // when each began (the board follows them during a `play` line)

    /** Ties a `play` line to the voice: the board shows each move as the coach begins the sentence naming it. */
    #playSync = steps => {
        if (!this.#speaker.supported || !this.#sentences.length) return null;
        const at = planPlaySync(this.#sentences, steps);
        if (!at) return null;
        const wait = (idx, cancelled) => new Promise(res => {
            const t0 = Date.now();
            const tick = () => {
                if (cancelled()) return res(false);
                if (this.#sentenceStarted[idx]) return res(true);
                const sy = this.#speaker.synth;
                const quiet = !(sy && (sy.speaking || sy.pending));
                // the voice stopped (finished, cut off, interrupted) before reaching it: carry on at a fixed pace
                if ((quiet && Date.now() - t0 > 800 && Date.now() - (this.#speaker.lastEnd || 0) > 1500) || Date.now() - t0 > 60000) return res(false);
                setTimeout(tick, 80);
            };
            tick();
        });
        return { at, wait };
    };

    /** Which engine analyses the game, as one line (also shown on the page). */
    #engineName() {
        const sm = this.#chessUI.settingsMenu;
        return engineLabel({ engineType: sm.getSettingValue('engineType') || 'stockfish-17-lite', online: sm.getSettingValue('onlineEngine') !== false, isolated: typeof crossOriginIsolated === 'undefined' || crossOriginIsolated });
    }

    #getAnalyzer() {
        return this.#analyzer ||= new Analyzer(() => this.#chessUI.settingsMenu.getSettingValue('engineType') || 'stockfish-17-lite');
    }

    async #runTool(call, round) {
        const fail = text => ({ type: 'tool_result', tool_use_id: call.id, content: text, is_error: true });
        if (call.name === 'save_note') {
            const r = await this.#memory.save(call.input?.note);
            if (!r.ok) { this.#bubble('note', `Could not save note: ${r.error}`); return fail(r.error); }
            this.#bubble('note', `📝 Saved note: ${r.note}`);
            this.#memStatus(this.#memSummary());
            return { type: 'tool_result', tool_use_id: call.id, content: 'Saved.' };
        }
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
                return { type: 'tool_result', tool_use_id: call.id, content: formatOpeningResult(openingBook(sans)) };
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
                return { type: 'tool_result', tool_use_id: call.id, content: formatFactsResult(r, classical) };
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
            if (over) return { type: 'tool_result', tool_use_id: call.id, content: over };
            this.#getAnalyzer();
            const lines = await this.#analyzer.evaluate(r.fen, r.depth);
            return { type: 'tool_result', tool_use_id: call.id, content: formatToolResult({ ...r, lines }) };
        } catch (e) {
            if (e && e.name === 'AbortError') throw e;
            return fail('The engine could not evaluate that position right now.');
        }
    }

    /** Asks the coach to summarise its difficulties, then stores summary + transcript in the private notes repo. */
    // Saves the whole conversation exactly as it happened (no summary, no model call).
    /** Guided microphone test (button "Mic test"): finds out what the phone's microphone really does. */
    async #micTest() {
        if (!this.#listener.supported) return this.#status('Speech recognition is not available in this browser.', true);
        if (!this.#speaker.supported) return this.#status('Speech output is not available in this browser.', true);
        this.#endConverse(); this.#cancelAll();
        $('#coach-mictest').prop('disabled', true);
        try {
            const { findings } = await runMicTest({
                newListener: () => new Listener(),
                speaker: this.#speaker,
                say: t => this.#status(t),
                wait: ms => new Promise(r => setTimeout(r, ms)),
                log: m => this.#micLog.add(m),
            });
            this.#status(`Mic test done. ${findings.join(' ')} Tap Save transcript to send these results.`);
        } catch (e) {
            this.#status(`Mic test failed: ${e && e.message}`, true);
        } finally { $('#coach-mictest').prop('disabled', false); }
    }

    async #sendReport() {
        if (!this.#memory.connected) {
            // Open the notebook section and put the cursor in the token box so the person can paste it right away
            const det = document.querySelector('details.coach-memory'); if (det) det.open = true;
            $('#coach-token-row').prop('hidden', false);
            setTimeout(() => $('#coach-token').trigger('focus'), 50);
            return this.#status('Connect the notebook first: paste the GitHub token in the box that just opened (Options, Coach notebook), then tap Use token.', true);
        }
        if (!this.#transcript.some(e => e.role === 'coach') && !this.#micLog.size) return this.#status('Nothing to save yet. Talk to the coach first.', true);
        this.#status('Saving the transcript…');
        const game = (() => { try { const g = this.#chessUI.game; return g ? `${g.white?.name || '?'} vs ${g.black?.name || '?'}, ${g.result || ''}` : ''; } catch { return ''; } })();
        const r = await this.#memory.saveReport(reportFileName(), scrubSecrets(transcriptMarkdown(this.#transcript, { game, pgn: (() => { try { return this.#chessUI.game?.pgn || ''; } catch { return ''; } })(), version: `page last updated ${document.lastModified}`, engine: this.#engineName(), micLog: this.#micLog.text() })));
        this.#status(r.ok ? `Transcript saved (${r.path}). Claude Code can read it from the notes repository.` : r.error, !r.ok);
    }

    async ask(question) {
        if (!this.#key) return this.#status('Enter your key first.', true);
        // typed or heard: a key never becomes a question, a bubble or part of a saved transcript
        if (findSecret(question)) return this.#status('That looked like a key, so I sent nothing.', true);
        if (this.#busy) return this.#status('Still answering. Tap Stop first.', true);
        const md = this.#dossierMarkdown();
        if (!md) return this.#status('Analyse a game first.', true);

        this.#busy = true;
        this.#speaker.cancel();
        this.#voiceNote = '';
        this.#bubble('user', question);
        this.#transcript.push({ role: 'person', text: question });
        const ctx = this.#boardCtx();
        const extra = [this.#boardReport, this.#engineText()].filter(Boolean).join('\n');
        this.#boardReport = '';
        const turnStart = [userMessage(question, ctx, extra)];
        let msgs = [...stripThinking(trimHistory(this.#messages, 10)), ...turnStart];
        const bubble = this.#bubble('coach', '…');
        const ac = this.#abort = new AbortController();
        const speakOn = () => this.#speaker.supported; // replies are always spoken
        const filter = new SpokenTextFilter();
        if (this.#spokenText) this.#spokenHistory.push({ at: Date.now(), text: this.#spokenText });
        this.#following = speakOn(); this.#spokenText = ''; this.#spoken = 0; this.#manualPage = null; this.#replyText = '';
        let issued = 0;
        this.#sentences = []; this.#sentenceStarted = [];
        this.#chessUI.commands.stopPlay();
        let cut = false;
        const held = [];   // sentences past the limit; the one that names a board move is said at the end
        const speakNow = sentence => {
            this.#spokenText += ' ' + sentence; const idx = issued++; this.#sentences.push(sentence);
            this.#speaker.speak(sentence, () => { this.#sentenceStarted[idx] = Date.now(); this.#spoken = idx + 1; if (this.#manualPage == null) this.#showReply(this.#replyText); });
        };
        const say = sentence => {
            // stop the voice where the bubble stops (the reply limit), so it never reads on past it
            if (cut || !speakable(issued, splitReply(shown).text)) { cut = true; held.push(sentence); return; }
            speakNow(sentence);
        };
        let shown = '';
        const usage = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
        this.#status('Thinking…');

        try {
            for (let round = 0; ; round++) {
                const body = buildRequestBody({ dossierMarkdown: md, messages: msgs, tools: TOOLS, memoryText: this.#memory.text, memoryConnected: this.#memory.connected });
                const res = await streamMessage({
                    apiKey: this.#key, body, signal: ac.signal,
                    onText: d => {
                        shown += d;
                        this.#replyText = splitReply(shown).text || '…'; this.#showReply(this.#replyText === '…' ? '' : this.#replyText);
                        if (speakOn()) filter.push(d).forEach(say);
                    },
                });
                for (const k of Object.keys(usage)) usage[k] += res.usage[k] || 0;
                if (res.text) { shown += ' '; if (speakOn()) filter.push(' ').forEach(say); }  // a reply with no viewer block ends its last sentence here; it must be spoken too
                const assistantMsg = { role: 'assistant', content: res.content.length ? res.content : [{ type: 'text', text: '(no reply)' }] };

                if (res.stopReason === 'tool_use') {
                    const calls = res.content.filter(b => b.type === 'tool_use');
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

                if (speakOn()) filter.flush().forEach(say);
                if (res.stopReason === 'refusal') {
                    this.#replyText = 'The model declined to answer that. Try rephrasing.'; this.#showReply(this.#replyText);
                    this.#transcript.push({ role: 'coach', text: '(the model declined to answer)' });
                    this.#status('Declined.', true);
                } else {
                    const { text, commands, full } = splitReply(shown);
                    // the bubble may keep one more sentence once the board block is known: say that one too.
                    // held[k] is sentence issued + k of the whole reply (the voice counts sentences the same way)
                    if (speakOn() && held.length) {
                        const norm = s => s.replace(/\s+/g, ' ').trim();
                        const shownNow = new Set(splitSentences(text).map(norm)), every = splitSentences(full).map(norm), base = issued;
                        held.forEach((s, k) => { if (shownNow.has(every[base + k])) speakNow(s); });
                    }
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
                    this.#status(`Tokens: ${usage.input} in, ${usage.cacheRead} cached, ${usage.output} out.${note}${this.#voiceNote ? ' ' + this.#voiceNote : ''}`, !!this.#voiceNote);
                }
                break;
            }
        } catch (e) {
            if (e && e.name === 'AbortError') {
                const part = splitReply(shown).text;
                if (part) this.#transcript.push({ role: 'coach', text: part + ' (stopped)' });
            }
            else { this.#replyText = 'Could not get an answer.'; this.#showReply(this.#replyText); this.#status(e.message || 'Something went wrong.', true); }
        } finally {
            if (this.#abort === ac || this.#abort === null) { this.#busy = false; this.#abort = null; }
            this.#resumeListening();
        }
    }
}
