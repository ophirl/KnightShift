/**
 * Rooster Club layout (Dec 2026): what the phone screen needs beyond CSS.
 * - A big "Ask the coach" button in the middle of the bottom dock. It opens the question field just above
 *   the dock (and is a red stop square while the coach answers); without a key it goes to the key field.
 * - The evaluation graph sits under the board on the Review (coach) tab, like Chess.com's Game Review,
 *   and goes back to the top of the Report (summary) tab there. One canvas, moved between the two.
 * - Empty clocks ("--:--" when the game has no clock times) are hidden instead of shown.
 * - The engine line ("which engine is analysing") moves from the page header to the Settings tab.
 * - While the board shows a line or position that is not the game (the coach's "show me" lines), a
 *   banner over the top player bar says so, with "Back to game" (the owner asked "did he actually
 *   play it in the game?" in the coach reports of Dec 19). It covers the player bar, so nothing moves.
 * - body[data-tab] names the open tab, for the CSS.
 * Wider screens keep their layout: only the graph's place and the clocks apply there.
 */
import { PHONE_QUERY } from './PhoneLayout.js';

export function isEmptyClock(text) {
    const t = String(text || '').trim();
    return !t || /^-+:-+$/.test(t);
}

/** Where the graph belongs: only on the Report tab. It used to sit under the board on the phone's Review
 *  tab; the owner had that box removed (2026-12-22) so the board keeps the whole screen. */
export function graphHomeFor(tab, isPhone) {
    return 'report';
}

export class RoosterClub {
    static init() {
        if (RoosterClub.started || typeof document === 'undefined') return;
        RoosterClub.started = true;
        RoosterClub.media = window.matchMedia(PHONE_QUERY);
        RoosterClub.addDockAsk();
        RoosterClub.watchClocks();
        RoosterClub.addLineBanner();
        RoosterClub.moveCoachExtras();
        // the Best line button hangs below the bubble: once the bubble has scrolled up out of sight, the button goes too
        const syncBubbleAway = () => {
            const main = document.querySelector('.coach-stage-main');
            document.body.classList.toggle('bubble-away', !!main && main.getBoundingClientRect().bottom < 24);
        };
        window.addEventListener('scroll', syncBubbleAway, { passive: true });
        window.addEventListener('resize', syncBubbleAway);
        RoosterClub.media.addEventListener?.('change', () => RoosterClub.moveCoachExtras());
        document.addEventListener('knightshift:tab', e => RoosterClub.setTab(e.detail?.tab));
        RoosterClub.media.addEventListener?.('change', () => RoosterClub.setTab(RoosterClub.tab));
        // The engine line is added to .header by Coach after start-up
        RoosterClub.placeBadge();
        const header = document.querySelector('.header');
        if (!document.getElementById('engine-badge') && header && 'MutationObserver' in window) {
            const badgeObs = new MutationObserver(() => {
                if (document.getElementById('engine-badge')) {
                    RoosterClub.placeBadge();
                    badgeObs.disconnect();
                }
            });
            badgeObs.observe(header, { childList: true });
        }
    }

