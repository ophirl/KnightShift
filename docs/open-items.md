# Open items

Things known to be unfinished or unverified. Remove an item when done.

- Talk-over on a phone is still unconfirmed. Mic logs of 2026-12-17T1357 and T1409 show the echo filter working (177 `[echo]` lines ignored, none submitted), but the only `[REAL]` interrupt during coach speech (T1409, +385.7s "to be fine") looks like the coach's own "bishop to b5" misheard, 0.3 s after an `[echo]` "to B5". It stopped the coach and was submitted as the person's reply ("Good."). `isEcho` lets it through because it is under 14 letters (`MIN_LETTERS`) with two new-looking words. Possible fix: treat a short fragment right after an `[echo]` line as echo too. Not done: it could swallow a real short interruption. Next: look for a transcript where the person really spoke over the coach.
- Calibrate accuracy / Elo / Great moves with more chess.com-reviewed games.
- The rooster image's licence is unknown (supplied by the owner); swap if that matters.
- Layers 3 and 4 are new and untested with the real coach: check later transcripts for wrong or useless positional claims and plans, and tune the rules.
- Classic engine mode is new: try it on a phone (speed of the asm/wasm build, whether the coach uses the breakdown sensibly). The facts panel does not show the breakdown yet.

## Failed approaches
Things tried that did not work, so they are not tried again. One line each: what, and why it failed.

- (none yet)
