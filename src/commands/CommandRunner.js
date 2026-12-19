// Applies parsed viewer commands to the running app by calling Centichess's
// own board and move-tree functions (createArrow, highlight, fen, move,
// handleUserMove...). No arrow or highlight drawing is done here.
// The one thing the board has no function for is a "ghost" piece, so that is a
// tiny image layer on top of the board that clears whenever the board clears.

import { Chess } from '../../libs/chess.js';
import { parseCommands } from './parser.js';
import { mentionedMoves } from '../assistant/replyCheck.js';
import { findSpokenLines, moveKey } from '../assistant/spokenLines.js';
import { LinePlayer, buildSteps, lineCaption } from './LinePlayer.js';
import { MoveProgress } from '../components/moves/MoveProgress.js';

const ARROW_COLORS = { red: 'rgba(205, 40, 35, 0.75)', blue: 'rgba(30, 90, 220, 0.75)' };

/** Destination square of a SAN move ("castle" for castling). */
const sanDest = san => {
    if (/^O-O(-O)?/.test(String(san))) return 'castle';
    const m = String(san).replace(/[+#!?]+$/, '').replace(/=[QRBN]$/i, '').match(/([a-h][1-8])$/);
    return m ? m[1] : null;
};

export class CommandRunner {
    constructor(chessUI) {
        this.ui = chessUI;
        this.detached = false;   // true while showing a "show fen" position that is not part of the game
        this.$ghostLayer = null;
        this.lines = new LinePlayer(this);
        const board = chessUI.board;
        board.on('clear', () => this._clearGhosts());
        board.on('orientationchange', () => this._clearGhosts());
    }

    // ---- UI wiring ---------------------------------------------------------

    bindUI() {
        const run = () => this.runFromBox();
        $('#cmd-run').on('click', run);
        $('#cmd-clear').on('click', () => { $('#cmd-input').val(''); this.run('clear'); this.status(''); });
        $('#cmd-back').on('click', () => { this.resyncIfDetached(); this.status('Back at the game position.'); });
        $('#cmd-input').on('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(); });
        this.lines.bind();
        // "Show line" beside "Best was …" in the coach's bubble: the engine's best line from before the move
        document.addEventListener('knightshift:showline', e => {
            const { fen, moves } = e.detail || {};
            if (!fen || !moves?.length) return;
            try { this.playLine(fen, moves, 'better'); } catch (err) { this.status(err.message, true); }
        });
        // Moving through the game while a custom position is showing first returns to the game.
        $('#restart, #backward, #forward, #skip-to-end').on('click', () => this.resyncIfDetached());
    }

    status(text, isError = false) {
        $('#cmd-status').text(text).toggleClass('error', !!isError);
    }

    async runFromBox() {
        await this.run($('#cmd-input').val());
    }

    // ---- main entry --------------------------------------------------------

    /** Parses and applies commands. Returns { applied, errors }. */
    /**
     * Runs a block of board commands. With the coach's spoken text, the board is kept to what is said
     * (the owner's complaint, 2026-12-18: "he shows different things on the board"): a variation stops
     * before the first move the text does not name, and game moves the text names but did not draw are
     * added from the shown position. `lastCommands` holds what was actually run.
     */
    async run(text, spokenText = null) {
        this._stopPlay();
        this._betterFen = null;
        this._lines = [];
        this.lastLines = [];
        const { commands: parsed, errors } = parseCommands(text);
        const named = spokenText == null ? null : new Set(mentionedMoves(spokenText));   // said as a move
        const said = spokenText == null ? null : d => d && (named.has(d) || new RegExp(`\\b${d}\\b`, 'i').test(spokenText));
        const commands = said ? parsed.flatMap(c => {
            // a compare whose moves the text never names is left off the board (live test 2026-12-19:
            // red and blue arrows for 11. Bg5 / 11. Be2 under an answer about 11... Na4 alone)
            if (c.cmd === 'compare') return [c.played, c.better].some(s => s && said(sanDest(s))) ? [c] : [];
            if (c.cmd !== 'variation') return [c];
            const keep = [];
            for (const san of c.moves) { if (!said(sanDest(san))) break; keep.push(san); }
            return keep.length ? [{ ...c, moves: keep, text: `variation ${c.color && c.color !== 'gold' ? c.color + ' ' : ''}${keep.join(' ')}` }] : [];
        }) : parsed;
        // "show before N. move" with a red (played) arrow and at most one more arrow: show the position AFTER the
        // move instead, as the owner asked (transcripts 2026-12-16T1316, 2026-12-18T1107); the arrows stay legal
        commands.forEach((c, i) => {
            if (c.cmd !== 'show' || !c.move?.before) return;
            const next = commands.slice(i + 1).find(x => x.cmd === 'arrows' || x.cmd === 'compare' || x.cmd === 'show' || x.cmd === 'show_fen');
            if (next?.cmd === 'arrows' && next.arrows.length <= 2 && next.arrows.some(a => a.color === 'red')) c.move = { ...c.move, before: false };
            if (next?.cmd === 'compare' && next.better) c.move = { ...c.move, before: false };
        });
        const problems = errors.map(e => `line ${e.line}: ${e.message} ("${e.text}")`);
        let applied = 0;
        for (const c of commands) {
            try {
                await this.apply(c);
                applied++;
            } catch (e) {
                problems.push(`line ${c.line}: ${e.message} ("${c.text}")`);
                // never mark up the wrong position
                if (c.cmd === 'show' || c.cmd === 'show_fen') break;
            }
        }
        const ran = commands.map(c => c.text);
        const vars = commands.filter(c => c.cmd === 'variation');
        if (said && !problems.length && vars.length <= 1 && !commands.some(c => c.cmd === 'play') && !this.detached) {
            // game moves the text names but the block did not draw: add them from the shown position
            const drawn = new Set();
            for (const c of commands) {
                if (c.cmd === 'compare') [c.played, c.better].forEach(s => s && drawn.add(sanDest(s)));
                if (c.cmd === 'show' && c.move && !c.move.before) drawn.add(sanDest(c.move.san));
                if (c.cmd === 'arrows') (c.arrows || []).forEach(a => drawn.add(String(a.to || a.uci?.slice(2, 4) || '').toLowerCase()));
            }
            const main = this.ui.moveTree.mainline, at = main.indexOf(this.ui.moveTree.currentNode);
            const bare = s => String(s).replace(/[+#!?]/g, '');
            // a variation that is the game's own continuation may be extended; any other one is left alone
            const v = vars[0];
            const isGame = !v || (at >= 0 && v.moves.every((s, i) => main[at + 1 + i] && bare(main[at + 1 + i].move.san) === bare(s)));
            if (v) v.moves.forEach(s => drawn.add(sanDest(s)));
            // extend only through game moves said as moves ("rook to d8"), one after another; a square that
            // is only mentioned ("the knight on c6") never pulls in more of the game (live run 2026-12-19)
            let upTo = -1;
            for (let k = (v ? v.moves.length : 0) + 1; isGame && at >= 0 && k <= 6 && at + k < main.length; k++) {
                const d = sanDest(main[at + k].move.san);
                if (!named.has(d) || drawn.has(d)) break;   // a square the block already draws is that move's mention
                upTo = k;
            }
            if (upTo > (v ? v.moves.length : 0)) {
                const sans = main.slice(at + 1, at + 1 + upTo).map(n => n.move.san);
                try {
                    if (v) { this.ui.board.clearBoardElements(); for (const c of commands) if (c.cmd === 'compare' || c.cmd === 'arrows' || c.cmd === 'highlight') await this.apply(c); }
                    this._variation(sans);
                    if (v) ran.splice(ran.indexOf(v.text), 1); else applied++;
                    ran.push(`variation ${sans.join(' ')}`);
                } catch (e) { /* leave the board as it is */ }
            }
        }
        if (said && !problems.length && !commands.some(c => c.cmd === 'play')) {
            // side lines the coach says in words ("after queen takes c5 and pawn takes c5"): find the position
            // each one starts from and draw it; nothing is drawn when a spoken move fits no legal move or fits
            // two readings (spokenLines.js)
            try {
                const drawn = new Set();
                for (const c of commands) {
                    if (c.cmd === 'compare') [c.played, c.better].forEach(s => s && drawn.add(moveKey(s)));
                    if (c.cmd === 'show' && c.move) drawn.add(moveKey(c.move.san));
                    if (c.cmd === 'arrows') (c.arrows || []).forEach(a => drawn.add(String(a.to || a.uci?.slice(2, 4) || '').toLowerCase()));
                }
                for (const l of this._lines) l.sans.forEach(s => drawn.add(moveKey(s)));
                const node = this.detached ? null : this.ui.moveTree.currentNode;
                const main = this.ui.moveTree.mainline, at = node ? main.indexOf(node) : -1;
                const gameTo = k => (at >= 0 && main[at + k]?.move ? main[at + k].move.to : null);
                const starts = [{ fen: this._fen(), via: node?.move ? node.move.to : null, next: gameTo(1) }];
                if (node?.move?.before) starts.push({ fen: node.move.before, via: gameTo(-1), next: node.move.to });
                if (this._betterFen) starts.push({ fen: this._betterFen, via: this._betterTo, next: null });
                for (const l of this._lines) {          // every position along a line already drawn
                    const c = new Chess(l.fen), ms = l.sans.map(s => c.move(s));
                    const c2 = new Chess(l.fen);
                    starts.push({ fen: l.fen, via: null, next: ms[0]?.to });
                    ms.forEach((m, k) => { c2.move(m.san); starts.push({ fen: c2.fen(), via: m.to, next: ms[k + 1]?.to || null }); });
                }
                for (let k = 1; at >= 0 && k <= 6 && at + k < main.length; k++)   // and the next game moves
                    starts.push({ fen: main[at + k].fen, via: gameTo(k), next: gameTo(k + 1) });
                for (const l of findSpokenLines(spokenText, starts, drawn)) {
                    this._drawArrows(l.moves.map(m => ({ from: m.from, to: m.to })));
                    this.lastLines.push({ fen: l.fen, moves: l.moves.map(m => m.from + '-' + m.to) });
                    ran.push(`variation ${l.moves.map(m => m.san).join(' ')}`);
                    applied++;
                }
            } catch (e) { /* the board stays as the block left it */ }
        }
        this.lastCommands = ran.join('\n');
        if (problems.length) {
            this.status(`${applied} applied, ${problems.length} problem(s): ${problems.join(' | ')}`, true);
        } else if (applied) {
            this.status(`${applied} command${applied === 1 ? '' : 's'} applied.`);
        } else {
            this.status('Nothing to do.');
        }
        return { applied, errors: problems };
    }

    async apply(c) {
        switch (c.cmd) {
            // "show" always starts from a clean board, even when the position is already on screen
            case 'show': { const ply = c.move ? this._plyOf(c.move) : c.ply; this.ui.board.clearBoardElements(); return this._show(ply); }
            case 'show_fen': this.ui.board.clearBoardElements(); return this._showFen(c.fen);
            case 'arrows': return this._arrows(c.arrows);
            case 'highlight': return this._highlight(c.squares);
            case 'ghost': return this._ghost(c.ghosts);
            case 'variation': return this._variation(c.moves, c.color);
            case 'compare': return this._compare(c.played, c.better, c.playedRef);
            case 'play': return this._play(c.moves);
            case 'clear': this._stopPlay(); return this.ui.board.clearBoardElements();
            default: throw new Error(`unknown command ${c.cmd}`);
        }
    }

    // ---- show / show fen ---------------------------------------------------

    /** Ply for a move named like "10. e6", checked against the move actually played. */
    _plyOf({ n, black, san, before }) {
        const line = this.ui.moveTree.mainline;
        const i = line.findIndex(node => {
            const f = node.move?.before?.split(' ');
            return f && Number(f[5]) === n && (f[1] === 'b') === black;
        });
        const label = `${n}${black ? '...' : '.'}`;
        if (i < 0) throw new Error(`the game has no move ${label}`);
        const bare = s => s.replace(/[+#!?]/g, '').replace(/0/g, 'O');
        const played = line[i].move.san;
        // "show before 12. O-O" names the position before move 12, which is the same whatever move follows
        // (live test 2026-12-19: the coach named its own line's move, not the game's)
        if (bare(san) !== bare(played) && !before) throw new Error(`the game's ${label} was ${played}, not ${san}`);
        return before ? i - 1 : i;
    }

    _show(ply) {
        const tree = this.ui.moveTree;
        const last = tree.mainline.length - 1;
        if (ply > last) throw new Error(`ply ${ply} is out of range (this game has plies 0 to ${last})`);
        const target = tree.mainline[ply];
        const nav = this.ui.moveNavigator;
        if (this.detached) {
            this.resyncIfDetached();
            if (tree.currentNode.id === target.id) return;
            if (target.id === 'root') return nav.handleRestart();
            return nav.navigateToTargetPosition(target);
        }
        if (target.id === 'root') {
            if (tree.currentNode.id !== 'root') nav.handleRestart();
            return;
        }
        nav.handleTreeNodeClick(target);
    }

    _fen() {
        return this.detached ? this.shownFen : this.ui.moveTree.currentNode.fen;
    }

    _stopPlay() { this.playToken = (this.playToken || 0) + 1; this.lines?.stop(); }

    /** Stops a line that is being played step by step (the board stays where it is). */
    stopPlay() { this._stopPlay(); }

    /**
     * Steps through moves one at a time (about every 1.5 s) from the shown position.
     * Checks every move first, then returns at once; the steps run in the background
     * until finished or until any other command or navigation stops them.
     */
    _play(moves) {
        // a line that starts with the move just shown (e.g. after "compare 17... Be6" went to it) is played
        // from the position that move was made from (live test 2026-12-19)
        const node = this.detached ? null : this.ui.moveTree.currentNode;
        const bare = s => String(s).replace(/[+#!?]/g, '');
        const fromBefore = node?.move?.before && moves.length && bare(node.move.san) === bare(moves[0]);
        let start = this._fen();
        if (fromBefore) { try { new Chess(start).move(moves[0]); } catch (e) { start = node.move.before; } }
        this.playLine(start, moves, 'coach');
    }

    /**
     * Shows a line the way Chess.com does (see LinePlayer): checks every move first, then returns at once;
     * the moves play in the background, tied to the coach's voice when it is speaking them.
     */
    playLine(startFen, moves, kind = 'coach') {
        const steps = buildSteps(startFen, moves);
        this._stopPlay();
        this.shownFen = startFen;
        this._setDetached(true);
        const sync = kind === 'coach' && this.playSync ? this.playSync(steps) : null;
        this.lines.start(startFen, steps, { kind, auto: true, sync });
    }

    /** The line on the board changed (null: it ended): the move strip, the banner and the status follow it. */
    onLineChange(line) {
        const text = document.querySelector('#line-banner .line-banner-text');
        // the bubble's "Best line" button reads as pressed while its line is on the board
        document.querySelectorAll('.stage-line-btn').forEach(b => b.setAttribute('aria-pressed', String(line?.kind === 'better')));
        if (!line) {
            MoveProgress.endLine();
            if (text) text.textContent = 'Showing a line, not the game';
            return;
        }
        MoveProgress.renderLine(line, i => this.lines.select(i), dir => this.lines.step(dir));
        const caption = lineCaption(line.kind, line.at, line.steps);
        if (text) text.textContent = caption;
        const s = line.steps[line.at];
        this.status(s ? `${caption} (${s.san}). Back and Forward step through it; "Back to game" returns.` : `${caption}. Tap Forward or play to see it.`);
    }

    _showFen(fen) {
        this.lines.end();
        this.shownFen = fen;
        this.ui.board.fen(fen);
        this._setDetached(true);
    }

    _setDetached(on) {
        this.detached = on;
        $('#cmd-back').prop('hidden', !on);
        if (on) {
            this.ui.board.setOption({ isInteractive: false });
            this.status('Showing a custom position, not part of the game. Panels below still describe the game. Tap "Back to game" to return.');
        } else if (this.ui.analysis) {
            this.ui.board.setOption({ isInteractive: true });
        }
    }

    /** If a custom position is showing, put the board back on the current game position. */
    resyncIfDetached() {
        this._stopPlay();
        this.lines.end();
        if (!this.detached) return;
        const node = this.ui.moveTree.currentNode, b = this.ui.board;
        b.fen(node.fen);
        // the game's last move keeps its tint and badge, as before the line
        if (node.move?.from && node.move?.to) {
            const f = b.getSquare(b.algebraicToIndex(node.move.from, b.flipped)), t = b.getSquare(b.algebraicToIndex(node.move.to, b.flipped));
            if (node.classification) b.addClassification(node.classification, f, t);
            else { f?.classList.add('just-moved', 'move-origin'); t?.classList.add('just-moved', 'move-dest'); }
        }
        this._setDetached(false);
    }

    /** The arrows now on the board, e.g. ["d7-e5 blue", "f7-e6 red"]. */
    describeArrows() {
        const b = this.ui.board;
        const sq = i => b.indexToAlgebraic(i, b.flipped);
        return b.arrows.map(a => {
            const name = Object.keys(ARROW_COLORS).find(k => ARROW_COLORS[k] === a.color) || 'gold';
            return `${sq(a[0])}-${sq(a[1])} ${name}`;
        });
    }

    // ---- arrows / highlights / ghosts -------------------------------------

    _index(sq) {
        const b = this.ui.board;
        return b.algebraicToIndex(sq, b.flipped);
    }

    /** Square-to-square arrows: each must be a move of a piece that is there. */
    _arrows(arrows) {
        const fen = this._fen();
        const flipped = fen.split(' ').map((f, i) => i === 1 ? (f === 'w' ? 'b' : 'w') : i === 3 ? '-' : f).join(' ');
        const play = (chess, { from, to }) => { try { return !!chess.move({ from, to, promotion: 'q' }); } catch (e) { return false; } };
        const line = new Chess(fen);
        if (!arrows.every(a => play(line, a))) {
            // also allowed: moves from the position BEFORE the shown move, so the played move (red) and a
            // better one (blue) can be drawn on the position after it
            const node = this.detached ? null : this.ui.moveTree.currentNode;
            const before = node && node.move && node.move.before;
            const fens = [fen, flipped, ...(before ? [before] : [])];
            const bad = arrows.find(a => !fens.some(f => { try { return play(new Chess(f), a); } catch (e) { return false; } }));
            if (bad) throw new Error(`${bad.from}-${bad.to} is not a move in the shown position or the one before it`);
        }
        this._drawArrows(arrows);
    }

    _drawArrows(arrows) {
        const b = this.ui.board;
        for (const { from, to, color } of arrows) {
            const f = this._index(from), t = this._index(to);
            // createArrow toggles, so only call it when the arrow is not already there
            const found = b.arrows.find(([s, e]) => s === f && e === t);
            if (!found) b.createArrow(b.getSquare(f), b.getSquare(t), ARROW_COLORS[color]);
            else if (color) { found.color = ARROW_COLORS[color]; b._render(); }
        }
    }

    _highlight(squares) {
        const b = this.ui.board;
        for (const sq of squares) {
            const i = this._index(sq);
            if (!b.highlights.includes(i)) b._highlight(b.getSquare(i));
        }
    }

    _ghost(ghosts) {
        const b = this.ui.board;
        if (!this.$ghostLayer || !this.$ghostLayer.parent().length) {
            this.$ghostLayer = $('<div class="ghost-layer"></div>').appendTo(`#${b.id}`);
        }
        for (const g of ghosts) {
            const i = this._index(g.square);
            const cached = b.pieceCache && b.pieceCache[`${g.color}_${g.type}`];
            const src = cached ? cached.src : b._getPieceUrl(g.color, g.type);
            $('<img class="ghost-piece" alt="ghost">')
                .attr('src', src)
                .css({ left: `${(i % 8) * 12.5}%`, top: `${Math.floor(i / 8) * 12.5}%` })
                .appendTo(this.$ghostLayer);
        }
    }

    _clearGhosts() {
        if (this.$ghostLayer) this.$ghostLayer.empty();
    }

    // ---- compare -----------------------------------------------------------

    /**
     * The played move in red and a better one in blue, both from the position the played move was made
     * from: the position before the shown move when the shown move is the played one, else the shown one.
     */
    _compare(played, better, ref) {
        const bare = s => String(s).replace(/[+#!?]/g, '').replace(/0/g, 'O');
        let base = null;
        if (ref && !this.detached) {
            // a numbered game move: show the position after it (if not shown already) and draw from the one before
            let ply = null;
            try { ply = this._plyOf({ ...ref, before: false }); } catch (e) { ply = null; }
            if (ply != null) {
                const tree = this.ui.moveTree;
                if (tree.getNodeIndex(tree.currentNode) !== ply) { this.ui.board.clearBoardElements(); this._show(ply); }
                base = tree.mainline[ply].move.before;
            }
        }
        const node = this.detached ? null : this.ui.moveTree.currentNode;
        if (!base) base = node && node.move && node.move.before && bare(node.move.san) === bare(played) ? node.move.before : this._fen();
        const resolve = (san, what) => {
            let mv = null;
            try { mv = new Chess(base).move(san); } catch (e) { mv = null; }
            if (!mv) throw new Error(`"${san}" (${what}) is not a legal move from the position it was played from`);
            return mv;
        };
        const p = resolve(played, 'move played');
        const arrows = [{ from: p.from, to: p.to, color: better ? 'red' : 'blue' }];
        if (better && bare(better) !== bare(played)) {
            const b = resolve(better, 'better move'); arrows.push({ from: b.from, to: b.to, color: 'blue' });
            this._betterFen = b.after || (() => { const c = new Chess(base); c.move(better); return c.fen(); })();
            this._betterTo = b.to;
        }
        this._drawArrows(arrows);
    }

    // ---- variation ---------------------------------------------------------

    /** Draws a line of moves as arrows. The board stays on the position the line starts from. */
    _variation(moves, color) {
        const line = (fen, sans) => {
            const chess = new Chess(fen);
            return sans.map(san => {
                let mv;
                try { mv = chess.move(san); } catch (e) { mv = null; }
                if (!mv) throw new Error(`"${san}" is not a legal move here`);
                return { from: mv.from, to: mv.to, color };
            });
        };
        const draw = (fen, sans) => { const arrows = line(fen, sans); (this._lines ||= []).push({ fen, sans }); return this._drawArrows(arrows); };
        try { return draw(this._fen(), moves); } catch (e) {
            // A line that starts a move or two later in the game (after "compare" went back to the
            // mistake, live test 2026-12-19): draw the game moves that lead to it as well.
            const tree = this.ui.moveTree, main = tree.mainline, at = this.detached ? -1 : main.indexOf(tree.currentNode);
            for (let k = 1; at >= 0 && k <= 2 && at + k < main.length; k++) {
                const lead = main.slice(at + 1, at + 1 + k).map(n => n.move.san);
                try { return draw(this._fen(), [...lead, ...moves]); } catch (e2) { /* try one more */ }
            }
            // what happens after the better move that "compare" just drew in blue
            if (this._betterFen) { try { return draw(this._betterFen, moves); } catch (e3) { /* fall through */ } }
            throw e;
        }
    }
}
