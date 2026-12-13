---
name: process-reports
description: Work through the coach reports saved in the private notes repo (ophirl/centichess-notes, reports/ folder) that have not been implemented yet, turn them into code fixes in this repo, and record which reports are done so none is handled twice. Use when the user says to process, implement or catch up on the coach reports.
---

# Process coach reports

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
Read and write it with `gh api repos/ophirl/centichess-notes/contents/processed.json`
(PUT needs the current `sha` when the file exists; content is base64).

## Steps

1. **List reports**: `gh api repos/ophirl/centichess-notes/contents/reports`. Read the whole list
   (paginate if there are more than 100) and state the total found.
2. **Find the new ones**: every report whose path is not in the ledger. If none, say so and stop.
3. **For each new report, oldest first**:
   - Read it (it holds a summary, the coach conversation and the game).
   - Pull out concrete problems or requests about the app: coach behaviour, wrong claims,
     board commands that failed, UI trouble. Ignore chess content that is not about the app.
   - Check whether the problem is already fixed on `main` before changing anything.
   - Implement the fixes on a branch named `claude/<topic>`, run `for t in tests/*.mjs; do node $t; done`,
     commit with the usual trailers, push, and open a PR (a PR from a `noreply@anthropic.com`
     commit auto-merges, so it goes live: say so).
   - Record the report in the ledger straight away with its outcome and PR numbers, even when
     the outcome is "no-action", so it is not looked at again.
4. **Report to the user** in plain, short language: how many reports found, how many were new,
   what changed for each, and what was left alone and why.

## Rules

- Never copy secrets (keys, tokens) anywhere. Reports are scrubbed, but check before quoting.
- Do not change coach safety behaviour (key handling, token handling, what is sent where).
- One report's failure must not block the others: mark it `skipped` with the reason and go on.
- Never mark a report `implemented` until its PR has merged.
