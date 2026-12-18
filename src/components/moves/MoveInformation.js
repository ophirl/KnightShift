import { Chess } from "../../../libs/chess.js";
import { Classification } from "../../classification/MoveClassifier.js";
import { KeyMoments } from "./KeyMoments.js";
import { EvaluationBar } from "../board/EvaluationBar.js";
import { StageHeader } from "./StageHeader.js";

export const IgnoredSuggestionTypes = [
    Classification.BRILLIANT.type,
    Classification.GREAT.type,
    Classification.PERFECT.type,
    Classification.THEORY.type,
    Classification.FORCED.type
];

export class MoveInformation {
    constructor() {}

    /**
     * Converts a UCI string to a SAN string.
     * @param {string} uci - The UCI string to convert.
     * @param {string} fen - The FEN string to use for the conversion.
     * @returns {string} The SAN string.
     */
    static convertUCIToSAN(uci, fen) {
        const tempChess = new Chess(fen);
        const from = uci.substring(0, 2);
        const to = uci.substring(2, 4);
        const promotion = uci.length > 4 ? uci.substring(4, 5) : undefined;
        const moveObj = tempChess.move({ from, to, promotion });
        return moveObj.san;
    }

    /** "10. Nxb5" for White, "10… cxb5" for Black. */
    static numberedSan(node) {
        const dots = Number.isInteger(node.moveNumber) ? '.' : '…';
        return `${Math.floor(node.moveNumber)}${dots} ${node.move.san}`;
    }

    /** The small evaluation bar inside the move card (shown on phones). */
    static appendEvalBar($moveInfo, node) {
        const score = node?.evalScore ?? 0;
        const isMate = node?.evalType === 'mate';
        const whiteAhead = score >= 0 && !node?.mateForBlack;
        const percentage = isMate ? (whiteAhead ? 100 : 0) : EvaluationBar.scoreToPercentage(score);
        const value = (Math.abs(score) / 100).toFixed(1);
        const label = isMate ? `M${Math.abs(score)}` : `${score > 0 ? '+' : score < 0 ? '-' : ''}${value}`;

        const $bar = $("<div>").addClass("card-eval").attr({ role: "img", "aria-label": `Evaluation ${label}` });
        $("<div>").addClass("card-eval-track")
            .append($("<div>").addClass("card-eval-fill").css("width", `${percentage}%`))
            .appendTo($bar);
        $("<span>").addClass("card-eval-label").text(label).appendTo($bar);
        $bar.appendTo($moveInfo);
    }

    /**
     * Updates the move information display.
     * @param {Object} node - The current move node.
     * @param {Object} prevNode - The previous move node.
     */
    static updateMoveInfo(node, prevNode, moveTree = null) {
        const $moveInfo = $(".move-info").empty();
        StageHeader.render(null);
        // Tell the coach the board moved (it clears its last answer when you step on)
        document.dispatchEvent(new CustomEvent('centichess:movechange'));

        // No move selected: no classification text
        if (!node || node.id === 'root' || !node.move) {
            KeyMoments.appendButton($moveInfo, moveTree);
            MoveInformation.appendEvalBar($moveInfo, node);
            return;
        }

        let bestSan = "";
        // Create container for move classification info
        const $moveInfoContainer = $("<div>").addClass("move-classification-info");

        // Add the current move classification if available
        if (node.classification) {
            const $moveInfoLine = $("<div>").addClass("classification-line");

            // Left side - classification and move
            const $moveLeftSide = $("<div>").addClass("move-left-side");

            // Are the icons cached yet?
            const trueClassification = Classification[node.classification.toUpperCase()];
            if (trueClassification?.cachedImg) {
                const originalImg = trueClassification.cachedImg;
                const clone = originalImg.cloneNode(true);
                $moveLeftSide.append(clone);
            } else {
                $("<img>").addClass("move-icon")
                    .attr("src", trueClassification.src)
                    .attr("alt", node.classification)
                    .appendTo($moveLeftSide);
            }

            $("<span>").addClass("move")
                .addClass(trueClassification.class)
                .text(MoveInformation.numberedSan(node) + " " + trueClassification.comment)
                .appendTo($moveLeftSide);

            $moveInfoLine.append($moveLeftSide);

            // Right side - best move alternative
            if (node.evaluatedMove?.lines?.length > 0 && !IgnoredSuggestionTypes.includes(node.classification)) {

                // Get the previous position's best move
                if (prevNode?.evaluatedMove?.lines) {
                    const bestLine = prevNode.evaluatedMove.lines.find(line => line.id === 1);
                    if (bestLine) {
                        // Get best move UCI string - either from uciMove or first element of pv array
                        const bestMoveUci = bestLine.uciMove || (bestLine.pv && bestLine.pv.length > 0 ? bestLine.pv[0] : null);

                        if (bestMoveUci) {
                            const san = MoveInformation.convertUCIToSAN(bestMoveUci, prevNode.fen);
                            bestSan = san;
                            $("<div>").addClass("perfect-move-alternative")
                                .text("Best was " + san)
                                .appendTo($moveInfoLine);
                        }
                    }
                }
            }

            $moveInfoContainer.append($moveInfoLine);
        }

        StageHeader.render(node, bestSan, prevNode);
        // Add the container to the move-info div
        $moveInfo.append($moveInfoContainer);
        KeyMoments.appendButton($moveInfo, moveTree);
        MoveInformation.appendEvalBar($moveInfo, node);
    }
}