/**
 * Phone layout for After Hours rule 1, "the board is always there":
 * - On the Coach tab the whole board fits above the move buttons, also on small phones
 *   (before, a 360x640 phone had the move buttons over the board's bottom rows).
 * - Summary, Games and Settings pull their panel up: the board shrinks to a thumbnail at the top
 *   instead of scrolling away, so tapping a tab shows that tab at once. Tapping the thumbnail goes
 *   back to the Coach tab and the full board.
 * - On a tablet held upright (656-1280px wide) the board shrinks just enough for the tab buttons
 *   (Coach, Summary, Games, Settings) to show above the fixed move buttons; before, the move
 *   buttons covered them until the page was scrolled.
 * - On a desktop (wider than 1280px) the board shrinks when the window is too short for it and
 *   the player bar under it; before, a 1440x900 laptop showed the board's bottom rank cut off.
 * Sideways tablets and other screens up to 1280px wide are left alone.
 */

export const PHONE_QUERY = '(max-width: 655px)';
export const TABLET_QUERY = '(min-width: 656px) and (max-width: 1280px) and (orientation: portrait)';
export const DESKTOP_QUERY = '(min-width: 1281px)';

/** The board's normal size (--board-scale in style.css) and the smallest a tablet fit may make it. */
export const TABLET_MAX_SCALE = 80;
export const TABLET_MIN_SCALE = 50;

/** Smallest full board as a share of the screen width: below this a scrolled board reads better. */
export const MIN_BOARD_SHARE = 0.6;
/** A board this share of the width or more keeps the move chips and graph in view under it. */
export const GOOD_BOARD_SHARE = 0.72;
/** Screen height (px) the coach's box needs under a stuck board; with less the board scrolls as before. */
export const STICK_ROOM = 140;

/**
 * Largest board (px) that fits between its top edge and the fixed bars at the bottom, keeping the
 * player bar under it in view. Never smaller than MIN_BOARD_SHARE of the screen width.
 * @param {{viewportHeight:number, viewportWidth:number, boardTop:number, below:number, bottomBars:number, gap?:number}} m
 */
export function boardFit({ viewportHeight, viewportWidth, boardTop, below, bottomBars, gap = 6 }) {
    const room = Math.floor(viewportHeight - bottomBars - boardTop - below - gap);
    return Math.max(Math.round(viewportWidth * MIN_BOARD_SHARE), room);
}

/**
 * --board-scale (percent of the smaller screen side) for an upright tablet, so the board, the
 * player bar and the tab buttons under it all sit above the fixed move buttons.
 * @param {{viewportHeight:number, viewportWidth:number, boardTop:number, after:number, bottomBars:number, gap?:number}} m
 *   after: from the board's bottom edge to the tab buttons' bottom edge (does not change with the board's size)
 */
export function tabletScale({ viewportHeight, viewportWidth, boardTop, after, bottomBars, gap = 8 }) {
    const vmin = Math.min(viewportWidth, viewportHeight);
    if (!vmin) return TABLET_MAX_SCALE;
    const room = viewportHeight - bottomBars - boardTop - after - gap;
    const scale = Math.floor((room * 100) / vmin);
    return Math.min(TABLET_MAX_SCALE, Math.max(TABLET_MIN_SCALE, scale));
}

/** The panel is pulled up (thumbnail board) on every phone tab except the Coach. */
export function panelUpFor(tab, isPhone) {
    return !!isPhone && !!tab && tab !== 'coach';
}

/**
 * Height from the board's bottom edge to the bottom of what should stay in view with it: the board
 * card's edge, the player bar, and on the Rooster Club Review screen the move chips and the
 * evaluation graph too (they keep their room only while the board stays at least MIN_BOARD_SHARE
 * of the screen; past that the page scrolls). Measured, so it does not depend on the board's size.
 */
