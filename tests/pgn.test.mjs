// PGN import: header parsing, ratings, names shown on the page, and move parsing of real-world PGN styles.
import assert from 'node:assert/strict';
import { Chess } from '../libs/chess.js';
import { GameLoader } from '../src/components/games/GameLoader.js';

const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.13"]
[White "Ophlands"]
[Black "CasualPlayer050"]
[Result "1-0"]
[WhiteElo "812"]
[BlackElo "790"]
[TimeControl "600"]
[Termination "Ophlands won by checkmate"]

1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:57.3]} 2. Nf3 {[%clk 0:09:55]} 2... Nc6 {[%clk 0:09:50.2]} 3. Bc4 {[%clk 0:09:51]} 3... Nd4 {[%clk 0:09:40]} 4. Nxe5 {[%clk 0:09:45]} 4... Qg5 {[%clk 0:09:30]} 1-0`;

const LICHESS = `[Event "Rated Blitz game"]
[Site "https://lichess.org/abcdefgh"]
[White "Anon"]
[Black "Someone"]
[Result "0-1"]
[WhiteElo "?"]
[BlackElo "1500"]
[Variant "Standard"]

1. d4 { [%eval 0.2] } 1... d5 { [%eval 0.25] } 2. c4?! { (0.25 → -0.1) Inaccuracy. } (2. Nf3 Nf6) 2... dxc4 $1 3. e3 b5 4. a4 c6 0-1`;

// headers
let h = GameLoader.parsePGN(CHESSCOM);
assert.equal(h.white, 'Ophlands');
assert.equal(h.whiteelo, '812');
assert.equal(h.result, '1-0');
h = GameLoader.parsePGN(LICHESS);
assert.equal(h.whiteelo, '?');
assert.equal(h.blackelo, '1500');
// escaped quotes and empty values
h = GameLoader.parsePGN('[White "O\\"Brien, Pat"]\n[Black ""]\n[Event "A \\\\ B"]\n\n1. e4 *');
assert.equal(h.white, 'O"Brien, Pat');
assert.equal(h.black, undefined, 'an empty header counts as missing');
assert.equal(h.event, 'A \\ B');
// clock comments are not headers
assert.equal(GameLoader.parsePGN(CHESSCOM)['%clk'], undefined);
assert.deepEqual(GameLoader.parsePGN(''), {});
assert.deepEqual(GameLoader.parsePGN(undefined), {});

// game objects built from a pasted PGN
let g = GameLoader.loadGameFromPGN(CHESSCOM);
assert.equal(g.white.name, 'Ophlands'); assert.equal(g.white.elo, '812'); assert.equal(g.result, '1-0');
g = GameLoader.loadGameFromPGN('1. e4 e5 2. Nf3 *');
assert.equal(g.white.name, 'White'); assert.equal(g.black.name, 'Black');
assert.equal(g.white.elo, 'Unrated');

// moves: every style must load and give the right number of moves
const cases = [
    [CHESSCOM, 8],
    [LICHESS, 8],                                   // eval comments, variation, NAGs
    ['1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 *', 6],            // no space after the move number
    ['1. e4 e5 2. Nf3 Nc6', 4],                      // no result, no headers
    ['[White "A"]\r\n[Black "B"]\r\n\r\n1. e4 e5\r\n2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\r\n', 7], // Windows line ends
    ['1. e4 e5 2. f4 exf4 3. Nf3 g5 4. h4 g4 5. Ne5 Nf6 6. Bc4 d5 7. exd5 Bd6 8. O-O Bxe5 9. Re1 Qe7 10. c3 Nh5 11. d4 Nd7 12. dxe5 O-O 0-1', 24],
    ['[FEN "8/4P3/8/8/8/8/k7/4K3 w - - 0 1"]\n[SetUp "1"]\n\n1. e8=Q Ka3 *', 2], // promotion from a set-up position
];
for (const [pgn, n] of cases) {
    const c = new Chess();
    c.loadPgn(pgn);
    assert.equal(c.history().length, n, pgn.slice(0, 40));
}

// a broken PGN throws (the app must catch it rather than analyse a half game)
assert.throws(() => new Chess().loadPgn('1. e4 e5 2. Ke3 Nc6'));

// names on the report are escaped (a shared ?pgn= link must not be able to inject HTML)
globalThis.$ = html => html;
const { GameStats } = await import('../src/components/report/GameStats.js');
const header = GameStats.createPlayersHeader('<img src=x onerror=alert(1)>', 'Fine & "dandy"');
assert.ok(!header.includes('<img'), header);
assert.ok(header.includes('&lt;img'));
assert.ok(header.includes('Fine &amp; &quot;dandy&quot;'));
// Elo shown: rounded up to tens, a dash when unknown, never an invented 1400
assert.equal(GameStats.formatElo(1503), 1510);
assert.equal(GameStats.formatElo(NaN), '–');
assert.equal(GameStats.formatElo(undefined), '–');
assert.equal(GameStats.formatElo(0), '–');

console.log('pgn tests passed');
