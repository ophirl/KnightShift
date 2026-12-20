/**
 * Game Review layout for phones (owner's spec, call of 2026-12-20, from his Chess.com Game Review screenshots).
 *
 * One screen at a time, under one top bar (back arrow, title, settings gear), as in Chess.com's app:
 * - Games: the games list (Chess.com, Lichess, PGN).
 * - Loading: the rooster's bubble with a tip, the board playing through the game in step with the
 *   percentage, and the progress card. No empty graph.
 * - Summary: the rooster, the evaluation graph, both accuracies, move counts, game rating and the
 *   Opening / Tactics / Strategy ratings. It may scroll; Start Review stays pinned at the bottom.
 * - Review: fixed, no scrolling. "Game Review", the rooster's bubble (label, eval badge, short text;
 *   Explain / Best / Retry on a move that was not best), the board edge to edge with the evaluation bar
 *   on its left, the moves as plain text with icons and an arrow at each end, the evaluation graph, and
 *   one row of buttons: back, mic (a stop button while listening), next.
 * - Settings: the settings, the coach's options and the game's actions (flip, copy PGN...).
 * The tab buttons and the five-button dock are gone; the coach's key and PIN boxes open in a card over
 * the review (they used to sit under the board and pushed the bubble off screen), status lines show as
 * a short note above the buttons.
 *
 * Only on phones (PHONE_QUERY). The tab pills and dock stay in the page for tablets and desktops, and
 * everything this layout moves is put back when the screen gets wider. A stored layout choice of
 * "classic" (localStorage centichess.layout) keeps the earlier phone layout.
 */
import { PHONE_QUERY } from './PhoneLayout.js';
import { MoveInformation } from '../moves/MoveInformation.js';

export const LAYOUT_ITEM = 'centichess.layout';
export const SCREENS = ['games', 'loading', 'summary', 'review', 'settings'];
/** Evaluation bar width beside the board (px). */
export const EVAL_W = 12;
/** Gap under each block of the review screen (px). */
export const GAP = 6;
/** The graph's height range on the review screen (px): it takes spare height up to the most. */
export const GRAPH_MIN = 44, GRAPH_MAX = 84;

/** Is the Game Review layout on? Phones only, unless the stored choice is "classic". */
export function gameReviewOn(isPhone, stored) {
    return !!isPhone && stored !== 'classic';
}

/** Which screen a tab belongs to (the old tabs still drive the panels underneath). */
export function screenForTab(tab, analysing) {
    if (tab === 'coach' || !tab) return analysing ? 'loading' : 'review';
    if (tab === 'summary') return 'summary';
    return tab === 'settings' ? 'settings' : 'games';
}

/** Which tab shows a screen. */
export function tabForScreen(screen) {
    return { games: 'games', settings: 'settings', summary: 'summary', review: 'coach', loading: 'coach' }[screen] || 'coach';
}

/** Where the back arrow goes from a screen (null: no back arrow). */
export function backTarget(screen, { hasGame = false, previous = null } = {}) {
    if (screen === 'review') return 'summary';
    if (screen === 'summary' || screen === 'loading') return 'games';
    if (screen === 'settings') return previous && previous !== 'settings' ? previous : (hasGame ? 'review' : 'games');
    if (screen === 'games') return hasGame ? 'review' : null;
    return null;
}

/** The title in the top bar. */
export function titleFor(screen) {
    return { games: 'Games', settings: 'Settings' }[screen] || 'Game Review';
}

/**
 * Sizes on the review screen. All in px. height: the screen height (address bar showing); fixed: the
 * height of everything but the board and the graph (bar, bubble, moves, buttons, gaps). Returns the board
 * size (square, never wider than the screen minus the evaluation bar) and the graph height (spare height,
 * GRAPH_MIN to GRAPH_MAX), plus `tight` when the graph had to go so the board keeps 3/4 of the width.
 */
