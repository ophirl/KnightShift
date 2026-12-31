# Decision records

An architecture decision record (ADR) is one short page about one big decision. It exists so that months later you
can see why something is the way it is, and what it cost.

**When to write one:** the decision changes what depends on what, where data goes, an outside service, or how the app
is hosted. Screens, wording and coach behaviour go in `docs/decisions.md` instead.

**Rules**
- Number them in order and never reuse a number.
- Status is Proposed, Accepted, or Superseded by a later number. The owner accepts.
- Do not rewrite an accepted record. Write a new one that replaces it, and mark the old one Superseded.

**Template**
```
# N. Title as a decision
Status: Proposed | Accepted (date) | Superseded by N
## Context        what forces the choice
## Decision       what we do
## Consequences   what gets better, and what gets worse
```

| # | Decision | Status |
|---|---|---|
| [1](0001-run-entirely-in-the-browser.md) | Run entirely in the browser | Accepted (written afterwards) |
| [2](0002-chess-logic-does-not-depend-on-ui.md) | Chess logic does not depend on UI | Proposed |
