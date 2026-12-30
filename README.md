# Generation Lite

A standalone, 100% local-first personal workspace built on Bun and SQLite. Clone it, boot it on your own computer, and keep every ticket, note, chat log, and workflow completely private on your disk.

## 3-Command Quickstart

Requires [Bun](https://bun.sh) 1.2+ (works on Windows, macOS, and Linux).

```bash
git clone <your-repo-url> generation-lite && cd generation-lite
bun install
bun run start
```

Open **http://127.0.0.1:3140** in your browser.

On first launch, Generation Lite automatically creates a fresh local SQLite database at `data/generation.db` with starter items. You can also run `bun run init` explicitly to initialize the local database and Brain folder before starting the server, or `bun run test` to run the built-in local verification suite.

> **Have an AI coding agent?** Open [AI-SETUP-GUIDE.md](./AI-SETUP-GUIDE.md) and paste it straight to Claude Code, Antigravity, Codex, or Cursor to automate setup and optional phone access.

## What Is Included

- **Local Ticket Board:** Track active, open, review, and completed work across Spaces.
- **Local Orchestrator Chat:** Command-driven workspace assistant (`/status`, `/ticket`, `/note`, `/skills`) running 100% offline.
- **Space Primitives:** Dedicated local note stores for **Brain**, **Health**, **Music**, and **Projects**.
- **16 Bundled General Workflows (`skills/`):** Self-contained engineering, second-brain, writing, research, UI craft, and verification playbooks ready for your AI agent to read and run locally.
- **Local SQLite Privacy:** Zero cloud accounts, zero remote databases, zero telemetry, zero external CDN requests.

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
├── package.json
├── public/          # Pre-built zero-CDN browser bundle (app.js, app.css)
├── skills/          # 16 standalone general workflows (SKILL.md + INDEX.json)
└── src/
    ├── cli-init.ts      # Workspace + SQLite initializer
    ├── db.ts            # Local SQLite store (bun:sqlite)
    ├── orchestrator.ts  # Local chat command dispatcher
    ├── server.ts        # Cross-OS HTTP server + REST API
    ├── skills.ts        # Bundled workflow loader
    ├── verify-local.ts  # Self-contained black-box verification
    └── ui/              # React 19 + @ui-sdk/react interface
```

## License

Released under the [MIT License](./LICENSE).
