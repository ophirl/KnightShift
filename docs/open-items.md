# Open items

Things known to be unfinished or unverified. Remove an item when done.

- Talk-over on a phone is still unconfirmed. Mic logs of 2026-12-17T1357 and T1409 show the echo filter working (177 `[echo]` lines ignored, none submitted), but the only `[REAL]` interrupt during coach speech (T1409, +385.7s "to be fine") was the coach's own "bishop to b5" misheard, 0.3 s after an `[echo]` "to B5"; it stopped the coach and was submitted as the person's reply. Fixed with `isEchoFragment` (a short fragment within 1.5 s of a short echo line that contains it counts as echo; stop words still interrupt). Not tried on a phone. Next: read a transcript where the person really spoke over the coach, and check no real short interruption was swallowed.
- Mixed talk-over (the person's words glued behind the coach's, transcript 2026-12-17T1847) is handled by `userTail` and a low-similarity rule, tested only on saved Mic logs and constructed sentences, not on a phone. Check the next transcript's Mic log: no coach self-interrupts, and long questions asked over the coach are submitted. Known gap: short speech that copies the coach's words is still judged echo.
- Calibrate accuracy / Elo / Great moves with more chess.com-reviewed games.
- The rooster image's licence is unknown (supplied by the owner); swap if that matters.
- Layers 3 and 4 are new and untested with the real coach: check later transcripts for wrong or useless positional claims and plans, and tune the rules.
- Classic engine mode is new: try it on a phone (speed of the asm/wasm build, whether the coach uses the breakdown sensibly). The facts panel does not show the breakdown yet.
- The animated rooster avatar is checked only in headless Chromium (class toggled by hand, CSS animation runs); not tried on a phone with real speech. Its licence is unknown, like the old rooster.
- Check the next Mic log: no `INTERRUPT` on the coach's own words (squares), one-word answers such as "sure" are submitted at once, and a `mic: start failed (n/3)` line is followed by a working restart. Not tried on a phone.
- Transcript 2026-12-17T2128: the coach said "Before moves like this, ask the blunder-check question" unprompted; watch for the coach reciting its own routine.
- Owner asked (T1107) that a shown position tells how much was lost or gained, in red or blue, instead of the raw eval bar number (+2.58 is White's score for the position, which confused him). Not built: waiting for his answer on where to show it (a red/blue change chip next to the eval number?).

## Failed approaches
Things tried that did not work, so they are not tried again. One line each: what, and why it failed.

- (none yet)
