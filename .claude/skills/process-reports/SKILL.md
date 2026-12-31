---
name: process-reports
description: Work through the coach reports saved in the private notes repo (ophirl/centichess-notes, reports/ folder) that have not been implemented yet, turn them into code fixes in this repo, and record which reports are done so none is handled twice. Use when the user says "process reports" or "implement reports" (or similar: catch up on the coach reports).
---

# Process coach reports

Triggered by the user saying "process reports" or "implement reports".

The coach's "Send report" button saves reports to the private repo `ophirl/centichess-notes`
as `reports/YYYY-MM-DDTHHMM.md`. This skill implements the ones not yet handled and keeps a
ledger so it always knows which is which.

## The ledger

`processed.json` at the root of `ophirl/centichess-notes`:

```json
{ "processed": [
  { "report": "reports/2026-12-13T1239.md", "date": "2026-12-13",
    "outcome": "implemented | no-action | partly | skipped",
    "prs": [28, 29], "summary": "one or two plain sentences" }
] }
```

If the file does not exist, treat the list as empty and create it at the end.
Read it with `gh api repos/ophirl/centichess-notes/contents/processed.json`. Writing through
the API is blocked by the proxy, so update it by cloning the notes repo
(`git clone https://github.com/ophirl/centichess-notes`), editing the file, committing and
`git push`. If that push is refused, tell the user instead of working around it, and list the
outcomes in your report so nothing is lost.

## Steps

1. **List reports**: `gh api repos/ophirl/centichess-notes/contents/reports`. Read the whole list
   (paginate if there are more than 100) and state the total found.
2. **Find the new ones**: every report whose path is not in the ledger. If none, say so and stop.
3. **For each new report, oldest first**:
   - Read it. Newer files are the full, verbatim transcript (PERSON / COACH lines, with a
     board note after each coach reply) with no summary: work out for yourself where the coach
     went wrong, was unclear or was misheard. Older files also hold a coach-written summary.
   - Pull out concrete problems or requests about the app: coach behaviour, wrong claims,
     board commands that failed, UI trouble. Ignore chess content that is not about the app.
   - Check whether the problem is already fixed on `main` before changing anything.
   - Review it, then make the code changes it calls for on a branch named `claude/<topic>`.
   - Test every change before it ships: `for t in tests/*.mjs; do node $t; done` must all pass,
     and for anything visible run the page in headless Chromium (Playwright) and check it. Add a
     test for each bug you fix when practical. If a test fails, fix it or drop that change.
   - Regression check before shipping: do not rely on remembering earlier fixes (a new session
     will not have them). Read the code itself: the files you changed and what they touch (the
     prompt rules in `src/assistant/prompt.js`, the commands, the CSS blocks that style the same
     elements). The app is small, so read as much as needed. Judge whether the change could break
     something that works now, for example a new prompt rule that contradicts another rule, or CSS
     that overrides another block. Say in the PR what you read and concluded. There is
     deliberately no replay test set: only if a regression slips through, tell the user and
     propose a small script that replays saved transcripts through the free checks (rules and
     engine facts, no live coach).
   - Keep every saved transcript; never delete reports unless the user asks. Prefer an `archive/`
     folder to deleting if asked to tidy up.
   - Commit with the usual trailers, push, and open a PR. The owner merges it; merging makes
     it live (auto-merge has been off since PR #197).
   - Record the report in the ledger straight away with its outcome and PR numbers, even when
     the outcome is "no-action", so it is not looked at again.
4. **Report to the user** in plain, short language: how many reports found, how many were new,
   what changed for each, and what was left alone and why.

## Rules

- Never copy secrets (keys, tokens) anywhere. Reports are scrubbed, but check before quoting.
- Do not change coach safety behaviour (key handling, token handling, what is sent where).
- One report's failure must not block the others: mark it `skipped` with the reason and go on.
- Never mark a report `implemented` until its PR has merged.