export function belowBoard(board, plate, upTo = 3) {
    const boardBottom = board.getBoundingClientRect().bottom;
    let lowest = boardBottom;
    const parts = [plate, document.getElementById('move-strip'), document.querySelector('.chess-container > .game-graph')].slice(0, upTo);
    for (const el of parts) {
        if (!el || !el.offsetParent) continue;
        const r = el.getBoundingClientRect();
        if (r.top < boardBottom - 1) continue;
        lowest = Math.max(lowest, r.bottom + (parseFloat(getComputedStyle(el).marginBottom) || 0));
    }
    return Math.max(0, Math.round(lowest - boardBottom));
}

/**
 * The board size can feed back on itself: a bigger board widens the coach's bubble, its text then
 * wraps onto fewer lines, the board moves up and the fit asks for a different size again (owner's
 * screenshots 2026-12-19: the Review screen switched between two sizes every second). `seen` holds
 * the sizes already set for this screen size, newest last. A size that would undo the one just set
 * (A, B, then A again, or a longer round) is a loop: the biggest size in it at which everything fits is
 * kept, and the fit then stays there until the screen size or the tab changes or a different size is needed.
 */
export function settleFit(seen, next) {
    const last = seen[seen.length - 1];
    if (next === last) return { value: next, seen };
    // back to a size set a moment ago (A, B, A or A, B, C, A): a loop
    const at = seen.lastIndexOf(next);
    if (at >= 0) {
        // each size in the round was followed by the size the fit asked for at it: a size fits when the fit
        // asked for at least as much there. Keep the biggest size that fits (else the smallest).
        const round = seen.slice(at);
        const after = [...round.slice(1), next];
        const fitting = round.filter((v, i) => after[i] >= v);
        const value = fitting.length ? Math.max(...fitting) : Math.min(...round);
        const pair = [...new Set(round)];
        return { value, seen: [...seen, value], settled: true, pair };
    }
    return { value: next, seen: [...seen.slice(-5), next] };
}

// heights (px) of the pinned Save transcript button and the flat evaluation bar, used while they are not showing
const SAVE_H = 44;
const EVAL_H = 16;

export class PhoneLayout {
    static init() {
        if (PhoneLayout.started) return;
        PhoneLayout.started = true;
        PhoneLayout.media = window.matchMedia(PHONE_QUERY);
        PhoneLayout.tablet = window.matchMedia(TABLET_QUERY);
        PhoneLayout.desktop = window.matchMedia(DESKTOP_QUERY);

        // The thumbnail is one button: it never starts a piece drag, it brings the board back
        const box = document.querySelector('.chess-box');
        if (box) {
            const block = e => {
                if (!document.body.classList.contains('panel-up')) return;
                e.preventDefault();
                e.stopPropagation();
            };
            ['pointerdown', 'mousedown', 'touchstart'].forEach(t => box.addEventListener(t, block, { capture: true, passive: false }));
            box.addEventListener('click', e => {
                if (!document.body.classList.contains('panel-up')) return;
                block(e);
                document.querySelector('.tab-button[data-tab="coach"]')?.click();
            }, { capture: true });
            box.addEventListener('keydown', e => {
                if (!document.body.classList.contains('panel-up') || (e.key !== 'Enter' && e.key !== ' ')) return;
                block(e);
                document.querySelector('.tab-button[data-tab="coach"]')?.click();
            });
        }

        const refit = () => PhoneLayout.fit();
        window.addEventListener('resize', refit);
        window.visualViewport?.addEventListener('resize', refit);
        PhoneLayout.media.addEventListener?.('change', () => PhoneLayout.setTab(PhoneLayout.tab));
        PhoneLayout.tablet.addEventListener?.('change', refit);
        PhoneLayout.desktop.addEventListener?.('change', refit);
        if ('ResizeObserver' in window) {
            const ro = new ResizeObserver(refit);
            ['#coach-stage', '.header', '.tab-buttons', '.move-strip'].forEach(sel => { const el = document.querySelector(sel); if (el) ro.observe(el); });
        }
        // the fit depends on "analysing or not" (the class on the dock): refit the moment it changes, or the board
        // keeps the size it had during the analysis until something else happens (owner 2026-12-24)
        const dockEl = document.querySelector('.bottom-content');
        if (dockEl && 'MutationObserver' in window) new MutationObserver(refit).observe(dockEl, { attributes: true, attributeFilter: ['class'] });
        PhoneLayout.setTab(document.querySelector('.tab-button.active')?.dataset.tab || 'coach');
    }

