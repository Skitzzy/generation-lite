# AI Setup Guide — Generation Lite

> **How to use this file:** Open this repository in your AI coding agent (**Claude Code**, **Antigravity**, **Codex**, or **Cursor**) and say:
> *"Read AI-SETUP-GUIDE.md and set up Generation Lite locally on my machine."*

---

## Agent Instructions

Follow these steps in order. Confirm each step passes before moving to the next.

### Step 1 — Check Prerequisites

1. Verify Git and Bun are installed:
   ```bash
   git --version
   bun --version
   ```
2. If `bun` is missing, install it using the official installer for the user's OS:
   - **macOS / Linux:** `curl -fsSL https://bun.sh/install | bash`
   - **Windows (PowerShell):** `powershell -c "irm bun.sh/install.ps1 | iex"`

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
   bun run test
   ```

### Step 3 — Start Generation Lite & Verify Health

1. Start the local server:
   ```bash
   bun run start
   ```
2. Confirm the local API responds with `"ok": true`:
   ```bash
   curl -s http://127.0.0.1:3140/api/health
   ```
3. Tell the user to open **http://127.0.0.1:3140** in their browser.
4. Let them know **16 standalone workflows** are already bundled in `skills/` and searchable from the **Workflows** tab or directly by this AI agent.

### Step 4 — Connect Their Local Brain Folder (Optional)

Ask the user if they already keep Markdown notes (such as an Obsidian vault or a notes folder):
- If yes, set `GENERATION_BRAIN_DIR` to that folder path in their shell profile or `.env` file so `bun run init` and agent workflows point to their existing notes directory without copying files into the cloud.
- If no, use the default local folder created at `data/brain/`.

---

## Step 5 — Optional: Access From Your Phone or iPad

By default, Generation Lite binds strictly to `127.0.0.1:3140` so nothing on the internet can reach it.
If the user asks to reach their own desktop instance from their phone or iPad, walk them through **one** of these two safe options:

### Option A — Tailscale (Fastest Private Mesh, Zero Public Exposure)

1. Install [Tailscale](https://tailscale.com/download) on both the desktop computer and the phone/iPad, signed into the same private Tailscale account.
2. Start Generation Lite bound to the desktop's private Tailscale IP (never `0.0.0.0` on an untrusted Wi-Fi network):
   ```bash
   # Find your Tailscale IPv4 address (100.x.y.z):
   tailscale ip -4
   # Bind Generation Lite to that private Tailscale IP:
   GENERATION_HOST=<your-tailscale-ip> GENERATION_PORT=3140 bun run start
   ```
3. Open `http://<your-tailscale-ip>:3140` on the phone while Tailscale is enabled.

### Option B — Cloudflare Tunnel + Cloudflare Access (Custom HTTPS Domain)

Use this if the user owns a domain on Cloudflare and wants an HTTPS bookmark on their phone protected by email/passkey login.

> **Security rule:** Never expose a bare unauthenticated Cloudflare Tunnel pointing at your personal workspace. Always attach a **Cloudflare Access** policy restricted to your own email address.

1. Install `cloudflared` on the desktop:
   - **macOS:** `brew install cloudflared`
   - **Windows:** `winget install Cloudflare.cloudflared`
   - **Linux:** Follow Cloudflare's official `cloudflared` package instructions.
2. Authenticate and create a named tunnel:
   ```bash
   cloudflared tunnel login
   cloudflared tunnel create generation-lite
   ```
3. Route a subdomain on your domain to the tunnel (for example, `gen.yourdomain.com`):
   ```bash
   cloudflared tunnel route dns generation-lite gen.yourdomain.com
   ```
4. Run the tunnel pointing at local Generation Lite:
   ```bash
   cloudflared tunnel run --url http://127.0.0.1:3140 generation-lite
   ```
5. In the **Cloudflare Zero Trust Dashboard -> Access -> Applications**, create a **Self-hosted** application for `gen.yourdomain.com` with an **Allow** policy matching only the user's own email address.
6. Verify in a private browser window that visiting `https://gen.yourdomain.com` prompts for Cloudflare Access login before loading Generation Lite.

---

## Using Bundled Workflows With Your Agent

Every workflow lives under `skills/<workflow-name>/SKILL.md` with a machine-readable catalog at `skills/INDEX.json`.
When the user asks for help with a task (for example, reviewing UI craft, planning a feature, comparing options, or improving a codebase), check `skills/INDEX.json` first and read the matching `SKILL.md` before starting work.
