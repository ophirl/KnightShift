import { moveAt } from '../../utils/startPosition.js';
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

    /**
     * The Report's path of key moments, one step per brilliant move, mistake or blunder, in game
     * order (Rooster Club design): which move, who played it and a mark (!!, ?, ??).
     * @returns {{index:number, moveNo:number, side:'white'|'black', san:string, type:string, mark:string, name:string}[]}
     */
    static path(moveTree) {
        const marks = { brilliant: '!!', mistake: '?', blunder: '??' };
        const names = { brilliant: 'Brilliant', mistake: 'Mistake', blunder: 'Blunder' };
        if (!moveTree?.mainline) return [];
        const out = [];
        moveTree.mainline.forEach((n, i) => {
            if (!i || !n.classification || !KEY_TYPES.includes(n.classification)) return;
            const at = n.move?.before ? moveAt(n.move.before) : { number: Math.ceil(i / 2), white: i % 2 === 1 };
            out.push({
                index: i,
                moveNo: at.number,
                side: at.white ? 'white' : 'black',
                san: n.san || '',
                type: n.classification,
                mark: marks[n.classification],
                name: names[n.classification],
            });
        });
        return out;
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

        // Every key moment as a step on a path: a tap jumps straight to that move
        const ol = document.createElement('ol');
        ol.className = 'key-path';
        ol.setAttribute('aria-label', 'Key moments in this game');
        for (const step of KeyMoments.path(moveTree)) {
            const li = document.createElement('li');
            const item = document.createElement('button');
            item.type = 'button';
            item.className = `key-path-item ${step.type}`;
            item.dataset.index = String(step.index);
            const who = step.side === 'white' ? 'White' : 'Black';
            item.setAttribute('aria-label', `${step.name}: move ${step.moveNo}, ${who} played ${step.san}`);
            const node = document.createElement('span');
            node.className = 'key-path-node';
            node.textContent = step.mark;
            const text = document.createElement('span');
            text.className = 'key-path-text';
            const title = document.createElement('span');
            title.className = 'key-path-title';
            title.textContent = `${step.moveNo}${step.side === 'white' ? '.' : '...'} ${step.san}`;
            const sub = document.createElement('span');
            sub.className = 'key-path-sub';
            sub.textContent = `${step.name} by ${who}`;
            text.append(title, sub);
            item.append(node, text);
            li.appendChild(item);
            ol.appendChild(li);
        }
        box.appendChild(ol);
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
