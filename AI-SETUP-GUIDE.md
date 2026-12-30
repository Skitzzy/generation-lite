# AI Setup Guide — Generation Lite

> **How to use this file:** Open this repository in your AI coding agent (**Claude Code**, **Antigravity**, **Codex**, or **Cursor**) and say:
> *"Read AI-SETUP-GUIDE.md and set up Generation Lite locally on my machine."*

---

## Agent Instructions

Follow these steps end-to-end in order without stopping. Confirm each step passes before moving to the next.

### Step 1 — Check Prerequisites (Windows PowerShell, macOS, Linux)

1. Verify Git and Bun are installed:
   ```bash
   git --version
   bun --version
   ```
2. If `git` is missing, install it for the user's OS (`winget install Git.Git` on Windows, `xcode-select --install` or `brew install git` on macOS, or the system package manager on Linux).
3. If `bun` is missing, install it using the official installer for the user's OS:
   - **macOS / Linux:** `curl -fsSL https://bun.sh/install | bash`
   - **Windows (PowerShell):** `powershell -c "irm bun.sh/install.ps1 | iex"`
4. **Reload `PATH` immediately after installing Bun** so subsequent commands find `bun` in the same shell session (add `~/.bun/bin` on macOS/Linux or `$env:USERPROFILE\.bun\bin` on Windows):
   - **macOS / Linux:** `export PATH="$HOME/.bun/bin:$PATH"`
   - **Windows (PowerShell):** `$env:PATH = "$env:USERPROFILE\.bun\bin;$env:PATH"`
5. Re-run `git --version` and `bun --version` to confirm both tools respond cleanly.

### Step 2 — Install & Initialize Local SQLite Workspace

1. Install dependencies (optional for running pre-built assets, required if editing UI):
   ```bash
   bun install
   ```
2. Initialize the fresh local SQLite database (`data/generation.db`) and default Brain folder:
   ```bash
   bun run init
   ```
3. Run the built-in black-box verification script to confirm everything works on this OS:
   ```bash
   bun run verify
   ```

### Step 3 — Start Generation Lite in Background & Verify Health (Cross-OS)

1. Start Generation Lite as a **background / daemon process** so it never blocks your terminal shell:
   - **AI agent with background/daemon mode (Antigravity / Claude Code / Codex):** Launch `bun run start` with background/daemon execution enabled.
   - **macOS / Linux shell:** `mkdir -p logs && nohup bun run start > logs/server.log 2>&1 &`
   - **Windows (PowerShell):** `Start-Process -WindowStyle Hidden -FilePath bun -ArgumentList "run","start"`
2. **Port fallback if `3140` is already in use:** Start on port `3141` instead:
   - **macOS / Linux:** `GENERATION_PORT=3141 bun run start`
   - **Windows (PowerShell):** `$env:GENERATION_PORT=3141; bun run start`
3. Confirm the local API responds with `"ok":true` using Bun's cross-OS `fetch` (do **not** use `curl -s`, which aliases to `Invoke-WebRequest` on Windows PowerShell):
   ```bash
   bun -e "console.log(await (await fetch('http://127.0.0.1:3140/api/health')).text())"
   ```
   *(If you fell back to port `3141`, replace `3140` with `3141` in the URL above.)*
4. Tell the user to open **http://127.0.0.1:3140** (or their fallback port) in their browser.
5. **Register the 19 bundled skills for your AI agent:**
   - Every workflow lives under `skills/<name>/SKILL.md` with a machine-readable catalog at `skills/INDEX.json`.
   - **Antigravity:** Copy (or link) the `skills/*` folders into the project's `.agents/skills/` directory or your global `~/.gemini/antigravity/skills/` directory so Antigravity discovers all 19 skills automatically:
     - **macOS / Linux:** `mkdir -p .agents/skills && cp -R skills/*/ .agents/skills/` (or copy into `~/.gemini/antigravity/skills/`)
     - **Windows (PowerShell):** `New-Item -ItemType Directory -Force .agents\skills | Out-Null; Get-ChildItem skills -Directory | ForEach-Object { Copy-Item $_.FullName -Destination .agents\skills -Recurse -Force }`
   - **Claude Code / Codex / Cursor:** Point the agent at `skills/INDEX.json` and read `skills/<name>/SKILL.md` before starting matching tasks.