    /**
     * Phones: under the board the Review tab keeps only "Save transcript". The coach notebook
     * (transcript token) moves to the Settings tab (same element, so its handlers keep working). Owner 2026-12-22: "only the save transcript under the evaluation".
     */
    static moveCoachExtras() {
        if (!RoosterClub.media?.matches) return;
        const settings = document.getElementById('settings-tab');
        if (!settings) return;
        let box = document.getElementById('settings-coach-extras');
        if (!box) {
            box = document.createElement('div');
            box.id = 'settings-coach-extras';
            box.className = 'settings-coach-extras';
            const h = document.createElement('h3');
            h.className = 'settings-group-title';
            h.textContent = 'Coach options';
            box.appendChild(h);
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'coach-extras-toggle';
            toggle.textContent = 'Transcript token ›';
            toggle.setAttribute('aria-expanded', 'false');
            toggle.addEventListener('click', () => {
                const open = box.classList.toggle('open');
                toggle.setAttribute('aria-expanded', String(open));
                const memory = box.querySelector('.coach-memory');   // a closed one is hidden by style.css
                if (memory) memory.open = open;
            });
            box.appendChild(toggle);
            settings.appendChild(box);
        }
        // Save transcript: a child of <body>, so no tab wrapper (contain / overflow) can move it with the scroll
        const save = document.getElementById('coach-report');
        if (save && !document.getElementById('save-dock')) {
            const dock = document.createElement('div');
            dock.id = 'save-dock';
            document.body.appendChild(dock);
            dock.appendChild(save);
            // when the button shows or hides, the board is fitted again (PhoneLayout listens to resize)
            new ResizeObserver(() => window.dispatchEvent(new Event('resize'))).observe(dock);
        }
        const memory = document.querySelector('.coach-memory');
        if (memory && memory.parentNode !== box) box.appendChild(memory);
    }

    static setTab(tab) {
        RoosterClub.tab = tab || 'coach';
        document.body.dataset.tab = RoosterClub.tab;
        RoosterClub.closeAsk?.();
        RoosterClub.placeGraph();
        RoosterClub.placeBadge();
        RoosterClub.placeEvalBar();
    }

    /**
     * Phones: the evaluation bar lies flat under the board, where the key field was, and shows once the
     * key is in (owner 2026-12-24). Wide screens keep it upright beside the board.
     */
    static placeEvalBar() {
        const bar = document.querySelector('.eval-bar-container');
        const plate = document.querySelector('.nameplate.bottom');
        const box = document.querySelector('.chess-box');
        if (!bar || !plate || !box) return;
        const under = !!RoosterClub.media?.matches;
        if (under && bar.previousElementSibling !== plate) plate.after(bar);
        else if (!under && bar.parentNode !== box) box.prepend(bar);
        bar.classList.toggle('under-board', under);
    }

    static placeGraph() {
        const graph = document.querySelector('.game-graph');
        if (!graph) return;
        const before = graph.parentElement;
        const head = document.querySelector('#summary-tab .eval-card-head');
        const tab = document.getElementById('summary-tab');
        if (graph.parentElement !== tab && tab) {
            if (head) head.after(graph); else tab.prepend(graph);
        }
        graph.classList.remove('on-board');
        // The graph sizes its canvas on a resize: tell it the place changed
        if (graph.parentElement !== before) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }

    static placeBadge() {
        const badge = document.getElementById('engine-badge');
        if (!badge) return;
        const phone = RoosterClub.media?.matches;
        const settings = document.getElementById('settings-tab');
        const header = document.querySelector('.header');
        if (phone && settings && badge.parentElement !== settings) settings.prepend(badge);
        else if (!phone && header && badge.parentElement !== header) header.appendChild(badge);
    }

