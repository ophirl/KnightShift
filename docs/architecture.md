# Architecture

Where things live and what each part does. Update this file when a module is added, moved or removed.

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

## Data flow of one coach turn
1. Mic or typed text -> `Coach.ask()` (`src/assistant/Coach.js`).
2. The request = dossier markdown (`src/analysis/dossier.js`) + rules (`prompt.js`) + history; sent only to api.anthropic.com.
3. The reply streams in; tool calls (`tools.js`) run the engine in the browser; text is split into spoken sentences (`speech.js`) and shown in the bubble.
4. A trailing fenced `viewer` block is parsed (`commands/parser.js`) and applied (`CommandRunner.js`).
5. Everything said is kept in the in-memory transcript and, on request, saved to the private notes repo (`report.js`, `memory.js`).