    /** Called on every tab change. */
    static setTab(tab) {
        PhoneLayout.tab = tab;
        // The Rooster Club layout moves the graph and the engine line with the tab (RoosterClub.js)
        document.dispatchEvent(new CustomEvent('knightshift:tab', { detail: { tab } }));
        const up = panelUpFor(tab, PhoneLayout.media?.matches);
        const body = document.body;
        const changed = body.classList.contains('panel-up') !== up;
        body.classList.toggle('panel-up', up);
        const box = document.querySelector('.chess-box');
        if (box) {
            if (up) {
                box.setAttribute('role', 'button');
                box.setAttribute('tabindex', '0');
                box.setAttribute('aria-label', 'Show the full board');
            } else {
                box.removeAttribute('role');
                box.removeAttribute('tabindex');
                box.removeAttribute('aria-label');
            }
        }
        PhoneLayout.fit();
        // The board keeps its square size from the last window resize: tell it the size changed
        if (changed) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }

    /**
     * The screen height the board is fitted to. Chrome's address bar hides and shows as you scroll, and
     * the keyboard covers the page; neither may resize the board (owner's screenshots 2026-12-20: the
     * board changed size with the scroll). 100svh is the height with the address bar showing, which
     * stays put; where it is not supported, the smallest height seen at this width is used.
     */
    static stableHeight() {
        let probe = PhoneLayout.probe;
        if (!probe && document.body) {
            probe = PhoneLayout.probe = document.createElement('div');
            probe.setAttribute('aria-hidden', 'true');
            probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none;';
            document.body.appendChild(probe);
        }
        const svh = probe ? probe.getBoundingClientRect().height : 0;
        if (svh > 0) return svh;
        const w = window.innerWidth, h = window.innerHeight;
        if (PhoneLayout.minHeightAt?.w !== w || h < PhoneLayout.minHeightAt.h) PhoneLayout.minHeightAt = { w, h };
        return PhoneLayout.minHeightAt.h;
    }

    /**
     * On the Review screen the board stays in view under the tabs while the page scrolls, as in
     * Chess.com's app (owner's screenshots 2026-12-20: scrolled down to the coach's key box, the board's
     * top was under the tabs). The board area sticks with its top row just under the tabs; what is above
     * it (the coach's bubble, the graph) scrolls away, and what is below it scrolls up behind it.
     */
    static stick(box, nav, screenH, dockH, atBottom = false) {
        const root = document.documentElement;
        const area = box.closest('.chess-container');
        const plate = document.querySelector('.chess-container > .nameplate.top');
        if (!area || !plate || !nav) return;
        const a = area.getBoundingClientRect(), p = plate.getBoundingClientRect();
        const above = p.top - a.top;          // the bubble and graph over the board (the same stuck or not)
        const stuckPart = a.bottom - p.top;   // nameplates, board and move chips
        const tabsBottom = atBottom ? Math.round(parseFloat(getComputedStyle(document.querySelector('.main-panel') || document.body).paddingTop) || 0) : nav.getBoundingClientRect().bottom;
        // only where the coach's box still gets a usable strip of screen under the stuck board
        const on = screenH - tabsBottom - stuckPart - dockH >= STICK_ROOM;
        document.body.classList.toggle('board-stuck', on);
        // anything scrolled or focused into view (the key box, a field with the keyboard up) lands in the
        // strip between the stuck board and the dock, not under either
        PhoneLayout.padScroll(on ? Math.round(tabsBottom + stuckPart + 8) : 0, on ? Math.round(dockH + 8) : 0);
        const value = `${Math.round(tabsBottom - above)}px`;
        if (root.style.getPropertyValue('--stick-top') !== value) root.style.setProperty('--stick-top', value);
    }

    static padScroll(top, bottom) {
        const st = document.documentElement.style;
        const t = top ? `${top}px` : '', bo = bottom ? `${bottom}px` : '';
        if (st.scrollPaddingTop !== t) st.scrollPaddingTop = t;
        if (st.scrollPaddingBottom !== bo) st.scrollPaddingBottom = bo;
    }

