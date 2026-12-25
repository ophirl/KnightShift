# Architecture

Where things live and what each part does. Update this file when a module is added, moved or removed.

- `src/components/` UI (board, moves, report, settings; `board/SetupScreen.js` first-run key card on phones); `assets/css/theme.css` consolidates the After Hours and Rooster Club theme layers (`golden.css` stays separate for phone mock-up overrides so parked-control tests can stub it); `src/evaluation/` engine + queue (`Engine.js`: `resolveEngineType` picks the build that really runs; full reviews use a pool of single-thread engines, board moves one reused engine; `ClassicalEval.js` reads the old Stockfish 11 `eval` breakdown, classic mode only). Engine checks: `tests/engine-speed.test.mjs` (Node) and `tests/e2e/engine-speed.cjs` (browser, run by `.github/workflows/engine-speed.yml`);
  `src/classification/` move labels (`winChance.js`: labels and accuracy from winning chances,
  with a stability rule over the last 3 search depths; default depth 14).
- `src/analysis/` the opening book lookup (`openingBook.js`, over `src/data/openings.js`) and the analysis layers: 1 engine evaluations (`evals.js`), 2 tactics (`tactics.js`), 3 positional facts (`positional.js`: outposts, holes, rook files, bishop pair, space, least active piece, development), 4 candidate plans (`plans.js`, rule based, each plan carries its measured evidence); plus `facts.js` (counts) and the dossier. Layers 2-4 reach the coach through the `position_facts` tool.
- `src/assistant/` the coach: `Coach.js` (UI, speech, conversation), `geminiClient.js` (Google Gemini SSE client, `gemini-2.5-flash`), `prompt.js` (all rules, Gemini request formatting, and the hard reply-length cap), `replyCheck.js` (grades a reply against the owner's standard: length, chess talk, focus, board in step), `tools.js` (`evaluate_position`, `position_facts`, `opening_book`),
  `speech.js` (local browser voices, listener, echo tests), `micDiag.js` (mic log, Mic test, utterance buffer),
  `playSync.js` (ties a `play` line to the spoken sentences), `report.js` (transcript markdown), `memory.js` (transcripts repo), `tokenStore.js`.
- `src/commands/` viewer commands the coach emits (show, arrows, highlight, ghost, variation,
  play, clear), parsed in `parser.js`, applied in `CommandRunner.js`.

## Data flow of one coach turn
1. Mic or typed text -> `Coach.ask()` (`src/assistant/Coach.js`).
2. The request = dossier markdown (`src/analysis/dossier.js`) + rules (`prompt.js`) + history; sent only to `generativelanguage.googleapis.com` with `x-goog-api-key`.
3. The reply streams in; tool calls (`tools.js`) run the engine in the browser; text is split into spoken sentences (`speech.js`, local phone voice) and shown in the bubble.
4. A trailing fenced `viewer` block is parsed (`commands/parser.js`) and applied (`CommandRunner.js`).
5. Everything said is kept in the in-memory transcript and, on request, saved to the private notes repo (`report.js`, `memory.js`).

## Sources for the analysis layers
- Chess Programming Wiki (chessprogramming.org): Evaluation, Evaluation of Pieces, Outposts. Its standard terms: material, pawn structure, mobility, centre control, king safety, space, outposts, bishop pair, rook on open file / seventh. Definitions used in `positional.js` follow its Outposts page.
- Chess K-MAPS (lichess blog "open-sourced-k-maps"): five factor scores, no outposts or holes.
- Stockfish 17 has no classical evaluation trace, so Layer 3 is computed here.
- How the wiki structures evaluation (Evaluation, Tactics, Strategy, Tapered_Eval pages): no tactics/positional/plans split. It lists basic features (material, piece-square tables, pawn structure, pieces, patterns, mobility, centre control, connectivity, trapped pieces, king safety, space, tempo) and treats game phase as a separate axis (tapered eval). It says tactics are the domain of search and strategy (long-term plans, pawn structure, king safety) the domain of evaluation. Our four layers are our own grouping, not a standard; game phase is a cross-cutting axis (`facts.js` phases).

## Tests

- `node tests/run.mjs` runs every unit test (`tests/*.test.mjs`) and the engine tests (`tests/engine/`), which run the app's own Stockfish builds under Node through `tests/helpers/nodeWorker.mjs` (a fake Web Worker that delivers each engine line as its own task, like a browser).
- `tests/e2e/*.cjs` are Playwright browser tests against the local server; `app.cjs` covers the report, navigation and layout at phone, tablet and desktop sizes, `golden.cjs` what phones show and hide, `phonelayout.cjs` the phone board size and the pulled-up tab panels, `coach-mock.cjs` covers the coach with a fake Anthropic API.
- `tests/coachquality.test.mjs` checks the grader on saved replies (`tests/coach/saved-replies.json`, must fail) and written examples (`tests/coach/golden-replies.json`, must pass), the rules, and that the voice stops with the bubble. `tools/coach-fixture.mjs` builds the exact system prompt and user message for a game position without a browser, for offline prompt rounds. `tests/coach/run.py` (live API, manual) grades every reply with `replyCheck.js` too.
- `.github/workflows/tests.yml` runs all of them on every pull request, with no secrets. `coach-test.yml` (real API, owner's key) stays manual and now fails when any conversation fails.