    /**
     * Phones: the way to ask the coach. The question field and its Send button (the coach's own elements,
     * so their handlers keep working) sit in a bar that opens above the dock on a tap, and above the
     * keyboard while that is up. Closed, it takes no room, so the board keeps its size. Wide screens
     * keep the field in the coach panel.
     */
    static addDockAsk() {
        const controls = document.querySelector('.bottom-content .controls');
        const coach = document.getElementById('coach-controls');
        const field = document.getElementById('coach-text');
        const send = document.getElementById('coach-send');
        if (!controls || !coach || !field || !send || document.getElementById('dock-ask')) return;
        const ask = document.createElement('button');
        ask.id = 'dock-ask';
        ask.type = 'button';
        const ASK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H11l-5 4v-4H4z"/></svg>';
        const STOP_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="2.5"/></svg>';
        const back = document.getElementById('backward');
        if (back) back.after(ask); else controls.appendChild(ask);

        // a child of <body>, so no tab wrapper (contain / overflow) can move or clip it
        const bar = document.createElement('div');
        bar.id = 'ask-bar';
        bar.hidden = true;
        document.body.appendChild(bar);
        const place = () => {
            RoosterClub.closeAsk();
            if (RoosterClub.media.matches) bar.append(field, send);
            else coach.prepend(field, send);
        };

        // Android and iPhone draw the keyboard over the page: lift the bar by what the keyboard covers
        const vv = window.visualViewport;
        const lift = () => {
            const covered = vv ? window.innerHeight - vv.height - vv.offsetTop : 0;
            bar.style.bottom = !bar.hidden && covered > 100 ? `${Math.round(covered) + 8}px` : '';
        };
        vv?.addEventListener('resize', lift);
        vv?.addEventListener('scroll', lift);

        const setOpen = open => {
            bar.hidden = !open;
            ask.setAttribute('aria-expanded', String(open));
            if (open) field.focus({ preventScroll: true }); else if (bar.contains(document.activeElement)) document.activeElement.blur();
            lift();
        };
        RoosterClub.closeAsk = () => setOpen(false);

        ask.addEventListener('click', () => {
            if (coach.classList.contains('busy')) { document.getElementById('coach-stop')?.click(); return; }
            if (!bar.hidden) { setOpen(false); return; }
            if (RoosterClub.tab !== 'coach') document.querySelector('.tab-button[data-tab="coach"]')?.click();
            if (!coach.hidden) { setOpen(true); return; }
            // No key yet: go to the key field
            const key = document.getElementById('coach-key');
            if (key) {
                key.scrollIntoView({ block: 'center', behavior: 'smooth' });
                setTimeout(() => key.focus({ preventScroll: true }), 300);
            }
        });
        bar.addEventListener('keydown', e => { if (e.key === 'Escape') { setOpen(false); ask.focus(); } });

        const mirror = () => {
            const busy = coach.classList.contains('busy');
            if (busy || coach.hidden) setOpen(false);   // the question is on its way, or the key was forgotten
            ask.classList.toggle('live', busy);
            const want = busy ? 'stop' : 'ask';
            if (ask.dataset.icon !== want) { ask.dataset.icon = want; ask.innerHTML = busy ? STOP_SVG : ASK_SVG; }
            ask.setAttribute('aria-label', busy ? 'Stop the coach' : coach.hidden ? 'Set up the coach' : 'Ask the coach');
        };
        place();
        mirror();
        RoosterClub.media.addEventListener?.('change', place);
        new MutationObserver(mirror).observe(coach, { attributes: true, attributeFilter: ['class', 'hidden'] });
    }

    static addLineBanner() {
        const plate = document.querySelector('.nameplate.top');
        const back = document.getElementById('cmd-back');
        if (!plate || !back || document.getElementById('line-banner')) return;
        const banner = document.createElement('div');
        banner.id = 'line-banner';
        banner.className = 'line-banner';
        banner.setAttribute('role', 'status');
        banner.hidden = true;
        const text = document.createElement('span');
        text.className = 'line-banner-text';
        text.textContent = 'Showing a line, not the game';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Back to game';
        btn.addEventListener('click', () => back.click());
        banner.append(text, btn);
        plate.appendChild(banner);
        const sync = () => { banner.hidden = back.hidden; };
        sync();
        if ('MutationObserver' in window) new MutationObserver(sync).observe(back, { attributes: true, attributeFilter: ['hidden'] });
    }

    static watchClocks() {
        document.querySelectorAll('.clock').forEach(clock => {
            const time = clock.querySelector('.clock-time');
            if (!time) return;
            const update = () => clock.classList.toggle('is-empty', isEmptyClock(time.textContent));
            update();
            if ('MutationObserver' in window) new MutationObserver(update).observe(time, { childList: true, characterData: true, subtree: true });
        });
    }
}
