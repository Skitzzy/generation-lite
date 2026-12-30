---
name: ask-then-build
category: Engineering
description: "Surface real architectural trade-offs one at a time and settle them before writing implementation code."
---

# Ask Then Build

Use this workflow whenever a request leaves meaningful architecture, data model, UX, or scope decisions open.

## When to Use
- Building a new feature, migration, or redesign with two or more genuinely distinct approaches.
- Skip for single-path bug fixes or tasks where the user already specified the design.

## Procedure
1. **Read existing code first.** Never ask questions that the repository already answers.
2. **List only high-leverage choices.** Focus on decisions that are expensive to undo: data ownership, API contracts, state storage, failure modes, and boundaries.
3. **Ask one focused question at a time.**
   - Present 2 to 3 concrete options with short trade-offs.
   - Put your recommended option first and explain why in one sentence.
4. **Lock a short decision summary.** Once settled, write a 5-line design summary and start implementing immediately.

## Guardrails
- Do not interrogate the user over trivial naming or formatting choices.
- Default to reversible, simple designs when an option carries low downside.
