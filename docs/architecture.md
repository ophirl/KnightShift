# Architecture

How Knight Shift is put together and why. Update this page when a module is added, moved or removed.

Three standard practices shape it, cut down to what a one-person project needs:
- **[arc42](https://arc42.org/overview)**: a standard table of contents for architecture pages. Its headings are used
  here; Glossary and the full quality tree are left out until they are needed.
- **[C4](https://c4model.com/diagrams)**: diagrams that zoom in level by level. The first two levels, context and
  containers, are enough for most teams, so only those are drawn.
- **[Decision records (ADRs)](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)**: one short
  page per big decision, so the reason is not lost. See `docs/adr/`.

## 1. Goals
A chess player reviews their own game on a phone and talks to a coach about it. In order of importance (inferred
from the decision log, to be confirmed by the owner):
1. **Truthful**: what the coach says matches the engine and the board.
2. **Phone first**: readable and steady at 412x915.
3. **Private**: keys and games go only where section 3 says.
4. **Easy to change**: a change in one part does not break another.

## 2. Constraints
Limits that the design has to live with:
- Static hosting on GitHub Pages: no server, no build step, no secret can be hidden in the code.
- GitHub Pages cannot switch on cross-origin isolation, so Stockfish runs single-threaded builds.
- Speech recognition and voices are whatever the browser offers.

## 3. Context (C4 level 1)
The app as one box, and everything outside it. Useful for the question "who gets which data?"

```mermaid
flowchart TB
  U([Player]) --> K[Knight Shift<br/>in the browser]
  K -->|username or game id| G[Chess.com / Lichess<br/>games]
  K -->|board position| L[Lichess cloud<br/>evaluations]
  K -->|question, dossier with PGN,<br/>coach notes| M[Google Gemini]
  K <-->|transcripts, notes| N[(centichess-notes<br/>private GitHub repo)]
```

On Android Chrome the browser itself may send microphone audio to Google to turn it into text.

## 4. Solution strategy
The few ideas everything else follows from:
- **Calculate, then explain.** Stockfish calculates, plain code turns that into facts, Gemini only puts facts into words.
- **Do everything in the browser**, because there is no server.
- **Never trust the model's output.** Its board commands are parsed and checked before they touch the board.

## 5. Building blocks (C4 level 2, then folders)
The parts that run separately:

```mermaid
flowchart TB
  P[Page<br/>ES modules + jQuery] -->|positions| W[Stockfish<br/>Web Workers]
  P --> S[(localStorage + cookies<br/>settings, engine cache, keys)]
  P --> SW[Service worker<br/>fresh files, offline copy]
```

What each folder does:
- `src/components/` UI (board, moves, report, settings; `board/SetupScreen.js` first-run key card on phones); `assets/css/theme.css` consolidates the After Hours and Rooster Club theme layers (`golden.css` stays separate for phone mock-up overrides so parked-control tests can stub it); `src/evaluation/` engine + queue (`Engine.js`: `resolveEngineType` picks the build that really runs; full reviews use a pool of single-thread engines, board moves one reused engine; `ClassicalEval.js` reads the old Stockfish 11 `eval` breakdown, classic mode only). Engine checks: `tests/engine-speed.test.mjs` (Node) and `tests/e2e/engine-speed.cjs` (browser, run by `.github/workflows/engine-speed.yml`);
  `src/classification/` move labels (`winChance.js`: labels and accuracy from winning chances,
  with a stability rule over the last 3 search depths; default depth 14).
- `src/analysis/` the opening book lookup (`openingBook.js`, over `src/data/openings.js`) and the analysis layers: 1 engine evaluations (`evals.js`), 2 tactics (`tactics.js`), 3 positional facts (`positional.js`: outposts, holes, rook files, bishop pair, space, least active piece, development), 4 candidate plans (`plans.js`, rule based, each plan carries its measured evidence); plus `facts.js` (counts) and the dossier. Layers 2-4 reach the coach through the `position_facts` tool.
- `src/assistant/` the coach: `Coach.js` (UI, speech, conversation), `geminiClient.js` (Google Gemini SSE client, model name in `DEFAULT_MODEL`), `prompt.js` (all rules, Gemini request formatting, and the hard reply-length cap), `replyCheck.js` (grades a reply against the owner's standard: length, chess talk, focus, board in step), `tools.js` (`evaluate_position`, `position_facts`, `opening_book`),
  `speech.js` (local browser voices, listener, echo tests), `micDiag.js` (mic log, Mic test, utterance buffer),
  `playSync.js` (ties a `play` line to the spoken sentences), `report.js` (transcript markdown), `memory.js` (transcripts repo), `tokenStore.js`.
- `src/utils/` small helpers; `startPosition.js` gives the move number and side from a position. Use it instead of
  "even ply = White", which is wrong when a game starts from a set-up position.
- `src/commands/` viewer commands the coach emits (show, arrows, highlight, ghost, variation,
  play, clear), parsed in `parser.js`, applied in `CommandRunner.js`.

**Dependency rule (proposed in [ADR 0002](adr/0002-chess-logic-does-not-depend-on-ui.md)):** chess logic
(`analysis`, `classification`, `evaluation`) must not import UI (`components`). One import breaks it today:
`MoveClassifier.js` uses `EvaluationBar.js`.

## 6. Runtime view
What happens, in order, in the two flows that matter most.

**Reviewing a game** (`ChessUI.load` -> `MoveEvaluator.analyzeGame`):
```
for each position, in parallel:
  lines = cache or first of(local Stockfish, Lichess cloud)
for each move:
  loss  = winChance(before) - winChance(after)
  label = band(loss)            // plus special cases
facts = buildGameFacts(moves, lines)
render(board, graph, report)
```

**One coach turn** (`Coach.ask`):

1. Mic or typed text -> `Coach.ask()` (`src/assistant/Coach.js`).
2. The request = dossier markdown (`src/analysis/dossier.js`) + rules (`prompt.js`) + history; sent only to `generativelanguage.googleapis.com` with `x-goog-api-key`.
3. The reply streams in; tool calls (`tools.js`) run the engine in the browser; text is split into spoken sentences (`speech.js`, local phone voice) and shown in the bubble.
4. A trailing fenced `viewer` block is parsed (`commands/parser.js`) and applied (`CommandRunner.js`).
5. Everything said is kept in the in-memory transcript and, on request, saved to the private notes repo (`report.js`, `memory.js`).

## 7. Deployment
`main` is served as is by GitHub Pages: merging to `main` is releasing. A GitHub ruleset on `main` requires three
green checks (unit and engine tests, browser tests, lint). Pull requests are merged by hand: the auto-merge
workflow's trigger was switched off in PR #197 (2026-12-25).

## 8. Crosscutting concepts
Rules that apply everywhere, not in one module:
- **Secrets:** the Gemini key and the GitHub token live in the browser. When remembered they are stored unencrypted in
  `localStorage`, so any script running on this site could read them. The Content-Security-Policy in `index.html`
  limits which scripts run and which hosts can be reached. Full rules: Hard rules in `CLAUDE.md`.
- **Failure:** if an engine crashes, `Engine.js` falls back to a simpler build. The online lookup may fail silently.
- **Testing:** see below.

### Sources for the analysis layers
- Chess Programming Wiki (chessprogramming.org): Evaluation, Evaluation of Pieces, Outposts. Its standard terms: material, pawn structure, mobility, centre control, king safety, space, outposts, bishop pair, rook on open file / seventh. Definitions used in `positional.js` follow its Outposts page.
- Chess K-MAPS (lichess blog "open-sourced-k-maps"): five factor scores, no outposts or holes.
- Stockfish 17 has no classical evaluation trace, so Layer 3 is computed here.
- How the wiki structures evaluation (Evaluation, Tactics, Strategy, Tapered_Eval pages): no tactics/positional/plans split. It lists basic features (material, piece-square tables, pawn structure, pieces, patterns, mobility, centre control, connectivity, trapped pieces, king safety, space, tempo) and treats game phase as a separate axis (tapered eval). It says tactics are the domain of search and strategy (long-term plans, pawn structure, king safety) the domain of evaluation. Our four layers are our own grouping, not a standard; game phase is a cross-cutting axis (`facts.js` phases).

### Tests
- `node tests/run.mjs` runs every unit test (`tests/*.test.mjs`) and the engine tests (`tests/engine/`), which run the app's own Stockfish builds under Node through `tests/helpers/nodeWorker.mjs` (a fake Web Worker that delivers each engine line as its own task, like a browser).
- `tests/e2e/*.cjs` are Playwright browser tests against the local server; `app.cjs` covers the report, navigation and layout at phone, tablet and desktop sizes, `golden.cjs` what phones show and hide, `phonelayout.cjs` the phone board size and the pulled-up tab panels, `coach-mock.cjs` covers the coach with a fake Gemini API.
- `tests/coachquality.test.mjs` checks the grader on saved replies (`tests/coach/saved-replies.json`, must fail) and written examples (`tests/coach/golden-replies.json`, must pass), the rules, and that the voice stops with the bubble. `tools/coach-fixture.mjs` builds the exact system prompt and user message for a game position without a browser, for offline prompt rounds. `tests/coach/run.py` (live API, manual) grades every reply with `replyCheck.js` too.
- `.github/workflows/tests.yml` runs all of them on every pull request, with no secrets. `coach-test.yml` (real API, owner's key) is manual, and is out of date: it still calls Anthropic, not Gemini (step 2 of the improvement plan).

## 9. Decisions
- `docs/adr/`: decisions about structure (what depends on what, hosting, outside services). One page each.
- `docs/decisions.md`: everything else (screens, wording, coach behaviour). One row each.

## 10. Quality checks
A quality goal counts only if something measures it:

| Goal | Measured by | Today |
|---|---|---|
| Truthful labels | `chesscom-reviewed.test.mjs`, 34 games | Checked on every PR |
| Truthful coach | `replyCheck.js`; live run `coach-test.yml` | Live run out of date |
| Phone first | browser tests in `tests/e2e/` | Checked on every PR, not on a real phone |
| Easy to change | lint rule for ADR 0002 | Not built yet |

## 11. Risks and technical debt
Technical debt is a shortcut that makes later work harder. The ordered list, with reasons, is in
`docs/improvement-plan.md`. Smaller unverified items are in `docs/open-items.md`.
