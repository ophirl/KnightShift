# Centichess

Chess game-review web app with a spoken AI coach (fork of cooper-ross/centichess, CC0).
Static ES modules + jQuery, no build step, no backend. Stockfish (WASM) runs in the browser.
Live: GitHub Pages from `main`.

## Commands
- All unit and engine tests: `node tests/run.mjs` (must pass before any PR; GitHub runs it and the browser tests on every PR)
- Local server for browser checks: `python3 -m http.server 8161 -d <dir containing a "centichess" symlink to this repo>`
- Browser tests (Playwright, need the server): `node tests/e2e/<name>.cjs`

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

## Hard rules
- Anthropic API key: page memory only; never in storage, URL, DOM or logs; sent only to api.anthropic.com.
- GitHub notes token: fine-grained, one private repo; may be kept in localStorage `centichess.notesToken`;
  sent only to api.github.com.
- No secrets or personal details in code, docs, reports or PRs. Do not change key/token handling or what
  is sent where without asking the owner.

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
