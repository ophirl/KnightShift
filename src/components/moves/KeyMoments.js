import { Classification } from "../../classification/MoveClassifier.js";

// Move types worth jumping to. Reads the classification already stored on each node.
const KEY_TYPES = [Classification.BRILLIANT.type, Classification.MISTAKE.type, Classification.BLUNDER.type];

export class KeyMoments {
    /** Mainline nodes classified as brilliant, mistake or blunder, in game order. */
    static list(moveTree) {
        if (!moveTree?.mainline) return [];
        return moveTree.mainline.filter(n => n.classification && KEY_TYPES.includes(n.classification));
    }

    /** The next key moment after the current position, wrapping to the first one. */
    static next(moveTree) {
        const all = KeyMoments.list(moveTree);
        if (!all.length) return null;
        const cur = moveTree.getNodeIndex(moveTree.currentNode);
        return all.find(n => moveTree.getNodeIndex(n) > cur) || all[0];
    }

    /** Label of the Summary tab's button. */
    static summaryLabel(count) {
        return count === 1 ? 'Go to the key moment' : `Next key moment (${count} in this game)`;
    }

    /** The Summary tab's own button (always shown there, also on phones); a note when there are none. */
    static renderSummary(container, moveTree) {
        const box = document.querySelector(container);
        if (!box) return;
        box.replaceChildren();
        const count = KeyMoments.list(moveTree).length;
        if (!count) {
            const p = document.createElement('p');
            p.className = 'summary-key-none';
            p.textContent = 'No mistakes, blunders or brilliant moves in this game.';
            box.appendChild(p);
            return;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'key-moments-btn summary-key-btn';
        b.setAttribute('aria-label', `Jump to the next mistake, blunder or brilliant move (${count} in this game)`);
        b.textContent = KeyMoments.summaryLabel(count);
        box.appendChild(b);
    }

    /** Adds the button to a container; nothing is added if the game has no key moments. */
    static appendButton($container, moveTree) {
        const count = KeyMoments.list(moveTree).length;
        if (!count) return;
        $("<button>").addClass("key-moments-btn").attr({ type: "button", "aria-label": `Jump to next key moment (${count} in this game)` })
            .text(`Key moments (${count}) →`)
            .appendTo($container);
    }
}
