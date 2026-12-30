---
name: feature-ab-testing
category: Engineering
description: "Structure reversible A/B experiments with sticky variant selection and clear decision criteria."
---

# Feature A/B Testing

Test competing product or layout ideas safely without turning your codebase into permanent conditional spaghetti.

## Design Checklist
1. **Write the hypothesis first.** State what changes, what metric should move, and the exact threshold to promote or drop the variant.
2. **Use deterministic sticky bucketing.** Assign each local profile or session consistently so the UI never flickers between refreshes.
3. **Support direct variant preview.** Allow a query parameter (such as `?variant=b`) so reviewers can inspect every variant side by side.
4. **Keep the flag surface small.** Isolate variant branching behind a single configuration object.
5. **Clean up after deciding.** Once a winner is chosen, delete the losing branch and remove the experiment flag immediately.
