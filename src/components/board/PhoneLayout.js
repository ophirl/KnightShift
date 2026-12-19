/**
 * Phone layout for After Hours rule 1, "the board is always there":
 * - On the Coach tab the whole board fits above the move buttons, also on small phones
 *   (before, a 360x640 phone had the move buttons over the board's bottom rows).
 * - Summary, Games and Settings pull their panel up: the board shrinks to a thumbnail at the top
 *   instead of scrolling away, so tapping a tab shows that tab at once. Tapping the thumbnail goes
 *   back to the Coach tab and the full board.
 * Desktop and tablet (wider than 655px) are left alone.
 */

export const PHONE_QUERY = '(max-width: 655px)';

/** Smallest full board as a share of the screen width: below this a scrolled board reads better. */
export const MIN_BOARD_SHARE = 0.6;

/**
 * Largest board (px) that fits between its top edge and the fixed bars at the bottom, keeping the
 * player bar under it in view. Never smaller than MIN_BOARD_SHARE of the screen width.
 * @param {{viewportHeight:number, viewportWidth:number, boardTop:number, below:number, bottomBars:number, gap?:number}} m
 */
export function boardFit({ viewportHeight, viewportWidth, boardTop, below, bottomBars, gap = 6 }) {
    const room = Math.floor(viewportHeight - bottomBars - boardTop - below - gap);
    return Math.max(Math.round(viewportWidth * MIN_BOARD_SHARE), room);
}

/** The panel is pulled up (thumbnail board) on every phone tab except the Coach. */
export function panelUpFor(tab, isPhone) {
    return !!isPhone && !!tab && tab !== 'coach';
}

export class PhoneLayout {
    static init() {
        if (PhoneLayout.started) return;
        PhoneLayout.started = true;
        PhoneLayout.media = window.matchMedia(PHONE_QUERY);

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
        if ('ResizeObserver' in window) {
            const ro = new ResizeObserver(refit);
            ['#coach-stage', '.header', '.tab-buttons'].forEach(sel => { const el = document.querySelector(sel); if (el) ro.observe(el); });
        }
        PhoneLayout.setTab(document.querySelector('.tab-button.active')?.dataset.tab || 'coach');
    }

    /** Called on every tab change. */
    static setTab(tab) {
        PhoneLayout.tab = tab;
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

    /** Sets --board-fit (px) for the full board on phones. */
    static fit() {
        const root = document.documentElement;
        if (!PhoneLayout.media?.matches || document.body.classList.contains('panel-up')) {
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
        const fitPx = boardFit({
            viewportHeight: window.visualViewport?.height || window.innerHeight,
            viewportWidth: window.innerWidth,
            boardTop: box.getBoundingClientRect().top + window.scrollY,
            below: plate && plate.offsetParent ? plate.offsetHeight : 0,
            bottomBars: nav.offsetHeight + barH,
        });
        const value = `${fitPx}px`;
        if (root.style.getPropertyValue('--board-fit') !== value) {
            root.style.setProperty('--board-fit', value);
            requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
        }
    }
}
