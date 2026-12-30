---
name: contribute-upstream
category: Engineering
description: "List open issues, preview privacy-scrubbed bug reports, and open verified PRs on Skitzzy/generation-lite via your own gh auth."
---

# Contribute Upstream

Use this workflow when the user wants to check known bugs, report an issue, or submit a pull request to `https://github.com/Skitzzy/generation-lite` using **their own** GitHub authentication.

## Safety Rules
1. **Always preview before posting.** Run `bun run upstream report-bug` or `bun run upstream open-pr` without `--yes` first, show the exact scrubbed title and body to the user, and wait for explicit confirmation before passing `--yes`.
2. **Never leak personal or local data.** Confirm no usernames, local file paths, private emails, API keys, private IPs, `.env` values, or SQLite files appear in the issue text or git diff.
3. **Use only the user's own GitHub auth.** Verify `gh auth status` belongs to the user before creating an issue or pull request.

## Procedure

### 1. List Open Issues First
Avoid duplicate reports by checking existing issues:
```bash
bun run upstream list-issues --state open --limit 20
```

### 2. File a Privacy-Scrubbed Bug Report
Draft the issue in dry-run preview mode first:
```bash
bun run upstream report-bug \
  --title "Short reproducible summary" \
  --body "Steps to reproduce, OS, Bun version, expected vs actual behavior"
```
Review the printed redactions and exact scrubbed output with the user. Only after the user approves, re-run the exact command with `--yes`.

### 3. Fork, Fix, Verify, and Open a Pull Request
1. Fork `Skitzzy/generation-lite` into the user's own GitHub account (`gh repo fork Skitzzy/generation-lite --remote`) and create a focused feature branch from `main`.
2. Implement the minimal cross-OS fix without introducing external CDN dependencies or local-only hacks.
3. If files under `src/ui/` changed, rebuild the browser bundle with `bun run build:ui`.
4. Run local verification and typechecking:
   ```bash
   bun run verify
   bunx tsc --noEmit
   ```
5. Check `git status` and `git diff` to ensure zero secrets, zero `data/` files, and a clean focused patch.
6. Push the branch to the user's fork, preview the PR with `bun run upstream open-pr --title "..." --body "..."`, and only add `--yes` once the user confirms the preview.