### Step 4 — Connect Their Local Brain Folder (Optional)

Ask the user if they already keep Markdown notes (such as an Obsidian vault or a notes folder):
- If yes, set `GENERATION_BRAIN_DIR` to that folder path in their shell profile or `.env` file so `bun run init` and agent workflows point to their existing notes directory without copying files into the cloud.
- If no, use the default local folder created at `data/brain/`.

---

## Step 5 — Interactive Prompt: Free Own-Cloudflare Phone Access & Static Publishing

**Mandatory onboarding question:** Once local health passes, proactively ask the user:

> *"Want to access your local Generation Lite from your phone using your own free Cloudflare account?"*

Explain these exact facts clearly before configuring anything:
- **Zero shared infrastructure:** Everything connects strictly to **the user's own Cloudflare account** (or their own Tailscale account) — never anyone else's account, tunnel, or domain.
- **What is free ($0/mo):**
  - **Cloudflare Tunnel (`cloudflared`) + Cloudflare Zero Trust Access:** **$0/mo** on Cloudflare's Free plan (up to **50 users**, unlimited tunnels, email OTP or passkey login protecting local `http://127.0.0.1:3140`).
  - **Cloudflare Pages:** **$0/mo** static hosting on your own Cloudflare account (`*.pages.dev`, no custom domain required) for publishing shareable HTML reports, decks, or static exports created by your agent.
  - **Domain note:** A permanent custom HTTPS URL with Cloudflare Access email OTP login uses the user's own domain on Cloudflare (~$8–10/yr). For quick temporary testing with no domain, `cloudflared tunnel --url http://127.0.0.1:3140` creates a free temporary `trycloudflare.com` Quick Tunnel — warn the user **never** to leave an unauthenticated Quick Tunnel running permanently.
  - **Zero-domain private alternative:** **Tailscale** is **$0/mo** with no domain required and gives fast private phone-to-PC access over a private WireGuard mesh.

If the user says yes, read [`skills/remote-phone-access/SKILL.md`](./skills/remote-phone-access/SKILL.md) and walk them through their chosen path:

### Option A — Own Cloudflare Tunnel + Cloudflare Access (Recommended Permanent HTTPS Phone Access)

> **Security rule:** Never expose a bare unauthenticated tunnel pointing at your personal workspace. Always attach a **Cloudflare Access** policy restricted to the user's own email address.

1. Have the user sign into **their own** free Cloudflare account at `https://dash.cloudflare.com`.
2. Install `cloudflared` on the desktop:
   - **macOS:** `brew install cloudflared`
   - **Windows:** `winget install Cloudflare.cloudflared`
   - **Linux:** Follow Cloudflare's official `cloudflared` package instructions.
3. Authenticate against the user's own Cloudflare account and create a named tunnel:
   ```bash
   cloudflared tunnel login
   cloudflared tunnel create generation-lite
   ```
4. Route a subdomain on the user's own domain (for example, `gen.yourdomain.com`):
   ```bash
   cloudflared tunnel route dns generation-lite gen.yourdomain.com
   ```
5. Run the tunnel pointing at local Generation Lite:
   ```bash
   cloudflared tunnel run --url http://127.0.0.1:3140 generation-lite
   ```
6. In the user's **Cloudflare Zero Trust Dashboard -> Access -> Applications** (Free tier, up to 50 users), create a **Self-hosted** application for `gen.yourdomain.com` with an **Allow** policy matching only the user's own email address (Email OTP or passkey).
7. Verify in a private browser window on the phone that visiting `https://gen.yourdomain.com` prompts for Cloudflare Access login before loading Generation Lite.

