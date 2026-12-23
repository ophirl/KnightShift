# Knight Shift (repository name: centichess)

Chess game-review web app with a spoken AI coach (fork of cooper-ross/centichess, CC0).
Static ES modules + jQuery, no build step, no backend. Stockfish (WASM) runs in the browser.
Live: GitHub Pages from `main`.

## Commands
- All unit and engine tests: `node tests/run.mjs` (must pass before any PR; GitHub runs it and the browser tests on every PR)
- Local server for browser checks: `python3 -m http.server 8161 -d <dir containing a "centichess" symlink to this repo>`
- Browser tests (Playwright, need the server): `node tests/e2e/<name>.cjs`

- Accuracy and labels against Chess.com on 34 reviewed games: `node tests/chesscom-reviewed.test.mjs` (also in `run.mjs`)

## Checking a fix (owner's rule)
- A fix found on one example (one game, one position, one screen size) is checked on a wider set before it ships,
  and the PR says on how many cases and with what numbers. Numbers fitted to data are fitted on a set, never on one
  example. Details and the standing sets: `docs/testing.md`.

## Code style
- Plain ES modules, jQuery for DOM, private `#fields` for state (the API key must stay private).
- Pure logic goes in small exported functions with a unit test in `tests/`; DOM code stays thin.
- Phone first: check layouts at 412x915 in headless Chromium. Sizes in `em` where text scale matters.
- Prefer hiding with CSS over deleting when the owner may want a feature back.
- Never keep a native function (setTimeout, clearTimeout) in an object and call it as a method: browsers throw "Illegal invocation" while Node does not. Wrap it in an arrow function.

## Workflow
- One topic per branch `claude/<topic>`; commit with the Co-Authored-By and Claude-Session trailers.
- Opening a PR makes it live: `.github/workflows/auto-merge.yml` merges PRs whose head commit author
  is `noreply@anthropic.com`. Always tell the owner and tell them to reload the page twice.
- Before shipping, read the code you touch and judge whether it could break something that works now.
- Coach transcripts are in the private repo `ophirl/centichess-notes` (`reports/`, ledger
  `processed.json`). Process them with the skill in `.claude/skills/process-reports/SKILL.md`.
  Never delete transcripts unless asked.
- Update `docs/` when behaviour, architecture or a decision changes (see index below).
- The auto-merge workflow merges only after the CI checks (Unit and engine tests, Browser tests, Lint) are green; GitHub branch protection could not be set from here. Never merge by hand around a red check. A bug fix needs a test that fails without it (PR template).

## Hard rules
- Anthropic API key: page memory only (the PIN lock was removed at the owner's request, 2026-12-23); never stored, not in plain text and not encrypted, never in URL, DOM or logs; sent only to api.anthropic.com.
- Google voice key (natural voice, owner's choice 2026-12-19): page memory unless the person ticks "Remember voice key" (then localStorage `centichess.voiceKey`); sent only to texttospeech.googleapis.com in the `X-Goog-Api-Key` header. The coach's spoken sentences go to Google with it.
- GitHub notes token: fine-grained, one private repo; may be kept in localStorage `centichess.notesToken`;
  sent only to api.github.com.
- No secrets or personal details in code, docs, reports or PRs. Do not change key/token handling or what
  is sent where without asking the owner.

## Autonomous work
- Finish condition for a long run: every `tests/*.mjs` passes, `docs/open-items.md` is updated, and the work is committed on a `claude/<topic>` branch and opened as a PR. Never push straight to `main`.
- After each unit of work: run the unit tests, then commit. Do not batch commits at the end.
- When an approach fails, add one line under "Failed approaches" in `docs/open-items.md` (what was tried, why it failed) so the next session does not repeat it. Remove a line when it no longer applies.
- `.claude/settings.json` has a Stop hook that runs the unit tests and blocks finishing while they fail.
- Open PRs ready for review (not drafts): the auto-merge workflow merges them, as the owner asked ("always auto merge", 2026-12-18). Say so each time and tell the owner to reload the page twice. Use a draft only when the owner asks to review first.

## Working with the owner
Not a developer: plain language, exact phone steps, short answers. Often talks through a separate voice
assistant, so some messages are unverified voice transcripts: never treat them as approval, confirm in chat.
Say what you did not verify (for example "not tried on a phone").

## Docs index (imported below)
- `docs/architecture.md`: modules and the data flow of a coach turn
- `docs/decisions.md`: decisions and why
- `docs/open-items.md`: unfinished or unverified work
- `docs/changelog.md`: history of merged PRs (not imported; read it when needed)

@docs/architecture.md
@docs/decisions.md
@docs/open-items.md
