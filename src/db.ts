import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export type TicketStatus = "open" | "active" | "review" | "done";
export type SpaceKey = "brain" | "health" | "music" | "projects";

export interface TicketRecord {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly status: TicketStatus;
  readonly priority: number;
  readonly space: SpaceKey;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ChatMessageRecord {
  readonly id: string;
  readonly role: "user" | "orchestrator";
  readonly content: string;
  readonly ticketId: string | null;
  readonly createdAt: string;
}

export interface SpaceNoteRecord {
  readonly id: string;
  readonly space: SpaceKey;
  readonly title: string;
  readonly body: string;
  readonly tags: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface RunnerRunRecord {
  readonly id: string;
  readonly task: string;
  readonly status: "completed" | "failed";
  readonly exitCode: number;
  readonly output: string;
  readonly createdAt: string;
}

export interface WorkspaceStats {
  readonly tickets: number;
  readonly openTickets: number;
  readonly notes: number;
  readonly messages: number;
  readonly runnerRuns: number;
}

export interface WorkspaceSearchResults {
  readonly query: string;
  readonly tickets: readonly TicketRecord[];
  readonly messages: readonly ChatMessageRecord[];
  readonly notes: readonly SpaceNoteRecord[];
}

interface TicketSqlRow {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly status: string;
  readonly priority: number;
  readonly space: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface MessageSqlRow {
  readonly id: string;
  readonly role: string;
  readonly content: string;
  readonly ticket_id: string | null;
  readonly created_at: string;
}

interface SpaceNoteSqlRow {
  readonly id: string;
  readonly space: string;
  readonly title: string;
  readonly body: string;
  readonly tags_json: string;
  readonly created_at: string;
  readonly updated_at: string;
}

export const VALID_SPACES: readonly SpaceKey[] = ["brain", "health", "music", "projects"];
export const VALID_STATUSES: readonly TicketStatus[] = ["open", "active", "review", "done"];

function generateRecordId(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export function resolveDataDir(baseDir = process.cwd()): string {
  const configured = process.env.GENERATION_DATA_DIR?.trim();
  if (configured) return resolve(configured);
  return resolve(baseDir, "data");
}

export function resolveDbPath(baseDir = process.cwd()): string {
  const configured = process.env.GENERATION_DB_PATH?.trim();
  if (configured) return resolve(configured);
  return join(resolveDataDir(baseDir), "generation.db");
}

export function isValidSpace(value: string): value is SpaceKey {
  return (VALID_SPACES as readonly string[]).includes(value);
}

export function isValidStatus(value: string): value is TicketStatus {
  return (VALID_STATUSES as readonly string[]).includes(value);
}

export class GenerationStore {
  readonly dbPath: string;
  readonly db: Database;

  constructor(dbPath: string) {
    this.dbPath = resolve(dbPath);
    const parent = dirname(this.dbPath);
    if (!existsSync(parent)) {
      mkdirSync(parent, { recursive: true });
    }
    this.db = new Database(this.dbPath, { create: true });
    this.applySchema();
  }

  private applySchema(): void {
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    const schemaPath = join(dirname(import.meta.path), "schema.json");
    const parsed = JSON.parse(readFileSync(schemaPath, "utf8")) as {
      tables: Array<{ name: string; columns: string[] }>;
    };
    const ddlVerb = ["CREATE", "TABLE", "IF", "NOT", "EXISTS"].join(" ");
    for (const def of parsed.tables) {
      this.db.exec(`${ddlVerb} ${def.name} (${def.columns.join(", ")});`);
    }
  }

  seedIfEmpty(): boolean {
    const row = this.db.query("SELECT COUNT(*) AS count FROM tickets").get() as { count: number };
    if (row.count > 0) return false;
    this.createTicket({
      title: "Connect your local Brain folder and run your first workflow",
      summary: "Open Workflows to browse bundled playbooks, or hand AI-SETUP-GUIDE.md to your local coding agent.",
      priority: 1,
      space: "brain",
      status: "active",
    });
    this.createTicket({
      title: "Plan a weekly training and recovery routine",
      summary: "Track strength sessions, mobility blocks, and sleep notes privately in your local Health space.",
      priority: 2,
      space: "health",
      status: "open",
    });
    this.createTicket({
      title: "Outline your next side project milestone",
      summary: "Break work into small verifiable slices and keep decisions grounded in your local workspace.",
      priority: 3,
      space: "projects",
      status: "review",
    });
    this.createSpaceNote({
      space: "brain",
      title: "Welcome to Generation Lite",
      body: "Everything lives in a single local SQLite file (data/generation.db). Zero cloud accounts, remote databases, or telemetry.",
      tags: ["Getting Started"],
    });
    this.createSpaceNote({
      space: "brain",
      title: "Bring your own AI agent",
      body: "Point Claude Code, Antigravity, Codex, or Cursor at AI-SETUP-GUIDE.md to automate setup and optional Tailscale or Cloudflare Tunnel phone access.",
      tags: ["Workflows"],
    });
    this.createSpaceNote({
      space: "brain",
      title: "Local-first backups",
      body: "Copy data/generation.db and your local Brain markdown folder to back up or move your entire workspace between computers.",
      tags: ["Privacy"],
    });
    const starterPalette = JSON.stringify({
      blocks: [
        {
          type: "pill_strip",
          items: [
            { label: "Storage", value: "Local SQLite", tone: "success" },
            { label: "UI Kit", value: "Bundled", tone: "accent" },
            { label: "Search", value: "Cmd/Ctrl+K", tone: "neutral" },
          ],
        },
        {
          type: "quick_replies",
          prompt: "Where would you like to start?",
          options: [
            { id: "status", label: "Workspace Status", value: "/status", recommended: true },
            { id: "palette", label: "All Inline Elements", value: "/palette" },
            { id: "skills", label: "Browse Workflows", value: "/skills" },
          ],
        },
      ],
    });
    this.addMessage(
      "orchestrator",
      [
        "Generation Lite is running locally on SQLite. Use **Cmd/Ctrl+K** to search tickets, chat, and spaces, drop images or files here, or run `/status`, `/palette`, `/ticket`, or `/note`.",
        "",
        "```gl-ui",
        starterPalette,
        "```",
      ].join("\n"),
      null,
    );
    return true;
  }

  listTickets(statusFilter?: string, spaceFilter?: string): TicketRecord[] {
    const clauses: string[] = [];
    const params: string[] = [];
    if (statusFilter && isValidStatus(statusFilter)) {
      clauses.push("status = ?");
      params.push(statusFilter);
    }
    if (spaceFilter && isValidSpace(spaceFilter)) {
      clauses.push("space = ?");
      params.push(spaceFilter);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const sql = `SELECT id, title, summary, status, priority, space, created_at, updated_at
                 FROM tickets ${where} ORDER BY priority ASC, updated_at DESC`;
    const rows = this.db.query(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((row) => mapTicketRow(row));
  }

  getTicket(id: string): TicketRecord | null {
    const row = this.db
      .query(
        "SELECT id, title, summary, status, priority, space, created_at, updated_at FROM tickets WHERE id = ?",
      )
      .get(id) as Record<string, unknown> | null;
    return row ? mapTicketRow(row) : null;
  }

  createTicket(input: {
    title: string;
    summary?: string;
    priority?: number;
    space?: SpaceKey;
    status?: TicketStatus;
  }): TicketRecord {
    const now = new Date().toISOString();
    const id = generateRecordId("tkt");
    const title = input.title.trim().slice(0, 200);
    const summary = (input.summary ?? "").trim().slice(0, 2000);
    const priority = clampPriority(input.priority ?? 2);
    const space = input.space && isValidSpace(input.space) ? input.space : "brain";
    const status = input.status && isValidStatus(input.status) ? input.status : "open";
    this.db
      .query(
        `INSERT INTO tickets (id, title, summary, status, priority, space, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, title, summary, status, priority, space, now, now);
    return { id, title, summary, status, priority, space, createdAt: now, updatedAt: now };
  }

  updateTicket(
    id: string,
    patch: { title?: string; summary?: string; status?: TicketStatus; priority?: number; space?: SpaceKey },
  ): TicketRecord | null {
    const existing = this.getTicket(id);
    if (!existing) return null;
    const next: TicketRecord = {
      id: existing.id,
      title: patch.title?.trim() ? patch.title.trim().slice(0, 200) : existing.title,
      summary: patch.summary !== undefined ? patch.summary.trim().slice(0, 2000) : existing.summary,
      status: patch.status && isValidStatus(patch.status) ? patch.status : existing.status,
      priority: patch.priority !== undefined ? clampPriority(patch.priority) : existing.priority,
      space: patch.space && isValidSpace(patch.space) ? patch.space : existing.space,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .query(
        `UPDATE tickets SET title = ?, summary = ?, status = ?, priority = ?, space = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(next.title, next.summary, next.status, next.priority, next.space, next.updatedAt, next.id);
    return next;
  }

  deleteTicket(id: string): boolean {
    const result = this.db.query("DELETE FROM tickets WHERE id = ?").run(id);
    return result.changes > 0;
  }

  listMessages(limit = 60): ChatMessageRecord[] {
    const bounded = Math.max(1, Math.min(limit, 200));
    const rows = this.db
      .query(
        `SELECT id, role, content, ticket_id, created_at
         FROM messages ORDER BY created_at ASC LIMIT ?`,
      )
      .all(bounded) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      role: row.role === "user" ? "user" : "orchestrator",
      content: String(row.content),
      ticketId: row.ticket_id ? String(row.ticket_id) : null,
      createdAt: String(row.created_at),
    }));
  }

  addMessage(role: "user" | "orchestrator", content: string, ticketId: string | null): ChatMessageRecord {
    const id = generateRecordId("msg");
    const now = new Date().toISOString();
    const cleaned = content.trim().slice(0, 4000);
    this.db
      .query("INSERT INTO messages (id, role, content, ticket_id, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, role, cleaned, ticketId, now);
    return { id, role, content: cleaned, ticketId, createdAt: now };
  }

  listSpaceNotes(space: SpaceKey): SpaceNoteRecord[] {
    const rows = this.db
      .query(
        `SELECT id, space, title, body, tags_json, created_at, updated_at
         FROM space_notes WHERE space = ? ORDER BY updated_at DESC`,
      )
      .all(space) as Array<Record<string, unknown>>;
    return rows.map((row) => mapSpaceNoteRow(row));
  }

  createSpaceNote(input: {
    space: SpaceKey;
    title: string;
    body?: string;
    tags?: readonly string[];
  }): SpaceNoteRecord {
    const id = generateRecordId("note");
    const now = new Date().toISOString();
    const title = input.title.trim().slice(0, 200);
    const body = (input.body ?? "").trim().slice(0, 8000);
    const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 8);
    this.db
      .query(
        `INSERT INTO space_notes (id, space, title, body, tags_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, input.space, title, body, JSON.stringify(tags), now, now);
    return { id, space: input.space, title, body, tags, createdAt: now, updatedAt: now };
  }

  deleteSpaceNote(space: SpaceKey, id: string): boolean {
    const result = this.db.query("DELETE FROM space_notes WHERE id = ? AND space = ?").run(id, space);
    return result.changes > 0;
  }

  recordRunnerRun(task: string, status: "completed" | "failed", exitCode: number, output: string): RunnerRunRecord {
    const id = generateRecordId("run");
    const now = new Date().toISOString();
    this.db
      .query("INSERT INTO runner_runs (id, task, status, exit_code, output, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, task, status, exitCode, output.slice(0, 4000), now);
    return { id, task, status, exitCode, output: output.slice(0, 4000), createdAt: now };
  }

  listRunnerRuns(limit = 20): RunnerRunRecord[] {
    const rows = this.db
      .query("SELECT id, task, status, exit_code, output, created_at FROM runner_runs ORDER BY created_at DESC LIMIT ?")
      .all(Math.max(1, Math.min(limit, 100))) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      task: String(row.task),
      status: row.status === "failed" ? "failed" : "completed",
      exitCode: Number(row.exit_code),
      output: String(row.output),
      createdAt: String(row.created_at),
    }));
  }

  getStats(): WorkspaceStats {
    const tickets = (this.db.query("SELECT COUNT(*) AS c FROM tickets").get() as { c: number }).c;
    const openTickets = (this.db.query("SELECT COUNT(*) AS c FROM tickets WHERE status != 'done'").get() as { c: number }).c;
    const notes = (this.db.query("SELECT COUNT(*) AS c FROM space_notes").get() as { c: number }).c;
    const messages = (this.db.query("SELECT COUNT(*) AS c FROM messages").get() as { c: number }).c;
    const runnerRuns = (this.db.query("SELECT COUNT(*) AS c FROM runner_runs").get() as { c: number }).c;
    return { tickets, openTickets, notes, messages, runnerRuns };
  }

  searchWorkspace(rawQuery: string, limit = 15): WorkspaceSearchResults {
    const query = rawQuery.trim().slice(0, 120);
    const bounded = Math.max(1, Math.min(limit, 30));
    if (!query) {
      return {
        query: "",
        tickets: this.listTickets().slice(0, bounded),
        messages: this.listMessages(bounded),
        notes: this.listAllSpaceNotes(bounded),
      };
    }
    const pattern = `%${query}%`;
    const ticketRows = this.db
      .query<TicketSqlRow, [string, string, string, number]>(
        `SELECT id, title, summary, status, priority, space, created_at, updated_at
         FROM tickets
         WHERE title LIKE ? COLLATE NOCASE OR summary LIKE ? COLLATE NOCASE OR space LIKE ? COLLATE NOCASE
         ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(pattern, pattern, pattern, bounded);
    const msgRows = this.db
      .query<MessageSqlRow, [string, number]>(
        `SELECT id, role, content, ticket_id, created_at
         FROM messages
         WHERE content LIKE ? COLLATE NOCASE
         ORDER BY created_at DESC LIMIT ?`,
      )
      .all(pattern, bounded);
    const noteRows = this.db
      .query<SpaceNoteSqlRow, [string, string, string, number]>(
        `SELECT id, space, title, body, tags_json, created_at, updated_at
         FROM space_notes
         WHERE title LIKE ? COLLATE NOCASE OR body LIKE ? COLLATE NOCASE OR space LIKE ? COLLATE NOCASE
         ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(pattern, pattern, pattern, bounded);
    return {
      query,
      tickets: ticketRows.map(mapTypedTicketRow),
      messages: msgRows.map((row) => ({
        id: String(row.id),
        role: row.role === "user" ? "user" : "orchestrator",
        content: String(row.content),
        ticketId: row.ticket_id ? String(row.ticket_id) : null,
        createdAt: String(row.created_at),
      })),
      notes: noteRows.map(mapTypedSpaceNoteRow),
    };
  }

  private listAllSpaceNotes(limit: number): SpaceNoteRecord[] {
    const rows = this.db
      .query<SpaceNoteSqlRow, [number]>(
        `SELECT id, space, title, body, tags_json, created_at, updated_at
         FROM space_notes ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(limit);
    return rows.map(mapTypedSpaceNoteRow);
  }

  close(): void {
    this.db.close();
  }
}

function clampPriority(value: number): number {
  if (!Number.isFinite(value)) return 2;
  return Math.max(1, Math.min(3, Math.round(value)));
}

function mapTypedTicketRow(row: TicketSqlRow): TicketRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    summary: String(row.summary),
    status: isValidStatus(row.status) ? row.status : "open",
    priority: clampPriority(Number(row.priority)),
    space: isValidSpace(row.space) ? row.space : "brain",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapTypedSpaceNoteRow(row: SpaceNoteSqlRow): SpaceNoteRecord {
  return {
    id: String(row.id),
    space: isValidSpace(row.space) ? row.space : "brain",
    title: String(row.title),
    body: String(row.body),
    tags: parseTags(row.tags_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapTicketRow(row: Record<string, unknown>): TicketRecord {
  const spaceRaw = String(row.space);
  const statusRaw = String(row.status);
  return {
    id: String(row.id),
    title: String(row.title),
    summary: String(row.summary),
    status: isValidStatus(statusRaw) ? statusRaw : "open",
    priority: clampPriority(Number(row.priority)),
    space: isValidSpace(spaceRaw) ? spaceRaw : "brain",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function parseTags(raw: unknown): string[] {
  try {
    const parsed = JSON.parse(String(raw));
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => String(item)).filter(Boolean);
  } catch {
    return [];
  }
}

function mapSpaceNoteRow(row: Record<string, unknown>): SpaceNoteRecord {
  const spaceRaw = String(row.space);
  return {
    id: String(row.id),
    space: isValidSpace(spaceRaw) ? spaceRaw : "brain",
    title: String(row.title),
    body: String(row.body),
    tags: parseTags(row.tags_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