### Option B — Own Cloudflare Pages (Free $0/mo Static Reports & Exports)

Use this whenever the user wants a free shareable HTTPS URL for static HTML pages, research reports, or exports without buying a domain:

1. Authenticate Wrangler against the user's own free Cloudflare account:
   ```bash
   bunx wrangler login
   ```
2. Deploy a static export folder (never deploy `data/` or `.env`):
   ```bash
   bunx wrangler pages deploy ./dist --project-name my-reports
   ```
3. Optionally protect static previews behind Cloudflare Access on the user's own Zero Trust dashboard if the content is private.

### Option C — Tailscale (Fastest Free Zero-Domain Private Mesh)

1. Install [Tailscale](https://tailscale.com/download) on both the desktop computer and the phone/iPad, signed into the user's own private Tailscale account.
2. Start Generation Lite bound to the desktop's private Tailscale IP (never `0.0.0.0` on untrusted Wi-Fi):
   ```bash
   tailscale ip -4
   GENERATION_HOST=<your-tailscale-ip> GENERATION_PORT=3140 bun run start
   ```
3. Open `http://<your-tailscale-ip>:3140` on the phone while Tailscale is connected.

---

## Step 6 — Optional Local Voice Speech-to-Text & Global Hotkey

Proactively ask the user after setup:

> *"Want to enable 100% local speech-to-text tuned to your hardware with a global Super+V / Option+V / Win+Alt+V dictation shortcut?"*

If yes, read [`skills/local-voice-stt/SKILL.md`](./skills/local-voice-stt/SKILL.md) and run:

```bash
# Detect hardware (Apple Silicon Metal, NVIDIA CUDA, AMD Vulkan, or CPU) and recommended model
bun run voice:setup

# Download the quantized local model (zero API keys)
bun run voice:setup --download-model

# Generate the global voice-to-paste script + OS keybind snippets (Niri/Hyprland/GNOME/KDE, macOS, Windows)
bun run voice:setup --install-hotkey
```

---

## Step 7 — Report Bugs or Contribute Upstream (Optional)

If the user hits a bug or wants to contribute an improvement to `Skitzzy/generation-lite`, use the built-in `upstream` helper (which scrubs local paths, emails, API keys, and private IPs before previewing) and follow [`skills/contribute-upstream/SKILL.md`](./skills/contribute-upstream/SKILL.md):

```bash
# Check existing open issues first
bun run upstream list-issues

# Preview a scrubbed bug report before asking the user to approve --yes
bun run upstream report-bug --title "Short summary" --body "Repro details"
```

---

## Using Bundled Workflows & Base UI Kit With Your Agent

Every workflow lives under `skills/<workflow-name>/SKILL.md` with a machine-readable catalog at `skills/INDEX.json`.
When building new Spaces, views, or widgets for the user:
1. Read `src/ui-kit/REGISTRY.json` first and import primitives, chat palette blocks, and portable elements from `src/ui-kit/index.tsx` instead of duplicating CSS or raw HTML controls.
2. Style with `--gl-*` tokens from `src/ui-kit/tokens.css` so Light (Daylight Precision) and Dark (Midnight Glass) polarity stay automatic.
3. Emit structured chat responses inside fenced ```gl-ui JSON blocks (`quick_replies`, `pill_strip`, `link_cards`, `metric_strip`, `status_cards`, `comparison_table`, `callout`, `media_carousel`).
4. After UI edits, run `bun run build:ui` and inspect the live **UI Kit** tab alongside your Space at desktop (`1440x900`) and mobile (`390x844`).
5. When starting any task (UI craft, phone access, upstream bug reports, planning, or comparisons), check `skills/INDEX.json` and read the matching `SKILL.md` first.