export function reviewSizes({ width, height, fixed, evalW = EVAL_W, graph = true }) {
    const full = Math.max(0, Math.floor(width - evalW));
    if (!graph) return { board: Math.max(0, Math.min(full, Math.floor(height - fixed))), graph: 0, tight: false };
    const room = height - fixed - GRAPH_MIN - GAP;
    if (room >= full) return { board: full, graph: Math.min(GRAPH_MAX, Math.floor(room - full + GRAPH_MIN)), tight: false };
    if (room >= full * 0.75) return { board: Math.floor(room), graph: GRAPH_MIN, tight: false };
    // too short for the board, the graph and the rest: the graph goes, the board takes its room
    return { board: Math.max(0, Math.min(full, Math.floor(height - fixed))), graph: 0, tight: true };
}

/** The ply to show on the loading board at a progress percentage (0-100) of a game with `plies` moves. */
export function loadingPly(percent, plies) {
    const p = Math.max(0, Math.min(100, Number(percent) || 0));
    return Math.max(0, Math.min(plies, Math.round((p / 100) * plies)));
}

/** "White" or "Black": the side to move in a FEN. */
export function sideToMove(fen) {
    return String(fen || '').split(' ')[1] === 'b' ? 'Black' : 'White';
}

/** Did the person's move on the board find the best move (UCI, e.g. "b1c3" or "e7e8q")? */
export function isBestMove(move, bestUci) {
    if (!move || !bestUci) return false;
    const uci = `${move.from || ''}${move.to || ''}${move.promotion || ''}`.toLowerCase();
    return uci === String(bestUci).toLowerCase();
}

/** Status lines that stay off the screen in this layout (they still reach the saved transcript). */
export function quietStatus(text) {
    return /^\s*Tokens:/i.test(String(text || ''));
}

const ICONS = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H5M11 5l-7 7 7 7"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

export class GameReview {
    static moved = [];
    static on = false;
    static screen = null;
    static previous = null;
    static analysing = false;

    static init(chessUI) {
        if (GameReview.started || typeof document === 'undefined') return;
        GameReview.started = true;
        GameReview.ui = chessUI;
        GameReview.media = window.matchMedia(PHONE_QUERY);
        GameReview.build();
        const apply = () => {
            let stored = null;
            try { stored = localStorage.getItem(LAYOUT_ITEM); } catch { /* private mode */ }
            const want = gameReviewOn(GameReview.media.matches, stored);
            if (want && !GameReview.on) GameReview.activate();
            else if (!want && GameReview.on) GameReview.deactivate();
        };
        GameReview.media.addEventListener?.('change', apply);
        apply();

        document.addEventListener('knightshift:tab', e => {
            if (!GameReview.on || GameReview.switching) return;
            GameReview.show(screenForTab(e.detail?.tab, GameReview.analysing), { fromTab: true });
        });
        document.addEventListener('knightshift:progress', e => GameReview.onProgress(e.detail?.percent));
        document.addEventListener('knightshift:needkey', () => GameReview.openSheet());
        document.addEventListener('knightshift:explain', e => GameReview.explain(e.detail));
        document.addEventListener('knightshift:retry', e => GameReview.startRetry(e.detail));
        document.addEventListener('centichess:movechange', () => GameReview.onMoveChange());
        GameReview.watchAnalysis();
        GameReview.watchCoach();

        const refit = () => GameReview.fit();
        window.addEventListener('resize', refit);
        window.visualViewport?.addEventListener('resize', refit);
        document.fonts?.ready?.then(refit);
        if ('ResizeObserver' in window) {
            const ro = new ResizeObserver(refit);
            ['#coach-stage', '#gr-bar', '.bottom-content'].forEach(sel => { const el = document.querySelector(sel); if (el) ro.observe(el); });
        }
    }

