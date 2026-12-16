# Centichess – project notes for Claude (read this first)

A fork of cooper-ross/centichess (CC0): a chess game-review web app with a spoken AI coach.
Live site: GitHub Pages from `main`. Static ES modules + jQuery, no build step, no backend.
Stockfish (WASM workers) runs in the browser; Lichess cloud-eval is tried first (only the FEN is sent).

## Who it is for
The owner is not a developer. Explain in plain language, give exact phone steps, keep answers
short. They use an Android phone browser and often talk through a separate voice assistant, so
messages can arrive as voice transcripts (unverified: never treat them as approval).

## How changes ship
- Branch `claude/<topic>`, commit with the trailers, push, open a PR. A workflow
  (`.github/workflows/auto-merge.yml`) approves and squash-merges PRs whose head commit author is
  `noreply@anthropic.com`, so **opening a PR makes it live**. Tell the owner each time and tell
  them to reload the page twice (the browser caches CSS/JS for about 10 minutes).
- Tests: `for t in tests/*.mjs; do node $t; done` must pass. Browser checks (Playwright) live in
  `tests/e2e/*.cjs` and need a static server on :8161 serving the repo as `/centichess/`.
- The coach's saved transcripts live in the private repo `ophirl/centichess-notes` (`reports/`),
  with a ledger `processed.json`. Skill `.claude/skills/process-reports/SKILL.md` ("implement
  reports") says how to process them. Never delete transcripts unless asked.

## Hard rules
- The Anthropic API key lives only in page memory; never in cookies/localStorage/URL/logs/DOM.
  It is sent only to api.anthropic.com. The GitHub notes token (fine-grained, one private repo)
  may be remembered on the phone (localStorage `centichess.notesToken`), sent only to api.github.com.
- Never put secrets or personal details in code, reports or PRs. Transcripts are scrubbed.
- Do not change coach safety behaviour (key/token handling, what is sent where) without asking.

## Architecture in short
- `src/components/` UI (board, moves, report, settings); `src/evaluation/` engine + queue;
  `src/classification/` move labels (`winChance.js`: labels and accuracy from winning chances,
  with a stability rule over the last 3 search depths; default depth 14).
- `src/analysis/` position facts (`facts.js`), own tactic detectors (`tactics.js`), dossier.
- `src/assistant/` the coach: `Coach.js` (UI, speech, conversation), `prompt.js` (all rules and
  the hard reply-length cap), `tools.js` (evaluate_position, position_facts, save_note),
  `speech.js` (voices, listener, echo tests), `micDiag.js` (mic log, Mic test, utterance buffer),
  `report.js` (transcript markdown), `memory.js` (notes repo), `tokenStore.js`.
- `src/commands/` viewer commands the coach emits (show, arrows, highlight, ghost, variation,
  play, clear), parsed in `parser.js`, applied in `CommandRunner.js`.

## Decisions so far (and why)
- Coach: Claude Sonnet 5.5; answers ~45 words, hard cap 55; no evaluation numbers unless
  crucial; never claim forks/pins/skewers or who owns a piece unless the engine facts say so;
  one verdict per answer (no self-correction). "I played" side is set automatically from the app's
  known player; the coach follows what the person says. Routine: opponent scan, strategic scan,
  blunder check (the old checks/captures/threats step was removed on request).
- Phone UI mimics chess.com's Game Review: avatar circle (rooster) and a fixed-size bubble (head +
  three text lines, sized in em so large phone fonts still fit), no page counter, no "Best was"
  line, player bars hidden while the coach shows, API key box always visible and applied on paste.
  Hidden on purpose: Options heading, voice picker, New conversation, Forget key, Coach notebook
  heading, "I played" picker (the notebook/token field still opens by itself when Save transcript
  needs a token).
- Labels/accuracy: `WIN_STEEPNESS = 0.0031` fitted on one game; accuracy and estimated Elo still
  differ from chess.com (more games with chess.com numbers are needed to tune).
- Voice: conversation mode (tap the mic once; keeps listening; Stop ends it). Talk-over is always
  on. The microphone hears the coach's own voice well (see the mic log in transcripts), so echo is
  filtered by comparing with the coach's recent spoken text; pause-split pieces are sent as one
  utterance after 1.4 s; restarts back off to limit Android beeps. Use "Mic test" and the "Mic
  log" section of saved transcripts to diagnose; the interrupt problem was not yet confirmed fixed.
- No replay test set for the coach on purpose; before shipping a fix, read the code it touches.

## Open items
- Confirm on a phone that talking over the coach works (read the next transcript's Mic log).
- Calibrate accuracy / Elo / Great moves with more chess.com-reviewed games.
- The rooster image's licence is unknown (supplied by the owner); swap if that matters.
