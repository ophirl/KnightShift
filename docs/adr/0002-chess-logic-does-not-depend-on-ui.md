# 2. Chess logic does not depend on UI

Status: Proposed (2026-12-31)

## Context
Labels, accuracy and facts are the part of the app that must be right. They are easiest to test, and safest to
change, when they know nothing about screens. Today `MoveClassifier.js` imports `EvaluationBar.js` just to use one
formula (`scoreToPercentage`), so work on a screen element can change the analysis. `EvaluationQueue.js` also
updates a progress bar itself.

## Decision
Files in `src/analysis`, `src/classification` and `src/evaluation` do not import from `src/components` and do not
touch the page. The UI calls them, never the other way round. Lint checks the import part on every pull request.

## Consequences
- Better: a design change cannot alter a label, and logic can be tested without a browser.
- Better: the rule is enforced by a tool, so nobody has to remember it.
- Worse: progress has to be passed back through a callback, which is slightly more code.