    /** Elements of this layout that are not in index.html. They stay in the page; CSS shows them only in this layout. */
    static build() {
        const bar = document.createElement('header');
        bar.id = 'gr-bar';
        bar.className = 'gr-bar';
        bar.innerHTML = `<button id="gr-back" class="gr-icon-btn" type="button" aria-label="Back">${ICONS.back}</button>`
            + '<h1 id="gr-title" class="gr-title">Game Review</h1>'
            + `<button id="gr-gear" class="gr-icon-btn" type="button" aria-label="Settings">${ICONS.gear}</button>`;
        document.body.prepend(bar);
        bar.querySelector('#gr-back').addEventListener('click', () => GameReview.back());
        bar.querySelector('#gr-gear').addEventListener('click', () => GameReview.go('settings'));

        // Summary: the rooster's greeting above the graph, and Start Review pinned at the bottom
        const summary = document.getElementById('summary-tab');
        if (summary && !document.getElementById('gr-sum-hello')) {
            const hello = document.createElement('div');
            hello.id = 'gr-sum-hello';
            hello.className = 'gr-sum-hello';
            const rooster = document.getElementById('coach-stage-avatar')?.cloneNode(true);
            if (rooster) { rooster.removeAttribute('id'); rooster.setAttribute('aria-hidden', 'true'); rooster.classList.add('gr-sum-rooster'); hello.append(rooster); }
            const text = document.createElement('p');
            text.id = 'gr-sum-text';
            text.className = 'gr-sum-text';
            text.textContent = "Here's how the game went. Tap Start Review and I'll go through it with you, move by move.";
            hello.append(text);
            summary.prepend(hello);
        }
        const start = document.createElement('div');
        start.id = 'gr-start-row';
        start.className = 'gr-start-row';
        start.innerHTML = '<button id="gr-start" type="button" class="gr-start">Start Review</button>';
        document.body.append(start);
        start.querySelector('#gr-start').addEventListener('click', () => GameReview.startReview());

        // The coach's setup card (key, PIN), over the review
        const sheet = document.createElement('div');
        sheet.id = 'gr-sheet';
        sheet.className = 'gr-sheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'false');
        sheet.setAttribute('aria-labelledby', 'gr-sheet-title');
        sheet.hidden = true;
        sheet.innerHTML = '<div class="gr-sheet-head"><h2 id="gr-sheet-title" class="gr-sheet-title">Set up the coach</h2>'
            + `<button id="gr-sheet-close" class="gr-icon-btn" type="button" aria-label="Close">${ICONS.close}</button></div>`
            + '<div id="gr-sheet-body" class="gr-sheet-body"></div>';
        document.body.append(sheet);
        sheet.querySelector('#gr-sheet-close').addEventListener('click', () => GameReview.closeSheet());
        sheet.addEventListener('keydown', e => { if (e.key === 'Escape') GameReview.closeSheet(); });

        // Status lines ("Listening...", errors) as a short note above the buttons
        const toast = document.createElement('div');
        toast.id = 'gr-toast';
        toast.className = 'gr-toast';
        document.body.append(toast);

        // Retry and loading tips are written in the bubble, under the move's label
        const bubble = document.getElementById('coach-stage-bubble');
        if (bubble && !document.getElementById('gr-note')) {
            const note = document.createElement('div');
            note.id = 'gr-note';
            note.className = 'gr-note';
            note.setAttribute('aria-live', 'polite');
            bubble.append(note);
            const tip = document.createElement('div');
            tip.id = 'gr-tip';
            tip.className = 'gr-tip';
            bubble.append(tip);
            // a tap on a bubble with more than one page shows the next page
            bubble.addEventListener('click', e => {
                if (!GameReview.on || e.target.closest('button')) return;
                const stage = document.getElementById('coach-stage');
                if (!stage?.classList.contains('paged')) return;
                const no = document.getElementById('coach-pageno');
                const [i, n] = String(no?.textContent || '').split('/').map(Number);
                if (i && n && i >= n) { for (let k = 1; k < n; k++) document.getElementById('coach-prev')?.click(); }
                else document.getElementById('coach-next')?.click();
            });
        }

        // Settings: the coach's options and the game's actions get cards of their own
        const settings = document.getElementById('settings-tab');
        if (settings && !document.getElementById('gr-coach-card')) {
            const coach = document.createElement('section');
            coach.id = 'gr-coach-card';
            coach.className = 'gr-card';
            coach.innerHTML = '<h2 class="gr-card-title">Coach</h2>';
            const game = document.createElement('section');
            game.id = 'gr-game-card';
            game.className = 'gr-card';
            game.innerHTML = '<h2 class="gr-card-title">This game</h2><div id="gr-game-actions" class="gr-game-actions"></div>';
            settings.append(coach, game);
        }
    }

