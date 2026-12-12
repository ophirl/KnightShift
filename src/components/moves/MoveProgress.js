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
        const start = Math.max(0, Math.min(at - 2, line.length - 5));

        line.slice(start, start + 5).forEach((item, i) => {
            const white = Number.isInteger(item.moveNumber);
            const number = Math.floor(item.moveNumber);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'move-strip-item';
            if (white) button.textContent = `${number}. ${item.san}`;
            else button.textContent = i === 0 ? `${number}… ${item.san}` : item.san;
            if (item.id === node.id) button.setAttribute('aria-current', 'step');
            button.addEventListener('click', () => onSelect(item));
            strip.appendChild(button);
        });
    }
}
