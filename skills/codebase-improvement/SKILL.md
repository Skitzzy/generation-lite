---
name: codebase-improvement
category: Engineering
description: "Run an evidence-gated improvement pass over an existing codebase for clarity, speed, cost, and tests."
---

# Codebase Improvement

Improve an existing repository systematically using four lenses: clarity, speed, resource cost, and test strength.

## Loop: Measure -> Hunt -> Attack -> Verify
1. **Measure a baseline.** Capture build time, test runtime, hot-path latency, or complexity hotspots before editing anything.
2. **Hunt high-signal wins.**
   - **Clarity:** dead code, duplicate sources of truth, deeply nested branches, unclear error handling.
   - **Speed:** N+1 queries, redundant I/O, uncached work in hot loops.
   - **Cost:** oversized payloads, unnecessary background polling, unbounded logs.
   - **Tests:** missing edge-case coverage, flaky assertions, or mocks hiding real behavior.
3. **Ship one focused change at a time.** Keep each improvement small, reversible, and isolated in its own commit.
4. **Prove improvement with numbers.** Re-run the exact baseline check; revert any change that does not measurably help.

## Guardrails
- Never combine sweeping refactors with behavior changes in one step.
- Stop when remaining ideas are cosmetic or lack measurable upside.