    /** Moves an element and remembers where it was, so deactivate() can put it back. */
    static relocate(el, parent, before = null) {
        if (!el || !parent || el.parentNode === parent) return;
        GameReview.moved.push({ el, parent: el.parentNode, next: el.nextSibling });
        parent.insertBefore(el, before);
    }

    static activate() {
        GameReview.on = true;
        document.body.classList.add('gr');
        const sheetBody = document.getElementById('gr-sheet-body');
        ['coach-unlock-row', 'coach-key-row', 'coach-pin-row'].forEach(id => GameReview.relocate(document.getElementById(id), sheetBody));
        GameReview.relocate(document.getElementById('coach-status'), document.getElementById('gr-toast'));
        GameReview.relocate(document.querySelector('details.coach-options'), document.getElementById('gr-coach-card'));
        const actions = document.getElementById('gr-game-actions');
        ['flip-board', 'share-fen', 'copy-pgn', 'download-pgn', 'open-dossier'].forEach(id => GameReview.relocate(document.getElementById(id), actions));
        const box = document.querySelector('.chess-box');
        GameReview.relocate(document.getElementById('line-banner'), box);
        const stage = document.getElementById('coach-stage');
        GameReview.relocate(document.getElementById('coach-pager'), stage);
        // the strip and the graph show again with this layout's look
        GameReview.ui?.moveNavigator?.updateProgress?.();
        const tab = document.querySelector('.tab-button.active')?.dataset.tab;
        GameReview.analysing = document.querySelector('.analysis-overlay')?.classList.contains('active') && GameReview.hasMoves();
        GameReview.show(screenForTab(tab, GameReview.analysing));
        GameReview.restage();
    }

    static deactivate() {
        GameReview.on = false;
        GameReview.closeSheet();
        GameReview.endRetry();
        document.body.classList.remove('gr', 'gr-tight', 'gr-retry');
        delete document.body.dataset.screen;
        for (const { el, parent, next } of GameReview.moved.reverse()) {
            if (next && next.parentNode === parent) parent.insertBefore(el, next); else parent.appendChild(el);
        }
        GameReview.moved = [];
        const root = document.documentElement.style;
        root.removeProperty('--gr-board'); root.removeProperty('--gr-graph');
        GameReview.ui?.moveNavigator?.updateProgress?.();
        GameReview.restage();
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }

    /** Draws the bubble's head again for the move on the board, so its label and buttons match the layout. */
    static restage() {
        const tree = GameReview.ui?.moveTree;
        if (!tree?.currentNode) return;
        try { MoveInformation.updateMoveInfo(tree.currentNode, tree.getPreviousMove(), tree); } catch { /* nothing to redraw yet */ }
    }

    static hasMoves() {
        return (GameReview.ui?.moveTree?.mainline?.length || 0) > 1;
    }

    static hasGame() {
        return GameReview.hasMoves() && !!GameReview.ui?.analysis;
    }

    /** Goes to a screen through its tab (the tabs still drive which panel is showing). */
    static go(screen) {
        if (!GameReview.on) return;
        if (screen === 'settings' && GameReview.screen !== 'settings') GameReview.previous = GameReview.screen;
        const tab = tabForScreen(screen);
        const btn = document.querySelector(`.tab-button[data-tab="${tab}"]`);
        GameReview.switching = true;
        try { if (btn && !btn.classList.contains('active')) btn.click(); }
        finally { GameReview.switching = false; }
        GameReview.show(screen);
    }

