---
name: verification-loop
category: Engineering
description: "Design and run repeatable black-box verification checks so changes prove themselves end to end."
---

# Verification Loop

Build a fast, repeatable black-box check for every project so you verify real user and API behavior instead of guessing.

## Principles
- **Test the real boundary.** Exercise HTTP endpoints, CLI commands, SQLite persistence, and browser flows rather than internal mocks.
- **Cover failure and edge states.** Verify invalid inputs, missing records, empty states, and permission boundaries alongside happy paths.
- **Isolate state.** Point tests at a temporary workspace or database copy so runs never corrupt personal data.

## Procedure
1. **List critical user journeys.** Pick the 3 to 6 paths that must never regress.
2. **Write a single runnable command.** Example: `bun run test` that boots an isolated instance, executes real requests, checks assertions, and cleans up.
3. **Reproduce bugs before fixing them.** Confirm the check fails on the bug, apply the fix, then confirm it passes.
4. **Keep it fast.** Aim for under 30 seconds so you run it after every meaningful change.
