---
name: milestone-review
category: Engineering
description: "Execute multi-stage plans as reviewed milestones with an explicit verification gate before moving on."
---

# Milestone Review

Break multi-step projects into discrete milestones so errors are caught early rather than stacked across phases.

## Procedure
1. **Define 2 to 5 concrete milestones.** Each milestone must have a clear deliverable, file scope, and runnable check.
2. **Build one milestone completely.** Keep the diff tightly scoped to the current milestone.
3. **Run an independent review gate.**
   - Inspect the full git diff as a cold reviewer who did not author the changes.
   - Check correctness, edge cases, complexity, error handling, and whether the check genuinely exercises the changed path.
4. **Fix defects before advancing.** Do not start the next milestone while P0 or P1 findings remain open.
5. **Summarize progress.** Record what passed, what changed, and the exact verification output before moving on.

## Done Criteria
- Every milestone passes its own check with clean git status.
- Final integration check passes end to end across all milestones.
