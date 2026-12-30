---
name: user-flow-design
category: Design
description: "Map real user journeys from first-run entry through edge cases and verify every interactive state end to end."
---

# User Flow Design

Design features around real end-to-end tasks rather than isolated screens.

## Stages
1. **Name the user and goal.** Write one sentence describing who is using the flow and what finished looks like.
2. **Trace every state.** Cover first-run empty state, loading, normal populated state, validation errors, destructive confirmations, and recovery.
3. **Minimize steps and friction.** Keep defaults sensible, make primary actions obvious, and avoid forcing extra modal hops.
4. **Wire real persistence early.** Connect the flow to the actual local database or API as soon as the skeleton works.
5. **Walk the flow end to end.** Test keyboard navigation, mobile ergonomics, refresh persistence, and error recovery before calling it done.
