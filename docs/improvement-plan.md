# Improvement plan

Structural work, in order. The order follows three rules: fix wrong results first, build the safety net before
changing what it protects, and make small changes before large ones. Each step is its own pull request. Changing how
code is arranged without changing what it does is called **refactoring**, and it never shares a pull request with a
behaviour change, so that if something breaks you know which one caused it.

| # | Step | Why now | Done when |
|---|---|---|---|
| 1 | **Done 2027-01-01.** Analyse games that start from a set-up position | They stopped with an error. The cause was in several places that assumed "White moves first, from the normal position"; they now read the position (`src/utils/startPosition.js`) | `tests/setupposition.test.mjs`: 68 set-up games cut from the 34 reviewed games get the same review as in the whole game |
| 2 | Point the live coach test at Gemini. `tests/coach/run.py` and `coach-test.yml` still use Anthropic | It is the only check of the real coach, and it stopped matching the app at PR #200. Later coach work needs it | A manual run passes with a Gemini key (the owner adds the key as a GitHub secret) |
| 3 | Keep every engine busy in a review. `batchEvaluateMoves` waits for the slowest position in each batch | Likely the biggest speed gain for a small change, but not measured yet | Review time is measured before and after on several games, with the same labels |
| 4 | Apply [ADR 0002](adr/0002-chess-logic-does-not-depend-on-ui.md): move `scoreToPercentage` to a logic file and add the lint rule | Small, and it stops the problem from growing | Lint fails if chess logic imports UI |
| 5 | Delete files nothing imports: `GameClassifier.js`, `pages/other.js` | Dead code misleads readers | Tests pass without them |
| 6 | Split `Coach.js` (783 lines) into microphone and echo handling, the conversation with Gemini, and the screen | Each job can then be tested and changed alone. It needs step 2 first | Same behaviour, and each part has its own test |
| 7 | Split `Chessboard.js` (2,710 lines) and `SettingsMenu.js` (1,488) only when a change there is needed anyway | Large but working. Splitting them for its own sake is risk without benefit | Decided case by case |

## Habits for every change
1. **One topic per pull request**, so it can be understood and undone on its own.
2. **A bug fix brings a test that fails without it**, so the bug cannot return unnoticed.
3. **Measure before and after** when the claim is "faster" or "more accurate".
4. **Update the docs in the same pull request**, so they cannot drift apart as they had by December 2026.
5. **Write an ADR** when the structure changes (`docs/adr/`).
