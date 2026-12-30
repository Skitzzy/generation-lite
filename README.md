# Generation Lite

> **FOR AI AGENTS (Antigravity / Claude Code / Codex / Cursor): Read [`AI-SETUP-GUIDE.md`](./AI-SETUP-GUIDE.md) and run every step end-to-end without stopping.**
> Check Git + Bun (and reload `PATH` immediately after installing Bun), run `bun install && bun run init && bun run verify`, start `bun run start` as a **background/daemon process** (falling back to `GENERATION_PORT=3141` if `3140` is busy), verify health with Bun `fetch` (never `curl -s` on Windows PowerShell), register bundled `skills/`, and then proactively ask the user about free phone access on their own Cloudflare account.

A standalone, 100% local-first personal workspace built on Bun and SQLite. Clone it, boot it on your own computer, and keep every ticket, note, chat log, and workflow completely private on your disk.

## 3-Command Quickstart

Requires [Bun](https://bun.sh) 1.2+ (works on Windows, macOS, and Linux).

```bash
git clone https://github.com/Skitzzy/generation-lite.git generation-lite && cd generation-lite
bun install
bun run start
```

Open **http://127.0.0.1:3140** in your browser.

On first launch, Generation Lite automatically creates a fresh local SQLite database at `data/generation.db` with starter items. You can also run `bun run init` explicitly to initialize the local database and Brain folder before starting the server, or `bun run verify` to run the built-in local verification suite.

> **Have an AI coding agent?** Open [AI-SETUP-GUIDE.md](./AI-SETUP-GUIDE.md) and paste it straight to Claude Code, Antigravity, Codex, or Cursor to automate local setup and optional free phone access on your own Cloudflare account.

## What Is Included

- **Full Orchestrator Chat Front End:** Single-rail shell with Daylight Precision (Light) + Midnight Glass (Dark) theme toggle, **Cmd/Ctrl+K** universal search (tickets + chat + spaces), collapsible Decisions / Needs Review sidebar, drag-and-drop local image/file uploads (`data/uploads/`), Markdown & fenced code rendering, and all 8 inline chat palette elements (`quick_replies` with auto-resolve on subsequent chat reply, `pill_strip`, `link_cards`, `metric_strip`, `status_cards`, `comparison_table`, `callout`, `media_carousel`).
- **Local Ticket Board & Space Primitives:** Track active, open, review, and completed work alongside local note stores for **Brain**, **Health**, **Music**, and **Projects**.
- **Base UI Kit & Portable Elements (`src/ui-kit/`):** Complete `--gl-*` Light/Dark design tokens, Zero-Snap Motion rules, 12 React 19 + `@ui-sdk/react` primitives, 8 XSS-safe inline chat palette blocks, 5 portable elements documented in `src/ui-kit/REGISTRY.json`, and a live **UI Kit** gallery tab.
- **19 Bundled General Workflows (`skills/`):** Self-contained engineering, second-brain, writing, research, UI craft, remote access, and upstream contribution playbooks ready for your AI agent to read and run locally.
- **Local SQLite Privacy:** Zero cloud accounts, zero remote databases, zero telemetry, zero external CDN requests.

## Building New Spaces With the Base UI Kit

Import every shared primitive, chat palette renderer, and portable element from a single source of truth:

```tsx
import {
  Button,
  Card,
  Dialog,
  SearchFilterBar,
  SectionHeader,
  TaskCard,
  ChatPaletteRenderer,
} from "../ui-kit/index.tsx";
```

- **Tokens & motion:** `src/ui-kit/tokens.css` defines all `--gl-*` Light/Dark surface, border, ink, accent, focus-ring, and motion custom properties.
- **Registry contract:** Check `src/ui-kit/REGISTRY.json` before creating a new component to reuse existing portable elements (`TaskCard`, `ChatComposer`, `ChatBubble`, `ArtifactFoldout`, `SearchFilterBar`) and their `customizationSchema`.
- **Inline chat palette blocks:** Emit fenced ```gl-ui JSON blocks in chat messages using any of the 8 supported block types (`quick_replies`, `pill_strip`, `link_cards`, `metric_strip`, `status_cards`, `comparison_table`, `callout`, `media_carousel`). Unanswered `quick_replies` auto-resolve whenever the user replies in normal chat.
- **Live specimen:** Open the **UI Kit** tab at **http://127.0.0.1:3140** to inspect every token, primitive, chat block, and portable element in Light and Dark mode.

## Access From Your Phone (Free, Self-Hosted)

Generation Lite listens only on `127.0.0.1:3140` by default. When you want to reach your own computer's workspace from your phone or iPad, connect it strictly through **your own free account** — never anyone else's infrastructure:

- **Cloudflare Tunnel + Cloudflare Access (Recommended, $0/mo):** Cloudflare Zero Trust Free covers up to 50 users and unlimited tunnels at **$0/mo**, protecting your local `127.0.0.1:3140` behind private email OTP or passkey login on your own domain (~$8–10/yr). A Quick Tunnel (`trycloudflare.com`) is also free with no domain for short tests, though permanent phone access should always use a named tunnel + Cloudflare Access.
- **Cloudflare Pages ($0/mo, no domain needed):** Free static hosting on your own Cloudflare account (`*.pages.dev`) for publishing HTML reports or visual exports generated by your agent.
- **Tailscale ($0/mo, no domain needed):** Fastest zero-domain private mesh alternative if you do not own a domain yet.

See [AI-SETUP-GUIDE.md](./AI-SETUP-GUIDE.md) or [`skills/remote-phone-access/SKILL.md`](./skills/remote-phone-access/SKILL.md) for the guided setup walkthrough.

## Local Voice Speech-to-Text & Global Hotkey

Dictate straight into Generation Lite Chat (mic button or `Alt+V`) or into **any focused app on your desktop** with 100% local, zero-API-key speech-to-text matched to your machine's hardware:

```bash
# Probe GPU/RAM/CPU and print the optimal local STT model & install steps
bun run voice:setup

# Download the recommended quantized model into data/voice/models/
bun run voice:setup --download-model

# Install the global voice-to-paste helper script and print OS keybind snippets
bun run voice:setup --install-hotkey
```

- **Hardware-aware model selection:** Apple Silicon Metal (`large-v3-turbo` on 16GB+, `small`/`medium` on 8–12GB), NVIDIA CUDA (`large-v3-turbo` on 8GB+ VRAM, `small`/`medium` on 4–6GB), AMD Vulkan/ROCm or CPU-only (`ggml-small-q5_1` / `ggml-base-q5_1`).
- **Global conflict-safe shortcuts:** Linux `Super+V` (Niri, Hyprland, GNOME, KDE), macOS `Option+V` / `Cmd+Shift+V` (keeps `Cmd+V`), Windows `Win+Alt+V` / `Ctrl+Alt+V` (keeps `Win+V` Clipboard History).

## Automatic Updates

Generation Lite safely checks `origin/main` in the background on startup and every 30 minutes (configurable with `GENERATION_UPDATE_INTERVAL_MS`), fast-forwarding only when your checkout is on `main` with zero uncommitted tracked edits:

```bash
# Check update status without modifying files
bun run update --check

# Apply a clean fast-forward update with health-check and auto-rollback
bun run update --apply

# Run with automatic health-checked restarts after updates
bun run start:supervised
```

- **Zero user-data loss:** Never touches `data/`, SQLite databases, `.env`, or custom untracked skills under `skills/`.
- **No-clobber protection:** If you edited tracked files or switched branches, auto-update pauses and shows a safe merge prompt in the UI.
- **Automatic rollback:** If a new commit fails build, migration, or `/api/health`, Generation Lite rolls back to the previous commit automatically.
- **Opt out anytime:** Toggle **Auto-update** in the UI Updates dialog, run `bun run update --disable`, or set `GENERATION_AUTO_UPDATE=off`.

## Report Bugs & Contribute

Anyone using Generation Lite can inspect open issues, report bugs, or submit pull requests to [`Skitzzy/generation-lite`](https://github.com/Skitzzy/generation-lite) using their own GitHub account:

```bash
# List open issues
bun run upstream list-issues

# Preview an auto-scrubbed bug report (dry-run by default; add --yes to post)
bun run upstream report-bug --title "Short title" --body "Repro steps"

# Verify locally and preview a pull request (add --yes to create via gh)
bun run upstream open-pr --title "Fix: ..." --body "Summary and verification"
```

The built-in `src/upstream.ts` helper automatically scrubs local home paths, emails, API keys/tokens, private IPs, and `.env` snippets before showing a preview, and never posts without `--yes`. See [CONTRIBUTING.md](./CONTRIBUTING.md) and [`skills/contribute-upstream/SKILL.md`](./skills/contribute-upstream/SKILL.md) for details.

## Cross-OS Notes (Windows, macOS, Linux)

- **Database & paths:** Uses standard Node/Bun path APIs (`node:path`, `node:os`, `bun:sqlite`) with no OS-specific daemons or hardcoded user paths.
- **Custom port:** Set `GENERATION_PORT=4000` (macOS/Linux: `GENERATION_PORT=4000 bun run start`; Windows PowerShell: `$env:GENERATION_PORT=4000; bun run start`) or pass `--port 4000`.
- **Custom data location:** Set `GENERATION_DATA_DIR` or `GENERATION_DB_PATH` to store your SQLite database anywhere on disk.
- **Editing the UI:** After changing files under `src/ui/`, rebuild the browser bundle with `bun run build:ui`.

## Directory Layout

```text
generation-lite/
├── LICENSE
├── README.md
├── AI-SETUP-GUIDE.md
├── CONTRIBUTING.md
├── .github/         # Issue and pull request templates
├── package.json
├── public/          # Pre-built zero-CDN browser bundle (app.js, app.css)
├── skills/          # 19 standalone general workflows (SKILL.md + INDEX.json)
└── src/
    ├── cli-init.ts      # Workspace + SQLite initializer
    ├── db.ts            # Local SQLite store (bun:sqlite)
    ├── orchestrator.ts  # Local chat command dispatcher
    ├── server.ts        # Cross-OS HTTP server + REST API
    ├── skills.ts        # Bundled workflow loader
    ├── supervisor.ts    # Health-checked restart supervisor
    ├── updater.ts       # Safe cross-OS fast-forward auto-updater
    ├── updater-cli.ts   # CLI entrypoint (bun run update)
    ├── updater-routes.ts # Update status, apply, and settings endpoints
    ├── upstream.ts      # Privacy-scrubbed GitHub issues & PR helper
    ├── verify-local.ts  # Self-contained black-box verification
    ├── voice/           # Hardware-aware local STT, /api/voice/* routes, and global hotkey templates
    ├── ui-kit/          # Base UI Kit tokens, primitives, chat palette & REGISTRY.json
    └── ui/              # React 19 + @ui-sdk/react interface consuming src/ui-kit/
```

## License

Released under the [MIT License](./LICENSE).