    static show(screen, { fromTab = false } = {}) {
        if (!GameReview.on || !SCREENS.includes(screen)) return;
        // a game link that is still loading shows the loading screen, whichever tab asked
        if (screen === 'review' && GameReview.analysing) screen = 'loading';
        if (fromTab && screen === 'settings' && GameReview.screen !== 'settings') GameReview.previous = GameReview.screen;
        const changed = GameReview.screen !== screen;
        GameReview.screen = screen;
        document.body.dataset.screen = screen;
        const title = document.getElementById('gr-title');
        if (title) title.textContent = titleFor(screen);
        const back = document.getElementById('gr-back');
        const target = backTarget(screen, { hasGame: GameReview.hasGame(), previous: GameReview.previous });
        if (back) {
            back.hidden = !target;
            back.setAttribute('aria-label', target ? `Back to ${titleFor(target) === 'Game Review' ? (target === 'summary' ? 'the summary' : 'the review') : titleFor(target)}` : 'Back');
        }
        const gear = document.getElementById('gr-gear');
        if (gear) gear.hidden = screen === 'settings';
        if (screen !== 'review') GameReview.closeSheet();
        if (screen !== 'review') GameReview.endRetry();
        if (changed) window.scrollTo({ top: 0, behavior: 'instant' });
        GameReview.fit();
        if (changed) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }

    static back() {
        const target = backTarget(GameReview.screen, { hasGame: GameReview.hasGame(), previous: GameReview.previous });
        if (target) GameReview.go(target);
    }

    static startReview() {
        // Chess.com starts the review at the first move
        GameReview.go('review');
        const nav = GameReview.ui?.moveNavigator;
        if (nav && GameReview.ui.moveTree?.currentNode?.id !== 'root') nav.handleRestart();
    }

