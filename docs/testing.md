# Testing rules

## A fix found on one example is checked on many before it ships

Ophir's rule (2026-12-19): whether or not the wider check finds a problem, generalisation is part of every check.

- A change found on one game, one position, one screen size or one site is first tried on a wider set of cases.
  It ships only when it holds there too. Say in the PR how many cases it was checked on and what the numbers were.
- If the change makes the one example better but the wider set worse, it does not ship as it is.
- Numbers fitted to data (curves, thresholds) are fitted on a set, never on one example, and the PR says how close
  the fit is on a part of the set that was not used to fit it.

## Standing sets

- **Accuracy and move labels against Chess.com:** `tests/fixtures/chesscom-reviewed.json` and
  `tests/chesscom-reviewed.test.mjs` (runs in `node tests/run.mjs` and on every PR). 34 games that Chess.com
  reviewed, from two rating bands: 24 club games around 700 (Ophir's own, rapid and blitz) and 10 titled-player
  blitz and rapid games around 2500-3000. The test fails if accuracy drifts more than 6 points from Chess.com on
  average, if either band drifts more than 7, if the better player by Chess.com is not the better player here in
  most games, or if Brilliant and Great stop being rare. After an engine change, refresh the engine lines with
  `node tools/refresh-chesscom-fixture.mjs`. Add games of other kinds (longer, drawn, other ratings) when they turn up.
- **Whole-game engine checks:** `tests/engine/games.test.mjs` (known games: mates, the Opera game's sacrifices, a
  club game).
- **Layouts:** the browser tests in `tests/e2e/` run on a phone, a tablet and a desktop size.

## Rules before a merge (2026-12-23)

- The auto-merge workflow merges only when the CI checks Unit and engine tests, Browser tests and Lint are green. Never merge by hand around them (the owner switched on a GitHub ruleset for `main` on 2026-12-23: the three checks are required, force pushes blocked).
- A bug fix comes with a test that fails without the fix (the PR template asks which one).
- Lint locally: `npm install --no-save eslint@9 @eslint/js@9 globals && npx eslint --config eslint.config.mjs .`
  (23 "unused name" warnings are known and left; errors must be zero).
- Not covered yet: code coverage numbers, tests on a real phone, tests against the real coach (`coach-test.yml` is manual and needs the owner's key).

