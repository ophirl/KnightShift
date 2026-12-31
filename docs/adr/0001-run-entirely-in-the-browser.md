# 1. Run entirely in the browser

Status: Accepted. Written down on 2026-12-31, long after the choice was made. The context is inferred from the code
and README, not from a record of the time.

## Context
Knight Shift is a fork of Centichess, which was already a static site. One person uses and pays for it. Analysis can
run in the browser with Stockfish compiled to WebAssembly.

## Decision
No server and no build step. GitHub Pages serves the files in `main` as they are. The browser talks directly to
Chess.com, Lichess, Google Gemini and GitHub.

## Consequences
- Better: no hosting cost, nothing to keep running, and what is in the repository is what runs.
- Worse: there is nowhere to hide a secret. Each user needs their own Gemini key, and a remembered key sits
  unencrypted in the browser.
- Worse: speed depends on the phone, and GitHub Pages rules out multi-threaded Stockfish.
- Revisit if other people start using the app: a small server could then hold one key and limit its use.