    /** "Analyzing Game" starting and ending: the loading screen, then the summary. */
    static watchAnalysis() {
        const overlay = document.querySelector('.analysis-overlay');
        if (!overlay || !('MutationObserver' in window)) return;
        let was = overlay.classList.contains('active');
        const tip = () => {
            const fact = document.querySelector('.analysis-overlay .fun-fact');
            const box = document.getElementById('gr-tip');
            const failed = /could not be analysed/i.test(document.querySelector('.analysis-overlay h2')?.textContent || '');
            const text = failed ? document.querySelector('.analysis-overlay p')?.textContent : fact?.textContent;
            if (box && text && box.textContent !== text) box.textContent = text;
            document.body.classList.toggle('gr-failed', failed);
        };
        new MutationObserver(tip).observe(overlay, { subtree: true, childList: true, characterData: true });
        new MutationObserver(() => {
            const now = overlay.classList.contains('active');
            if (now === was) return;
            was = now;
            if (now && GameReview.hasMoves()) {
                GameReview.analysing = true;
                GameReview.lastPly = -1;
                tip();
                if (GameReview.on) GameReview.go('loading');
            } else if (!now && GameReview.analysing) {
                GameReview.analysing = false;
                // the loading board played the game through: back to the start, as the review begins there
                GameReview.ui?.moveNavigator?.handleRestart?.();
                if (GameReview.on) GameReview.go('summary');
            }
        }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    }

    /** Loading screen: the board shows the game up to the share of it already analysed. */
    static onProgress(percent) {
        if (!GameReview.analysing) return;
        const tree = GameReview.ui?.moveTree;
        const board = GameReview.ui?.board;
        const line = tree?.mainline || [];
        if (!board || line.length < 2) return;
        const ply = loadingPly(percent, line.length - 1);
        if (ply === GameReview.lastPly) return;
        const node = line[ply];
        try {
            if (ply === GameReview.lastPly + 1 && node.move?.before) {
                board.fen(node.move.before);
                board.move(node.move, true, undefined, node.move.before, false, node.move.promotion);
            } else {
                board.fen(node.fen || node.move?.after || undefined);
            }
        } catch { /* the review still works without the preview */ }
        GameReview.lastPly = ply;
    }

    /** The coach's status line shows for a few seconds; the setup card closes once the coach is ready. */
    static watchCoach() {
        const status = document.getElementById('coach-status');
        const toast = document.getElementById('gr-toast');
        if (status && toast && 'MutationObserver' in window) {
            let timer = null;
            new MutationObserver(() => {
                // token counts are for the saved transcript, not a note on the screen
                const text = quietStatus(status.textContent) ? '' : (status.textContent || '').trim();
                clearTimeout(timer);
                toast.classList.toggle('show', !!text);
                toast.classList.toggle('error', status.classList.contains('error'));
                if (text) timer = setTimeout(() => toast.classList.remove('show'), status.classList.contains('error') ? 8000 : 4500);
            }).observe(status, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        }
        const ready = document.getElementById('coach-controls');
        const pin = document.getElementById('coach-pin-row');
        if (ready && pin && 'MutationObserver' in window) {
            const check = () => {
                const sheet = document.getElementById('gr-sheet');
                if (!sheet || sheet.hidden) return;
                if (!ready.hidden && pin.hidden) GameReview.closeSheet();
            };
            const mo = new MutationObserver(check);
            mo.observe(ready, { attributes: true, attributeFilter: ['hidden'] });
            mo.observe(pin, { attributes: true, attributeFilter: ['hidden'] });
        }
    }

    static openSheet() {
        if (!GameReview.on) return;
        if (GameReview.screen !== 'review') GameReview.go('review');
        const sheet = document.getElementById('gr-sheet');
        if (!sheet) return;
        sheet.hidden = false;
        document.body.classList.add('gr-sheet-open');
        const unlockRow = document.getElementById('coach-unlock-row');
        const field = unlockRow && !unlockRow.hidden ? document.getElementById('coach-pin-unlock')
            : !document.getElementById('coach-pin-row')?.hidden ? document.getElementById('coach-pin-new')
            : document.getElementById('coach-key');
        setTimeout(() => field?.focus({ preventScroll: true }), 50);
    }

    static closeSheet() {
        const sheet = document.getElementById('gr-sheet');
        if (!sheet || sheet.hidden) return;
        sheet.hidden = true;
        document.body.classList.remove('gr-sheet-open');
        // a PIN offered and closed without choosing counts as "Not now"
        const pin = document.getElementById('coach-pin-row');
        if (pin && !pin.hidden) document.getElementById('coach-pin-skip')?.click();
        if (sheet.contains(document.activeElement)) document.getElementById('dock-mic')?.focus({ preventScroll: true });
    }

    /** Explain: the coach explains the move on the board (sets the coach up first when it has no key). */
    static explain(d) {
        const ready = document.getElementById('coach-controls');
        if (!ready || ready.hidden) { GameReview.openSheet(); return; }
        const kind = String(d?.kind || '').toLowerCase();
        const what = { inaccuracy: 'an inaccuracy', mistake: 'a mistake', miss: 'a miss', blunder: 'a blunder' }[kind] || 'not the best move';
        const q = `Explain why ${d?.san} was ${what}${d?.bestSan ? ` and why ${d.bestSan} was better` : ''}.`;
        const box = window.jQuery ? window.jQuery('#coach-text') : null;
        if (!box?.length) return;
        box.val(q);
        box.trigger(window.jQuery.Event('keydown', { key: 'Enter' }));
    }

    /** Retry: back to the position before the move; the person tries to find the best move on the board. */
    static startRetry(d) {
        const ui = GameReview.ui;
        const tree = ui?.moveTree;
        if (!ui || !tree || !d?.best) return;
        const prev = d.prevId ? tree.nodeMap.get(d.prevId) : null;
        GameReview.retry = { prevId: d.prevId || 'root', best: d.best, bestSan: d.bestSan, side: sideToMove(d.fen) };
        GameReview.retryNavigating = true;
        try {
            if (!prev || prev.id === 'root') ui.moveNavigator.handleRestart(); else ui.moveNavigator.handleTreeNodeClick(prev);
        } finally { GameReview.retryNavigating = false; }
        document.body.classList.add('gr-retry');
        GameReview.note(`Your turn: find a better move for ${GameReview.retry.side}.`);
        if (!GameReview.retryBound && ui.board?.on) {
            GameReview.retryBound = true;
            // runs before the move is added to the game tree, so look a moment later
            ui.board.on('usermove', mv => setTimeout(() => GameReview.onRetryMove(mv), 0));
        }
    }

    static onRetryMove(mv) {
        const r = GameReview.retry;
        if (!r) return;
        if (isBestMove(mv, r.best)) {
            GameReview.retry = null;
            document.body.classList.remove('gr-retry');
            // the note stays while this move is on the board (its label arrives a moment later, once analysed)
            GameReview.noteOn = GameReview.ui?.moveTree?.currentNode?.id || null;
            GameReview.note(`Correct! ${r.bestSan || 'That'} is the best move here.`, 'good');
            return;
        }
        GameReview.note('Not quite. Try again.', 'bad');
        setTimeout(() => {
            if (GameReview.retry !== r) return;
            const ui = GameReview.ui;
            const prev = ui.moveTree.nodeMap.get(r.prevId);
            GameReview.retryNavigating = true;
            try { if (!prev || prev.id === 'root') ui.moveNavigator.handleRestart(); else ui.moveNavigator.handleTreeNodeClick(prev); }
            finally { GameReview.retryNavigating = false; }
            GameReview.note(`Your turn: find a better move for ${r.side}.`);
        }, 1100);
    }

    static onMoveChange() {
        const r = GameReview.retry;
        if (GameReview.retryNavigating) return;
        if (r) {
            const cur = GameReview.ui?.moveTree?.currentNode;
            // the person's own try is a new move from the retry position: keep the retry going
            if (cur && (cur.id === r.prevId || cur.parentId === r.prevId)) return;
            GameReview.endRetry();
        } else if (document.getElementById('gr-note')?.textContent) {
            const cur = GameReview.ui?.moveTree?.currentNode?.id;
            if (!GameReview.noteOn || cur !== GameReview.noteOn) { GameReview.noteOn = null; GameReview.note(''); }
        }
        GameReview.fitLater();
    }

    static endRetry() {
        GameReview.retry = null;
        document.body.classList.remove('gr-retry');
        GameReview.note('');
    }

    static note(text, kind = '') {
        const el = document.getElementById('gr-note');
        if (!el) return;
        el.textContent = text;
        el.className = `gr-note${kind ? ` ${kind}` : ''}`;
    }

    static fitLater() {
        if (GameReview.fitQueued) return;
        GameReview.fitQueued = true;
        requestAnimationFrame(() => { GameReview.fitQueued = false; GameReview.fit(); });
    }

    /** The screen height with the address bar showing (it must not change while scrolling or typing). */
    static stableHeight() {
        let probe = GameReview.probe;
        if (!probe && document.body) {
            probe = GameReview.probe = document.createElement('div');
            probe.setAttribute('aria-hidden', 'true');
            probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none;';
            document.body.appendChild(probe);
        }
        const svh = probe ? probe.getBoundingClientRect().height : 0;
        return svh > 0 ? svh : window.innerHeight;
    }

    /** Review and loading screens: the board as big as the rest of the fixed screen allows. */
    static fit() {
        if (!GameReview.on) return;
        const root = document.documentElement.style;
        const screen = GameReview.screen;
        if (screen !== 'review' && screen !== 'loading') return;
        const h = el => (el && el.offsetParent !== null ? el.getBoundingClientRect().height : 0);
        const bar = h(document.getElementById('gr-bar'));
        const stage = h(document.getElementById('coach-stage'));
        let fixed = bar + stage + GAP;
        let graph = false;
        if (screen === 'review') {
            const strip = document.getElementById('move-strip');
            fixed += (strip && !strip.hidden ? 44 : 0) + GAP;
            const dock = document.querySelector('.bottom-content');
            fixed += (dock ? dock.getBoundingClientRect().height || 72 : 72) + GAP;
            graph = GameReview.hasGame();
        } else {
            fixed += h(document.querySelector('.analysis-overlay .analysis-content')) || 96;
            fixed += GAP * 2;
        }
        const sizes = reviewSizes({ width: window.innerWidth, height: GameReview.stableHeight(), fixed, graph });
        document.body.classList.toggle('gr-tight', sizes.tight || !graph);
        const board = `${sizes.board}px`, g = `${sizes.graph}px`;
        let changed = false;
        if (root.getPropertyValue('--gr-board') !== board) { root.setProperty('--gr-board', board); changed = true; }
        if (root.getPropertyValue('--gr-graph') !== g) { root.setProperty('--gr-graph', g); changed = true; }
        if (changed) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
}

