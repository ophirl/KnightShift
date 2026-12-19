// Shows a line of moves the way Chess.com does (owner's screen recording of a Chess.com sequence,
// 2026-12-19: "That's how I want my sequences to be presented"): each move first shows as an arrow,
// then the piece slides along it, its from and to squares stay tinted, a checked king's square turns
// red, and the reply follows about a second later. Back and Forward (dock, keys, the move strip) step
// through the line while it is on the board; Back from the line's start, or "Back to game", returns
// to the game.

import { Chess } from '../../libs/chess.js';

/** Default pause between moves when no voice is tied to the line (ms). */
export const LINE_PACE = 1200;
/** How long the arrow shows before the piece slides (ms). */
export const ARROW_LEAD = 450;
/** How long a piece takes to slide (s). Chess.com's is about a quarter of a second. */
export const SLIDE = 0.22;

const LINE_MARKS = ['line-check', 'line-mate'];

/** "e7e8q" or { from, to, promotion } or "Nf3" → a move chess.js accepts. */
function asMove(m) {
    if (typeof m !== 'string') return { from: m.from, to: m.to, promotion: m.promotion };
    if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) return { from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] };
    return m;
}

/** The king of the side to move, when it is in check: its square, else null. */
function checkedKing(chess) {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const rows = chess.board();
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        const p = rows[r][f];
        if (p && p.type === 'k' && p.color === turn) return 'abcdefgh'[f] + (8 - r);
    }
    return null;
}

/**
 * Checks every move of a line from startFen and returns one step per move:
 * { from, to, san, promotion, before, fen, move, white, moveNo, check, mate, king }.
 * Throws on the first move that is not legal.
 */
export function buildSteps(startFen, moves) {
    const chess = new Chess(startFen);
    return moves.map(m => {
        const before = chess.fen();
        let mv = null;
        try { mv = chess.move(asMove(m)); } catch (e) { mv = null; }
        if (!mv) throw new Error(`"${typeof m === 'string' ? m : m.from + m.to}" is not a legal move here`);
        const king = checkedKing(chess);
        return {
            from: mv.from, to: mv.to, san: mv.san, promotion: mv.promotion, before, fen: chess.fen(), move: mv,
            castle: /^O-O/.test(mv.san), white: mv.color === 'w', moveNo: Number(before.split(' ')[5]) || 1,
            check: !!king, mate: chess.isCheckmate(), king,
        };
    });
}

/** "12. Nf3" for White, "12… Nf3" for Black; `short` drops the number of a Black move that follows White's. */
export function stepLabel(step, short = false) {
    if (step.white) return `${step.moveNo}. ${step.san}`;
    return short ? step.san : `${step.moveNo}… ${step.san}`;
}

/** The banner's words for step `at` (-1 is the line's start) of a line of `n` moves. */
export function lineCaption(kind, at, steps) {
    const name = kind === 'better' ? 'Best line' : 'Line';
    if (at < 0) return `${name} · start`;
    const s = steps[at];
    if (s.mate) return `${name} · checkmate`;
    return `${name} · ${at + 1} of ${steps.length}`;
}

/** Where Back/Forward go from `at`: a step index, -1 for the start, or 'exit' (back to the game) / null (stay). */
export function stepTarget(at, n, dir) {
    if (dir < 0) return at < 0 ? 'exit' : at - 1;
    return at < n - 1 ? at + 1 : null;
}

export class LinePlayer {
    constructor(runner) {
        this.runner = runner;
        this.line = null;     // { startFen, steps, kind, at }
        this.token = 0;
    }

    get board() { return this.runner.ui.board; }
    get active() { return !!this.line; }

    bind() {
        // Capture phase: while a line is shown, the dock's Back/Forward and the arrow keys step through it
        // instead of moving through the game (the game's own handlers never see these presses).
        document.addEventListener('click', e => {
            if (!this.line) return;
            const btn = e.target && e.target.closest && e.target.closest('#backward, #forward, #autoplay');
            if (!btn) return;
            e.stopImmediatePropagation();
            e.preventDefault();
            if (btn.id === 'autoplay') return this.replay();
            this.step(btn.id === 'forward' ? 1 : -1);
        }, true);
        document.addEventListener('keydown', e => {
            if (!this.line || e.ctrlKey || e.metaKey || e.altKey) return;
            const t = e.target;
            if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.stopImmediatePropagation();
            e.preventDefault();
            this.step(e.key === 'ArrowRight' ? 1 : -1);
        }, true);
        document.addEventListener('wheel', e => {
            if (!this.line || !e.target.closest || !e.target.closest('#chessboard')) return;
            e.stopImmediatePropagation();
            e.preventDefault();
            this.step(e.deltaY > 0 ? 1 : -1);
        }, { capture: true, passive: false });
    }

