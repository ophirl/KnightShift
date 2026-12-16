# Open items

Things known to be unfinished or unverified. Remove an item when done.

- Confirm on a phone that talking over the coach works (read the next transcript's Mic log).
- Calibrate accuracy / Elo / Great moves with more chess.com-reviewed games.
- The rooster image's licence is unknown (supplied by the owner); swap if that matters.
- Layers 3 and 4 are new and untested with the real coach: check later transcripts for wrong or useless positional claims and plans, and tune the rules.
- Classic engine mode is new: try it on a phone (speed of the asm/wasm build, whether the coach uses the breakdown sensibly). The facts panel does not show the breakdown yet.
- Games that start from a set-up position (PGN with [FEN]/[SetUp "1"]) are analysed from the normal start position, so their report is wrong.
- Lichess cloud castling written as king-takes-rook (e1h1) is now converted to e1g1; not yet checked against a live Lichess answer.
- `MoveClassifier`'s `matchingTopLine` looks in the opponent's reply lines, so it never matches; fixing it would change the accuracy calibration, so it is left as is.
- On phones the panel under the board shows little before scrolling (see the `info` line in the browser test output).