    /** Where the board would start with the page at the top (its area may be stuck under the tabs). */
    static staticTop(board) {
        const area = board.closest('.chess-container');
        if (!area) return board.getBoundingClientRect().top + window.scrollY;
        let mark = PhoneLayout.mark;
        if (!mark || !mark.isConnected) {
            mark = PhoneLayout.mark = document.createElement('div');
            mark.className = 'board-area-mark';
            mark.setAttribute('aria-hidden', 'true');
            area.before(mark);
        }
        return mark.getBoundingClientRect().top + window.scrollY + (board.getBoundingClientRect().top - area.getBoundingClientRect().top);
    }

    /** Sets --board-fit (px) for the full board on phones, and --board-scale on upright tablets. */
    static fit() {
        const root = document.documentElement;
        PhoneLayout.fitTablet();
        if (!PhoneLayout.media?.matches || document.body.classList.contains('panel-up')) {
            document.body.classList.remove('board-stuck'); PhoneLayout.padScroll(0, 0);
            root.style.removeProperty('--board-fit');
            return;
        }
        const box = document.querySelector('.chess-box');
        const nav = document.querySelector('.tab-buttons');
        const bar = document.querySelector('.bottom-content');
        const plate = document.querySelector('.nameplate.bottom');
        if (!box || !nav) return;
        // Measured at the top of the page; the bars are fixed, so their height is what counts.
        // The move buttons are hidden while a game is analysed: keep their room anyway.
        const barH = bar && bar.offsetHeight ? bar.offsetHeight : 76;
        // Rooster Club: the tabs sit at the top, so only a tab bar at the bottom takes room down there
        const navAtBottom = nav.getBoundingClientRect().top > window.innerHeight / 2;
        // the pinned Save transcript button (RoosterClub.moveSaveButton) takes room above the dock while it shows
        const saveEl = document.getElementById('save-dock');
        // the flat evaluation bar under the player bar takes room too
        const evalEl = document.querySelector('.eval-bar-container.under-board');
        // Both are reserved whether or not they show right now (Save transcript only shows once the key is in, and
        // while a game is analysed): the board must keep its size when the key goes in (owner 2026-12-24).
        const onReview = PhoneLayout.tab === 'coach';
        const saveH = !onReview ? 0 : (saveEl && getComputedStyle(saveEl).display !== 'none' ? (saveEl.offsetHeight || SAVE_H) + 12 : 0) + (evalEl ? (evalEl.offsetHeight || EVAL_H) + 8 : 0);
        const board = document.getElementById('chessboard') || box;
        const screenH = PhoneLayout.stableHeight();
        // tabs at the bottom (Rooster Club): the board sticks to the top of the screen, above the dock and the tabs
        PhoneLayout.stick(box, nav, screenH, barH + saveH + (navAtBottom ? nav.offsetHeight : 0), navAtBottom);
        // Keep the graph and then the move chips in view too, unless that would shrink the board
        // below GOOD_BOARD_SHARE of the width (small phones): then they come after a short scroll.
        let fitPx = 0;
        for (const upTo of [3, 2, 1]) {
            fitPx = boardFit({
                viewportHeight: screenH,
                viewportWidth: window.innerWidth,
                boardTop: PhoneLayout.staticTop(board),
                below: belowBoard(board, plate, upTo),
                bottomBars: (navAtBottom ? nav.offsetHeight : 0) + barH + saveH,
                gap: 16, // one spacing step above the dock, so the graph's edge never touches it
            });
            if (fitPx >= window.innerWidth * GOOD_BOARD_SHARE) break;
        }
        // one history of sizes per screen size, tab and analysing or not; a loop settles on one size
        const key = `${window.innerWidth}x${screenH}:${PhoneLayout.tab}:${bar?.classList.contains('blur-content') ? 'analysing' : ''}`;
        if (PhoneLayout.fitKey !== key) { PhoneLayout.fitKey = key; PhoneLayout.fitSeen = []; PhoneLayout.fitPair = null; PhoneLayout.fitExtra = 0; }
        // what the real positions showed was still missing (see guardOverlap), taken off the estimate
        fitPx = Math.max(0, fitPx - (PhoneLayout.fitExtra || 0));
        // once settled, either size of the loop keeps the board as it is; any other size is a real change
        if (PhoneLayout.fitPair) {
            if (PhoneLayout.fitPair.includes(fitPx)) return;
            PhoneLayout.fitPair = null;
            PhoneLayout.fitSeen = [];
        }
        const step = settleFit(PhoneLayout.fitSeen, fitPx);
        PhoneLayout.fitSeen = step.seen;
        if (step.settled) PhoneLayout.fitPair = step.pair;
        const value = `${step.value}px`;
        if (root.style.getPropertyValue('--board-fit') !== value) {
            root.style.setProperty('--board-fit', value);
            requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
        } else {
            PhoneLayout.guardOverlap();
        }
    }

