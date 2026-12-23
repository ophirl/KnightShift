import { Classification } from "../../classification/MoveClassifier.js";
import { EvaluationBar } from "../board/EvaluationBar.js";

// scores beyond this many centipawns (ten pawns) count as "decided"
const DECIDED = 1000;
const IGNORED_BEST = ["brilliant", "great", "perfect", "theory", "forced"];
// a plain line for moves with no better move to name
const QUIET_NOTE = {
    theory: "A known opening move.",
    perfect: "The top move here.",
    brilliant: "A strong sacrifice.",
    great: "A strong move that was hard to find.",
    forced: "The only legal move."
};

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

    /**
     * What the move did to the evaluation: the position after it minus the position before it, from the
     * side that moved. kind is "loss" (red), "gain" (blue) or "even". null when either score is missing
     * or a mate is involved (the caller then shows the plain score).
     */
    static changeFor(node, prevNode) {
        const a = node?.evalScore;
        // the starting position has no score of its own: call it level
        const b = prevNode?.id === "root" && !Number.isFinite(prevNode.evalScore) ? 0 : prevNode?.evalScore;
        if (!Number.isFinite(a) || !Number.isFinite(b) || node.evalType === "mate" || prevNode?.evalType === "mate") return null;
        const white = Number.isInteger(node.moveNumber);
        // Past about ten pawns a position is decided; the engine's huge numbers there (thousands) are not
        // a real "change" (owner screenshot 2026-12-23: "excellent" with -48.15), so each score counts at most 10.00
        const cap = x => Math.max(-DECIDED, Math.min(DECIDED, x));
        let cp = white ? cap(a) - cap(b) : cap(b) - cap(a);
        // a move the engine calls best cannot have lost anything: the small minus is search noise between two depths
        if (cp < 0 && ["best", "perfect", "great", "brilliant"].includes(node.classification)) cp = 0;
        const v = (Math.abs(cp) / 100).toFixed(2);
        if (Math.abs(cp) < 5) return { text: "0.00", kind: "even", cp };
        return { text: `${cp > 0 ? "+" : "-"}${v}`, kind: cp > 0 ? "gain" : "loss", cp };
    }

    /**
     * The coach and the bubble always show (screenshot 2026-12-18: on first opening the Coach tab they were
     * missing). With nothing to say yet, the stage is "idle" and the bubble shows a short greeting.
     */
    static refresh() {
        const head = document.getElementById("coach-stage-head");
        const text = document.getElementById("coach-stage-text");
        const stage = document.getElementById("coach-stage");
        if (!head || !text || !stage) return;
        stage.hidden = false;
        stage.classList.toggle("idle", !(head.childElementCount || (text.textContent || "").trim()));
    }

    /** The engine's best line from the position before the move (UCI moves, at most 6). */
    static bestLine(prevNode, max = 6) {
        const line = prevNode?.evaluatedMove?.lines?.find(l => l.id === 1);
        const pv = line?.pv?.length ? line.pv : (line?.uciMove ? [line.uciMove] : []);
        return prevNode?.fen ? pv.slice(0, max) : [];
    }

    static render(node, bestSan = "", prevNode = null) {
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
            // the chip shows how much this move lost (red) or gained (blue), not the position's raw score
            const change = StageHeader.changeFor(node, prevNode);
            chip.textContent = change ? change.text : StageHeader.evalLabel(node);
            if (change) { chip.classList.add(change.kind); chip.title = "Change in the evaluation caused by this move"; }
            row.append(img, title, chip);
            const line = bestSan && !IGNORED_BEST.includes(node.classification) ? StageHeader.bestLine(prevNode) : [];
            if (line.length) {
                // like Chess.com's review: the better move and what follows, played out on the board
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "stage-line-btn";
                // "Best" alone on the narrowest phones (360px), where the whole label does not fit beside the chip
                const more = document.createElement("span");
                more.className = "stage-line-more";
                more.textContent = " line";
                btn.append("Best", more);
                btn.setAttribute("aria-label", `Show the best line, starting with ${bestSan}`);
                btn.addEventListener("click", () => document.dispatchEvent(new CustomEvent("knightshift:showline", { detail: { fen: prevNode.fen, moves: line } })));
                row.append(btn);
            }
            head.append(row);
            if (bestSan && !IGNORED_BEST.includes(node.classification)) {
                const best = document.createElement("div");
                best.className = "stage-best";
                best.textContent = `Best was ${bestSan}`;
                head.append(best);
            } else if (QUIET_NOTE[node.classification]) {
                // shown only while the coach is silent, so the bubble never stands half empty
                const note = document.createElement("div");
                note.className = "stage-best";
                note.textContent = QUIET_NOTE[node.classification];
                head.append(note);
            }
        }
        head.hidden = !head.childElementCount;
        StageHeader.renderCaption(head, bestSan && c && !IGNORED_BEST.includes(node.classification) ? bestSan : "");
        StageHeader.refresh();
    }

    /**
     * Under the thumbnail board (Summary, Games and Settings on phones) the coach's bubble is hidden, so
     * the move's name, verdict and change are repeated there in one line, with the better move.
     */
    static renderCaption(head, bestSan) {
        const cap = document.getElementById("thumb-caption");
        if (!cap) return;
        cap.replaceChildren();
        const row = head.querySelector(".stage-head-row");
        if (row) {
            cap.append(row.cloneNode(true));
            if (bestSan) {
                const best = document.createElement("span");
                best.className = "thumb-best";
                best.textContent = `Best was ${bestSan}`;
                cap.append(best);
            }
        }
        cap.hidden = !cap.childElementCount;
    }
}
