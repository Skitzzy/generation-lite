---
name: theory-of-mind
category: Engineering
description: "Author code, docs, and handoffs so a cold reader has every needed fact without hidden session history."
---

# Theory of Mind

Write every artifact for the person or agent who will read it next with zero memory of your current session.

## Core Rules
1. **Assume zero hidden context.** Every file, comment, README, and ticket update must make sense on its own.
2. **Keep history out of product files.** Put change rationale, rejected drafts, and issue numbers in commit messages or PR descriptions, not inline code comments or user-facing UI text.
3. **State invariants directly.** Explain *why* a constraint exists today rather than referencing a past refactor.
4. **Cut dead leftovers.** Delete unused compatibility shims, commented-out blocks, and obsolete notes instead of leaving tombstones.

## Self-Check Before Finishing
- Could a new contributor understand this file in two minutes without reading chat logs?
- Are all commands, paths, and assumptions explicit and verified?