    /**
     * Safety net for the estimate in fit(): the pinned Save transcript button must never sit under the
     * player bar below the board (owner screenshots 2026-12-23: its top edge was cut off). With the page at
     * the top, if the real player bar reaches below the button's top, the missing pixels are remembered
     * for this screen size and the board is fitted that much smaller.
     */
    static guardOverlap() {
        const save = document.querySelector('#save-dock button');
        const plate = document.querySelector('.nameplate.bottom');
        const dock = document.getElementById('save-dock');
        if (!save || !plate || !dock || !PhoneLayout.media?.matches || window.scrollY > 1) return;
        if (getComputedStyle(dock).display === 'none' || document.body.classList.contains('panel-up')) return;
        // while a game is analysed the layout is not final (and the dock is hidden): nothing to measure yet
        if (document.querySelector('.bottom-content')?.classList.contains('blur-content')) return;
        const evalEl = document.querySelector('.eval-bar-container.under-board');
        // only the flat bar counts (an unstyled upright bar is as tall as the board)
        const lowest = evalEl && evalEl.offsetHeight && evalEl.offsetHeight <= 40 ? evalEl : plate;
        const deficit = Math.ceil(lowest.getBoundingClientRect().bottom + 8 - save.getBoundingClientRect().top);
        if (deficit > 0 && deficit < 200 && (PhoneLayout.fitExtra || 0) < 200) {
            PhoneLayout.fitExtra = (PhoneLayout.fitExtra || 0) + deficit;
            PhoneLayout.fitSeen = []; PhoneLayout.fitPair = null;
            requestAnimationFrame(() => PhoneLayout.fit());
        }
    }

    /**
     * Upright tablet: shrink --board-scale until the tab buttons clear the fixed move buttons.
     * Desktop: shrink it until the board and the player bar under it fit in the window.
     */
    static fitTablet() {
        const root = document.documentElement;
        const board = document.querySelector('#chessboard');
        const nav = document.querySelector('.tab-buttons');
        const bar = document.querySelector('.bottom-content');
        const plate = document.querySelector('.nameplate.bottom');
        const tablet = PhoneLayout.tablet?.matches;
        const desktop = PhoneLayout.desktop?.matches;
        if ((!tablet && !desktop) || !board || (tablet && !nav)) {
            if (root.style.getPropertyValue('--board-scale')) {
                root.style.removeProperty('--board-scale');
                requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
            }
            return;
        }
        const b = board.getBoundingClientRect();
        // Tablet: down to the tab buttons, above the fixed move bar. Desktop: down to the player bar.
        const endOf = tablet ? nav : (plate && plate.offsetParent ? plate : board);
        const scale = tabletScale({
            viewportHeight: window.visualViewport?.height || window.innerHeight,
            viewportWidth: window.innerWidth,
            boardTop: b.top + window.scrollY,
            after: Math.max(0, endOf.getBoundingClientRect().bottom - b.bottom),
            bottomBars: tablet ? (bar && bar.offsetHeight ? bar.offsetHeight : 76) : 0,
            gap: tablet ? 8 : 12,
        });
        const value = String(scale);
        if (root.style.getPropertyValue('--board-scale') !== value) {
            root.style.setProperty('--board-scale', value);
            requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
        }
    }
}
