/**
 * "Move 10 of 17" counter in the header and the short move strip under the move card.
 */
export class MoveProgress {
    static update(moveTree, onSelect) {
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
        const start = Math.max(0, Math.min(at - 1, line.length - 4));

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

        line.slice(start, start + 4).forEach((item, i) => {
            const white = Number.isInteger(item.moveNumber);
            const number = Math.floor(item.moveNumber);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'move-strip-item';
            if (white) button.textContent = `${number}. ${item.san}`;
            else button.textContent = i === 0 ? `${number}… ${item.san}` : item.san;
            if (item.id === node.id) button.setAttribute('aria-current', 'step');
            button.addEventListener('click', () => onSelect(item));
            mid.appendChild(button);
        });
        strip.appendChild(arrow('Next move', '›', at >= 0 && at < line.length - 1 ? line[at + 1] : (at === -1 ? line[0] : null)));
    }
}