    /**
     * Puts a line on the board at its start. With `auto`, plays it through: by itself at LINE_PACE,
     * or each move as the coach's voice reaches it (`sync` = { at, wait } from the coach).
     */
    start(startFen, steps, { kind = 'coach', auto = true, sync = null } = {}) {
        this.stop();
        this.runner.ui.moveNavigator?.stopAutoplay?.();
        this.line = { startFen, steps, kind, at: -1 };
        // already on the board (the coach's "show before" just put it there): keep its arrows until the first move
        const same = (a, b) => String(a).split(' ').slice(0, 4).join(' ') === String(b).split(' ').slice(0, 4).join(' ');
        if (same(this.board.chess?.fen?.(), startFen)) { this.runner.shownFen = startFen; this.runner.onLineChange?.(this.line); }
        else this._jump(-1);
        if (auto) this._autoplay(0, sync);
    }

    /** Stops the playback; the line stays on the board. */
    stop() { this.token++; }

    /** Leaves the line (the caller puts the game back on the board). */
    end() {
        this.stop();
        if (!this.line) return;
        this.line = null;
        this._unmark();
        this.runner.onLineChange?.(null);
    }

    /** Plays from the next move on, or from the start when at the end. */
    replay() {
        if (!this.line) return;
        const { steps, at } = this.line;
        if (at >= steps.length - 1) { this._jump(-1); return this._autoplay(0, null); }
        this._autoplay(at + 1, null);
    }

    step(dir) {
        if (!this.line) return;
        this.stop();
        const to = stepTarget(this.line.at, this.line.steps.length, dir);
        if (to === 'exit') return this.runner.resyncIfDetached();
        if (to == null) return;
        this.goTo(to, true);
    }

    /** Shows step i (-1 = the start). Next or previous step slides the piece; anything else jumps. */
    goTo(i, animate = true) {
        const L = this.line;
        if (!L || i === L.at || i < -1 || i >= L.steps.length) return;
        if (animate && i === L.at + 1) this._slide(L.steps[i], false);
        else if (animate && i === L.at - 1) this._slide(L.steps[L.at], true);
        else return this._jump(i);
        L.at = i;
        this._after();
    }

    /** Taps on the move strip's chips: stop the playback and go there. */
    select(i) { this.stop(); this.goTo(i, true); }

    _jump(i) {
        const L = this.line;
        L.at = i;
        this.board.fen(i < 0 ? L.startFen : L.steps[i].fen);
        this._after();
    }

    _slide(step, back) {
        const b = this.board;
        const keep = b.settings.pieceAnimationDuration;
        // people who ask their phone for less motion get the move without the slide
        const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        b.settings.pieceAnimationDuration = still ? 0 : SLIDE;
        try {
            if (back) b.unmove(true, step.move, step.before);
            else b.move({ from: step.from, to: step.to }, true, undefined, step.before, false, step.promotion || null);
        } finally {
            b.settings.pieceAnimationDuration = keep;
        }
    }

    _after() {
        const L = this.line;
        this.runner.shownFen = L.at < 0 ? L.startFen : L.steps[L.at].fen;
        this._mark();
        this.runner.onLineChange?.(L);
    }

    _square(sq) {
        const b = this.board;
        return b.getSquare(b.algebraicToIndex(sq, b.flipped));
    }

    _unmark() {
        const b = this.board;
        document.querySelectorAll(`#squares-${b.id} .square`).forEach(s => s.classList.remove(...LINE_MARKS));
    }

    /** From/to tint of the step just shown (Best badge on a better line's first move), red king in check. */
    _mark() {
        const L = this.line, b = this.board;
        this._unmark();
        b.clearBoardElements();
        b.clearBoardHighlights();
        if (L.at < 0) return;
        const s = L.steps[L.at];
        const from = this._square(s.from), to = this._square(s.to);
        if (!from || !to) return;
        if (L.kind === 'better' && L.at === 0) b.addClassification('perfect', from, to);
        else {
            from.classList.add('just-moved', 'move-origin');
            to.classList.add('just-moved', 'move-dest');
        }
        if (s.king) this._square(s.king)?.classList.add(s.mate ? 'line-mate' : 'line-check', 'line-check');
    }

    _autoplay(from, sync) {
        this.stop();
        const token = this.token;
        const L = this.line;
        const gone = () => token !== this.token || this.line !== L;
        const wait = ms => new Promise(r => setTimeout(r, ms));
        (async () => {
            let last = 0;
            for (let i = from; i < L.steps.length; i++) {
                if (sync) {
                    await sync.wait(sync.at[i], gone);
                    if (gone()) return;
                    if (i > from) await wait(Math.max(0, 900 - (Date.now() - last)));   // never faster than about one move a second
                } else {
                    await wait(i === from ? 500 : (this.runner.playDelay ?? LINE_PACE) - ARROW_LEAD);
                }
                if (gone()) return;
                if (L.at !== i - 1) this._jump(i - 1);
                // the move shows as an arrow first, then the piece slides along it
                const s = L.steps[i];
                this.board.clearBoardElements();
                this.runner._drawArrows([{ from: s.from, to: s.to }]);
                await wait(ARROW_LEAD);
                if (gone()) return;
                last = Date.now();
                this.goTo(i, true);
            }
        })();
    }
}
