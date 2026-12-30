# Contributing to Generation Lite

Thank you for helping improve Generation Lite. Every user runs Generation Lite locally on their own machine, and anyone can list issues, file bug reports, or open pull requests directly against [`Skitzzy/generation-lite`](https://github.com/Skitzzy/generation-lite) using their own GitHub account.

## Quick Commands

Generation Lite includes a local CLI helper (`src/upstream.ts`) that uses your own `gh` (GitHub CLI) authentication and automatically scrubs local paths, emails, API keys, private IPs, and `.env` secrets before previewing anything.

```bash
# List open upstream issues (uses gh or public GitHub API fallback)
bun run upstream list-issues

# Preview a scrubbed bug report (dry-run by default — nothing is posted until --yes)
bun run upstream report-bug \
  --title "Short description of the issue" \
  --body "Steps to reproduce, OS, and observed behavior"

# Post the reviewed bug report using your own GitHub auth
bun run upstream report-bug --title "..." --body "..." --yes
```

## Opening a Pull Request

1. **Fork and branch** from `main` on `Skitzzy/generation-lite` (or run `gh repo fork Skitzzy/generation-lite --clone`).
2. **Keep changes small and focused.** Avoid unrelated refactors or external runtime dependencies.
3. **Preserve local-first privacy.** Never commit `data/`, SQLite files, `.env` files, tokens, hardcoded user paths, or external CDN links.
4. **Verify locally before opening a PR:**
   ```bash
   bun run verify
   bunx tsc --noEmit
   ```
   If you edited files under `src/ui/`, rebuild the static bundle first with `bun run build:ui`.
5. **Preview and open your PR:**
   ```bash
   # Preview scrubbed PR text + run local verification first
   bun run upstream open-pr --title "Fix: ..." --body "What changed and how it was verified"

   # Submit once the preview looks clean
   bun run upstream open-pr --title "Fix: ..." --body "..." --yes
   ```

## Using Your AI Agent to Contribute

Your AI coding agent can follow [`skills/contribute-upstream/SKILL.md`](./skills/contribute-upstream/SKILL.md) to check existing issues, draft scrubbed bug reports for your approval, and prepare verified PRs with your own `gh` authentication.
