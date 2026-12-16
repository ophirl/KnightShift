# Decision log

Each decision with its reason, so it is not reopened by accident. Add new rows; never delete one,
mark it superseded instead.

| Area | Decision | Why |
|---|---|---|
| Coach model | Claude Sonnet 5.5, streaming, tools: evaluate_position, position_facts, save_note | Good enough for short coaching; engine facts keep it grounded |
| Answer length | About 45 words, hard cap 55 (`limitReply` in `prompt.js`) | Replies are spoken and shown in a three-line bubble; the owner found longer ones too long |
| Claims | No numbers unless crucial; fork/pin/skewer, piece ownership and "what it attacks" only from engine facts; one verdict per answer | The coach invented facts and contradicted itself in saved transcripts |
| Mistake routine | Three steps: opponent scan, strategic scan, blunder check | The owner's own routine; the checks/captures/threats step was removed on request |
| Player side | "I played" is set from the app's known player; the picker is hidden; the coach follows what the person says | The coach assumed White or asked every time |
| Labels and accuracy | From winning chances (`winChance.js`), steepness 0.0031, verdict must hold over the last 3 search depths, default depth 14 | Fitted on one chess.com-reviewed game; accuracy and Elo still differ from chess.com |
| Tactics | Own detectors in `tactics.js` (no Lichess code, no new library) | Licence (AGPL) and size; owner chose the "middle path" |
| Phone layout | Chess.com-style: avatar circle plus fixed-size bubble (head + three lines, sized in em), no page counter, no "Best was" line, player bars hidden while the coach shows | Owner's request; nothing may jump when text changes |
| Panel clean-up | Hidden by CSS: Options heading, voice picker, New conversation, Forget key, Coach notebook heading, "I played" picker | Owner's request; the token field still opens when Save transcript needs it |
| API key | Always-visible box, applied on paste, never stored | Owner's request; security rule in CLAUDE.md |
| Voice | Tap the mic once for conversation mode; Stop ends it; talk-over always on | Owner's request |
| Echo | The microphone hears the coach clearly, so its own words are filtered by comparing with the last 90 s of spoken text; pause-split pieces are sent as one utterance after 1.4 s; mic restarts back off to 30 s | Found with the mic log in transcript 2026-12-16T1225 |
| Diagnostics | "Mic test" button and a "Mic log" section in every saved transcript | To find out what the phone microphone really does instead of guessing |
| Testing | Full automated suite: `node tests/run.mjs` (unit + engine), browser tests in `tests/e2e/`, all run by `.github/workflows/tests.yml` on every PR; the coach is tested against a fake API | Owner asked for a comprehensive test suite (Dec 16), replacing the earlier "no replay test set" decision |
| Transcripts | Keep all; archive rather than delete if tidying | Future analysis and history |
| Positional + plans | Own `positional.js` and rule-based `plans.js`, no library; plans are offered only with measured evidence and presented as ideas to check | No suitable library exists (Chess K-MAPS scores five factors only; Stockfish 17 has no classical eval trace); the coach must not invent plans |
| Plans by phase | Plans are ranked by a weight per phase (opening / middlegame / endgame, from pieces left and move number), tapered-eval idea from the wiki; plans with weight 0 in a phase are dropped | The wiki treats game phase as a separate axis; development matters in the opening, passed pawns and the king in the endgame |
| Classic engine switch | Settings > Engine Type > "Stockfish 11 classic (local, with breakdown)". Default stays as before (Stockfish 17 plus the online lookup). In classic mode evaluations run locally on Stockfish 11 (no online lookup) and the coach's position_facts adds Stockfish 11's `eval` breakdown (`classical_eval`), told to use it only to explain, never to overrule the engine check | Stockfish 16+ is a neural net with no partial terms; Stockfish 11 (Chess.com WASM build, GPL, files `stockfish-11-classic.*`) still prints material, pawns, mobility, king safety, threats, passed pawns, space. Only the FEN goes to the local worker |
| Engine label | Small print at the top of the page and an `Engine:` line in every saved transcript (`engineLabel` in `Engine.js`: engine, single-thread, online lookup on/off) | Owner wants to know which engine produced the numbers |
| Showing a mistake | Show the position AFTER the move and draw the played move in red and the better one in blue with `arrows` (arrows are accepted if legal in the shown position or in the position before it); if the played move was best, only blue | Owner's request (transcript 2026-12-16T1316): the coach kept showing the position before the move, labelled with the previous move number |
| Echo, letter match | A heard phrase (14+ letters) that matches 60% or more of some stretch of what the coach said, compared letter by letter, counts as echo even if it has new-looking words | Transcript 2026-12-16T1551: the recogniser garbled the coach's own voice ("Caro-Kann" to "Car O'Conn"); with the two-word interrupt rule the coach stopped itself and sent its own words as the person's question. Real talk-over scored 0.5 or less on the same measure |
| Playback follows the voice | A `play` line shows each move when the coach begins the spoken sentence that names it (`playSync.js` finds the sentence by each move's target square; never faster than about one move a second; falls back to a fixed pace when the line is not found in the speech or the voice stops; interrupting or Stop ends the playback) | Owner's request: the 1.5 s timer ran ahead of the 25 s of speech and the line could not be followed |
