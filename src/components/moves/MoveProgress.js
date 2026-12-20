/**
 * "Move 10 of 17" counter in the header and the short move strip under the move card.
 */
import { stepLabel } from '../../commands/LinePlayer.js';
import { Classification } from '../../classification/MoveClassifier.js';

/** Move kinds whose icon shows beside the move in the strip (Chess.com marks these; the current move always shows its own). */
export const STRIP_ICON_KINDS = ['brilliant', 'great', 'theory', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/** The Game Review layout (phones) shows the strip as plain text with more moves; the classic one shows 4 chips. */
function stripWindow(at, length) {
    const wide = typeof document !== 'undefined' && document.body?.classList.contains('gr');
    const count = wide ? 9 : 4, before = wide ? 4 : 1;
    return { start: Math.max(0, Math.min(at - before, length - count)), count };
}

/** Sets a strip button's move text (kept in its own span, so an icon before it stays). */
function setStripText(button, text) {
    const span = button.querySelector('.strip-san');
    if (span) span.textContent = text; else button.textContent = text;
}

export class MoveProgress {
    static lineShown = false;
    static last = null;

    static update(moveTree, onSelect) {
        MoveProgress.last = [moveTree, onSelect];
        MoveProgress.watchWidth();
        if (MoveProgress.lineShown) return;   // a line is on the board: the strip shows its moves
        const counter = document.getElementById('move-counter');
        const strip = document.getElementById('move-strip');
        if (!counter || !strip) return;

        const mainline = moveTree?.mainline || [];
        const node = moveTree?.currentNode;
        const hasGame = mainline.length > 1;
        strip.replaceChildren();
        counter.hidden = !hasGame;
        strip.hidden = !hasGame;
        if (!hasGame || !node) return;

        const total = Math.floor(mainline[mainline.length - 1].moveNumber);
        const index = moveTree.getNodeIndex(node);
        if (node.id === 'root') counter.textContent = `Start · ${total} moves`;
        else if (index === -1) counter.textContent = `Variation · move ${Math.floor(node.moveNumber)}`;
        else counter.textContent = `Move ${Math.floor(node.moveNumber)} of ${total}`;

        // In a variation, show the line that leads here; otherwise the game itself
        let line = mainline.slice(1);
        if (index === -1) line = moveTree.getPathToNode(node.id).filter(n => n.id !== 'root');
        const at = line.findIndex(n => n.id === node.id);
        const { start, count } = stripWindow(at, line.length);

        // Arrows at both ends step one move back or forward, like chess.com's review
        const arrow = (label, text, target) => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'move-strip-arrow'; b.textContent = text; b.setAttribute('aria-label', label);
            if (!target) b.disabled = true; else b.addEventListener('click', () => onSelect(target));
            return b;
        };
        const prevNode = at > 0 ? line[at - 1] : (at === 0 ? mainline[0] : null);
        strip.appendChild(arrow('Previous move', '‹', prevNode));
        const mid = document.createElement('div'); mid.className = 'move-strip-moves'; strip.appendChild(mid);

        line.slice(start, start + count).forEach((item, i) => {
            const white = Number.isInteger(item.moveNumber);
            const number = Math.floor(item.moveNumber);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'move-strip-item';
            const kind = String(item.classification || '').toLowerCase();
            const c = kind ? Classification[kind.toUpperCase()] : null;
            if (c && (STRIP_ICON_KINDS.includes(kind) || item.id === node.id)) {
                const img = document.createElement('img');
                img.className = 'strip-icon'; img.src = c.src; img.alt = '';
                button.appendChild(img);
                button.classList.add(`strip-${kind}`);
            }
            const span = document.createElement('span');
            span.className = 'strip-san';
            span.textContent = white ? `${number}. ${item.san}` : (i === 0 ? `${number}… ${item.san}` : item.san);
            button.appendChild(span);
            button.dataset.label = white ? span.textContent : `${number}… ${item.san}`;
            button.setAttribute('aria-label', `${white ? number + '.' : number + '…'} ${item.san}${c ? `, ${kind === 'perfect' ? 'best' : kind === 'theory' ? 'book' : kind}` : ''}`);
            if (item.id === node.id) button.setAttribute('aria-current', 'step');
            button.addEventListener('click', () => onSelect(item));
            mid.appendChild(button);
        });
        MoveProgress.fit(mid);
        strip.appendChild(arrow('Next move', '›', at >= 0 && at < line.length - 1 ? line[at + 1] : (at === -1 ? line[0] : null)));
    }

    /**
     * On a narrow phone four moves can be wider than the strip, and the ends were cut off under the arrows
     * ("…Bxd4", "27. Qx", screen recording 2026-12-18). Drop moves from the end farthest from the current one
     * until the rest fits, and give a Black move that is now first its move number.
     */
    static fit(mid) {
        const avail = mid.clientWidth;
        if (!avail) return;   // not laid out (hidden): leave it
        // the real gap between chips (4px in the Rooster Club layout; it was taken as 2px, so on 360-393px
        // phones the first and last chips were cut off: ". e4", "d(", screenshots 2026-12-19)
        const gap = parseFloat(getComputedStyle(mid).columnGap) || 0;
        const width = () => [...mid.children].reduce((w, k) => w + k.getBoundingClientRect().width, 0) + gap * Math.max(0, mid.children.length - 1);
        // the strip's own overflow too: a chip that grows after it is drawn (its font arriving) is caught
        const over = () => width() > mid.clientWidth + 1 || mid.scrollWidth > mid.clientWidth + 1;
        while (mid.children.length > 1 && over()) {
            const kids = [...mid.children];
            const cur = Math.max(0, kids.findIndex(k => k.hasAttribute('aria-current')));
            (kids.length - 1 - cur >= cur ? kids[kids.length - 1] : kids[0]).remove();
        }
        const first = mid.firstElementChild;
        if (first && first.dataset.label && first.textContent !== first.dataset.label) {
            setStripText(first, first.dataset.label);
            if (mid.children.length > 1 && over()) MoveProgress.fit(mid);
        }
        // look again once the page has settled (fonts, the board's final size)
        if (!mid.dataset.refit) {
            mid.dataset.refit = '1';
            requestAnimationFrame(() => MoveProgress.fit(mid));
            setTimeout(() => mid.isConnected && MoveProgress.fit(mid), 600);
        }
    }

    /**
     * The chips are fitted to the strip's width when drawn; when the strip's width changes (the board
     * was resized), draw them again, so none is cut off at the ends (". e4", "d(": screenshots 2026-12-19).
     */
    static watchWidth() {
        if (MoveProgress.watching || typeof ResizeObserver === 'undefined') return;
        const strip = document.getElementById('move-strip');
        if (!strip) return;
        MoveProgress.watching = true;
        let width = 0, queued = false;
        const again = () => {
            if (queued || !MoveProgress.last) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                if (MoveProgress.lineShown && MoveProgress.lastLine) MoveProgress.renderLine(...MoveProgress.lastLine);
                else MoveProgress.update(...MoveProgress.last);
            });
        };
        // Chips fitted before the move font has loaded are narrower than they end up: fit them again then
        // (the strip's width does not change, so the observer below does not see it)
        if (document.fonts) {
            document.fonts.ready?.then(again);
            document.fonts.addEventListener?.('loadingdone', again);
        }
        new ResizeObserver(entries => {
            const w = Math.round(entries[0].contentRect.width);
            if (!w || w === width) return;
            width = w;
            // also the first time it has a width: chips drawn while the strip was hidden were never fitted
            again();
        }).observe(strip);
    }

    /**
     * While a line is on the board the strip shows the line's moves, like Chess.com's move list during a
     * line: the current one marked, a tap goes there, and the arrows step through the line.
     */
    static renderLine(line, onSelect, onStep) {
        const strip = document.getElementById('move-strip');
        if (!strip) return;
        MoveProgress.lineShown = true;
        MoveProgress.lastLine = [line, onSelect, onStep];
        MoveProgress.watchWidth();
        strip.hidden = false;
        strip.classList.add('is-line');
        strip.setAttribute('aria-label', 'Moves of the line');
        strip.replaceChildren();
        const { steps, at } = line;
        const arrow = (label, text, dir, enabled) => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'move-strip-arrow'; b.textContent = text; b.setAttribute('aria-label', label);
            if (!enabled) b.disabled = true; else b.addEventListener('click', () => onStep(dir));
            return b;
        };
        strip.appendChild(arrow(at < 0 ? 'Back to the game' : 'Previous move of the line', '‹', -1, true));
        const mid = document.createElement('div'); mid.className = 'move-strip-moves'; strip.appendChild(mid);
        const cur = Math.max(0, at);
        const { start, count } = stripWindow(cur, steps.length);
        steps.slice(start, start + count).forEach((step, k) => {
            const i = start + k;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'move-strip-item';
            button.textContent = stepLabel(step, k > 0);
            button.dataset.label = stepLabel(step);
            if (i === at) button.setAttribute('aria-current', 'step');
            button.addEventListener('click', () => onSelect(i));
            mid.appendChild(button);
        });
        MoveProgress.fit(mid);
        strip.appendChild(arrow('Next move of the line', '›', 1, at < steps.length - 1));
    }

    /** The line has gone: the strip shows the game again. */
    static endLine() {
        if (!MoveProgress.lineShown) return;
        MoveProgress.lineShown = false;
        MoveProgress.lastLine = null;
        const strip = document.getElementById('move-strip');
        if (strip) { strip.classList.remove('is-line'); strip.removeAttribute('aria-label'); }
        if (MoveProgress.last) MoveProgress.update(...MoveProgress.last);
    }
}
