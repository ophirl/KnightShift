import { Classification } from "../../classification/MoveClassifier.js";
import { EvaluationBar } from "../board/EvaluationBar.js";

const IGNORED_BEST = ["brilliant", "great", "perfect", "theory", "forced"];

/**
 * The top of the coach's speech bubble, like chess.com's review: the move's icon, its name and
 * verdict, and an evaluation chip. It follows whichever move is on the board.
 */
export class StageHeader {
    static evalLabel(node) {
        const score = node?.evalScore ?? 0;
        if (node?.evalType === "mate") return `M${Math.abs(score)}`;
        const v = (Math.abs(score) / 100).toFixed(2);
        return `${score > 0 ? "+" : score < 0 ? "-" : ""}${v}`;
    }

    /** Show or hide the whole stage depending on whether it has anything to show. */
    static refresh() {
        const head = document.getElementById("coach-stage-head");
        const text = document.getElementById("coach-stage-text");
        const stage = document.getElementById("coach-stage");
        if (!head || !text || !stage) return;
        stage.hidden = !(head.childElementCount || (text.textContent || "").trim());
    }

    static render(node, bestSan = "") {
        const head = document.getElementById("coach-stage-head");
        if (!head) return;
        head.replaceChildren();
        const c = node && node.id !== "root" && node.move && node.classification
            ? Classification[String(node.classification).toUpperCase()] : null;
        if (c) {
            const row = document.createElement("div");
            row.className = "stage-head-row";
            const img = document.createElement("img");
            img.className = "stage-icon"; img.alt = ""; img.src = c.src;
            const title = document.createElement("span");
            title.className = "stage-title";
            const dots = Number.isInteger(node.moveNumber) ? "." : "…";
            const comment = c.comment.replace(/[.!]$/, "");
            // on a phone the long form ("is an inaccuracy") gets cut off, so drop the filler words
            title.textContent = `${node.move.san} ${window.innerWidth <= 655 ? comment.replace(/^(is|was)\s+(an?\s+)?/, "").replace(/\s+move$/, "") : comment}`;
            const chip = document.createElement("span");
            chip.className = "stage-chip";
            chip.textContent = StageHeader.evalLabel(node);
            row.append(img, title, chip);
            head.append(row);
            if (bestSan && !IGNORED_BEST.includes(node.classification)) {
                const best = document.createElement("div");
                best.className = "stage-best";
                best.textContent = `Best was ${bestSan}`;
                head.append(best);
            }
        }
        head.hidden = !head.childElementCount;
        StageHeader.refresh();
    }
}
