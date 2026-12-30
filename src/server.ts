import { existsSync, readFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { join, resolve } from "node:path";
import { GenerationStore, isValidSpace, isValidStatus, resolveDbPath } from "./db.ts";
import { processOrchestratorMessage } from "./orchestrator.ts";
import { listBundledSkills, readBundledSkill } from "./skills.ts";
import { createUpdateController, RESTART_EXIT_CODE, type UpdateController } from "./updater.ts";
import { handleUpdateRoute } from "./updater-routes.ts";
import { handleVoiceRoute } from "./voice/voice-routes.ts";

export interface ServerConfig {
  readonly baseDir: string;
  readonly port: number;
  readonly host: string;
  readonly dbPath: string;
}

const MAX_BODY_BYTES = 1024 * 1024;
const MUTATION_METHODS = new Set(["POST", "PATCH", "DELETE"]);
const JSON_BODY_METHODS = new Set(["POST", "PATCH"]);
const ALLOWED_FETCH_SITES = new Set(["same-origin", "same-site", "none"]);

const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke="#0e131a" stroke-width="1.8" fill="#ffffff"/><circle cx="12" cy="12" r="3.5" fill="#2f6bff"/></svg>';

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
};

function withSecurityHeaders(headers: Record<string, string>): Record<string, string> {
  return { ...SECURITY_HEADERS, ...headers };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: withSecurityHeaders({
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    }),
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isAllowedOrigin(origin: string, bindHost: string): boolean {
  const hostAlternation = ["127\\.0\\.0\\.1", "localhost", escapeRegExp(bindHost)].join("|");
  const pattern = new RegExp(`^https?:\\/\\/(?:${hostAlternation})(?::\\d+)?$`, "i");
  return pattern.test(origin.trim());
}

function validateMutationRequest(req: Request, bindHost: string): Response | null {
  if (!MUTATION_METHODS.has(req.method)) return null;
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, bindHost)) {
    return jsonResponse({ error: "Cross-origin mutation rejected" }, 403);
  }
  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && !ALLOWED_FETCH_SITES.has(fetchSite)) {
    return jsonResponse({ error: "Cross-site mutation rejected" }, 403);
  }
  if (!JSON_BODY_METHODS.has(req.method)) return null;
  const contentType = req.headers.get("content-type")?.trim().toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) {
    return jsonResponse({ error: "Content-Type must be application/json" }, 415);
  }
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: "Request body exceeds 1 MiB limit" }, 413);
  }
  return null;
}

type JsonBodyResult =
  | { readonly ok: true; readonly data: Record<string, unknown> }
  | { readonly ok: false; readonly response: Response };

async function readJsonBodyStrict(req: Request): Promise<JsonBodyResult> {
  const buf = await req.arrayBuffer();
  if (buf.byteLength > MAX_BODY_BYTES) {
    return { ok: false, response: jsonResponse({ error: "Request body exceeds 1 MiB limit" }, 413) };
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buf));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ok: true, data: parsed as Record<string, unknown> };
    }
    return { ok: false, response: jsonResponse({ error: "Expected JSON object body" }, 400) };
  } catch {
    return { ok: false, response: jsonResponse({ error: "Malformed JSON body" }, 400) };
  }
}

function serveStaticAsset(baseDir: string, fileName: string, contentType: string): Response {
  const filePath = join(baseDir, "public", fileName);
  if (!existsSync(filePath)) {
    return new Response(`Missing built asset: ${fileName}. Run bun run build:ui first.`, {
      status: 500,
      headers: withSecurityHeaders({ "content-type": "text/plain; charset=utf-8" }),
    });
  }
  return new Response(readFileSync(filePath), {
    status: 200,
    headers: withSecurityHeaders({ "content-type": contentType, "cache-control": "no-cache" }),
  });
}

function executeLocalRunnerTask(
  store: GenerationStore,
  baseDir: string,
  task: string,
): Response {
  if (task === "health-check") {
    const stats = store.getStats();
    const out = `ok | os=${platform()}/${arch()} | tickets=${stats.tickets} | notes=${stats.notes}`;
    return jsonResponse(store.recordRunnerRun(task, "completed", 0, out), 201);
  }
  if (task === "list-skills") {
    const skills = listBundledSkills(baseDir);
    const out = `${skills.length} bundled workflows available`;
    return jsonResponse(store.recordRunnerRun(task, "completed", 0, out), 201);
  }
  if (task === "db-stats") {
    const stats = store.getStats();
    return jsonResponse(store.recordRunnerRun(task, "completed", 0, JSON.stringify(stats)), 201);
  }
  return jsonResponse({ error: "Unsupported local runner task" }, 400);
}

async function createTicketFromRequest(store: GenerationStore, req: Request): Promise<Response> {
  const bodyRes = await readJsonBodyStrict(req);
  if (!bodyRes.ok) return bodyRes.response;
  const body = bodyRes.data;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) return jsonResponse({ error: "title is required" }, 400);
  const summary = typeof body.summary === "string" ? body.summary : "";
  const priority = typeof body.priority === "number" ? body.priority : 2;
  const space = typeof body.space === "string" && isValidSpace(body.space) ? body.space : "brain";
  const status = typeof body.status === "string" && isValidStatus(body.status) ? body.status : "open";
  return jsonResponse({ ticket: store.createTicket({ title, summary, priority, space, status }) }, 201);
}

async function patchTicketFromRequest(
  store: GenerationStore,
  ticketId: string,
  req: Request,
): Promise<Response> {
  const bodyRes = await readJsonBodyStrict(req);
  if (!bodyRes.ok) return bodyRes.response;
  const body = bodyRes.data;
  const updated = store.updateTicket(ticketId, {
    title: typeof body.title === "string" ? body.title : undefined,
    summary: typeof body.summary === "string" ? body.summary : undefined,
    status: typeof body.status === "string" && isValidStatus(body.status) ? body.status : undefined,
    priority: typeof body.priority === "number" ? body.priority : undefined,
    space: typeof body.space === "string" && isValidSpace(body.space) ? body.space : undefined,
  });
  return updated ? jsonResponse({ ticket: updated }) : jsonResponse({ error: "Ticket not found" }, 404);
}

async function handleTicketRoute(
  store: GenerationStore,
  req: Request,
  url: URL,
): Promise<Response | null> {
  if (url.pathname === "/api/tickets") {
    if (req.method === "GET") {
      const status = url.searchParams.get("status") ?? undefined;
      const space = url.searchParams.get("space") ?? undefined;
      return jsonResponse({ tickets: store.listTickets(status, space) });
    }
    if (req.method === "POST") return createTicketFromRequest(store, req);
    return null;
  }
  const ticketMatch = url.pathname.match(/^\/api\/tickets\/([a-z0-9-]+)$/i);
  if (!ticketMatch) return null;
  const ticketId = ticketMatch[1];
  if (req.method === "GET") {
    const ticket = store.getTicket(ticketId);
    return ticket ? jsonResponse({ ticket }) : jsonResponse({ error: "Ticket not found" }, 404);
  }
  if (req.method === "PATCH") return patchTicketFromRequest(store, ticketId, req);
  if (req.method === "DELETE") {
    return store.deleteTicket(ticketId)
      ? jsonResponse({ deleted: true })
      : jsonResponse({ error: "Ticket not found" }, 404);
  }
  return null;
}

async function createSpaceNoteFromRequest(
  store: GenerationStore,
  space: "brain" | "health" | "music" | "projects",
  req: Request,
): Promise<Response> {
  const bodyRes = await readJsonBodyStrict(req);
  if (!bodyRes.ok) return bodyRes.response;
  const body = bodyRes.data;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) return jsonResponse({ error: "title is required" }, 400);
  const noteBody = typeof body.body === "string" ? body.body : "";
  const tags = Array.isArray(body.tags) ? body.tags.map((t) => String(t)) : [];
  return jsonResponse({ note: store.createSpaceNote({ space, title, body: noteBody, tags }) }, 201);
}

async function handleSpaceRoute(
  store: GenerationStore,
  req: Request,
  url: URL,
): Promise<Response | null> {
  const spaceMatch = url.pathname.match(/^\/api\/spaces\/([a-z]+)\/notes$/);
  if (spaceMatch) {
    const space = spaceMatch[1];
    if (!isValidSpace(space)) return jsonResponse({ error: "Unknown space" }, 400);
    if (req.method === "GET") return jsonResponse({ notes: store.listSpaceNotes(space) });
    if (req.method === "POST") return createSpaceNoteFromRequest(store, space, req);
  }
  const deleteMatch = url.pathname.match(/^\/api\/spaces\/([a-z]+)\/notes\/([a-z0-9-]+)$/i);
  if (deleteMatch && req.method === "DELETE") {
    const space = deleteMatch[1];
    if (!isValidSpace(space)) return jsonResponse({ error: "Unknown space" }, 400);
    return store.deleteSpaceNote(space, deleteMatch[2])
      ? jsonResponse({ deleted: true })
      : jsonResponse({ error: "Note not found" }, 404);
  }
  return null;
}

function handleSkillRoute(baseDir: string, req: Request, url: URL): Response | null {
  if (url.pathname === "/api/skills" && req.method === "GET") {
    const query = url.searchParams.get("q") ?? "";
    const skills = listBundledSkills(baseDir, query);
    return jsonResponse({ count: skills.length, skills });
  }
  const skillMatch = url.pathname.match(/^\/api\/skills\/([a-z0-9-_]+)$/i);
  if (skillMatch && req.method === "GET") {
    const detail = readBundledSkill(baseDir, skillMatch[1]);
    return detail ? jsonResponse({ skill: detail }) : jsonResponse({ error: "Skill not found" }, 404);
  }
  return null;
}

function handleStaticRoute(baseDir: string, req: Request, url: URL): Response | null {
  if (req.method !== "GET") return null;
  if (url.pathname === "/") {
    return serveStaticAsset(baseDir, "index.html", "text/html; charset=utf-8");
  }
  if (url.pathname === "/app.js") {
    return serveStaticAsset(baseDir, "app.js", "text/javascript; charset=utf-8");
  }
  if (url.pathname === "/app.css") {
    return serveStaticAsset(baseDir, "app.css", "text/css; charset=utf-8");
  }
  if (url.pathname === "/favicon.ico") {
    return new Response(FAVICON_SVG, {
      status: 200,
      headers: withSecurityHeaders({
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=86400",
      }),
    });
  }
  return null;
}

async function handleChatRoute(
  store: GenerationStore,
  baseDir: string,
  req: Request,
  url: URL,
): Promise<Response | null> {
  if (url.pathname !== "/api/chat") return null;
  if (req.method === "GET") return jsonResponse({ messages: store.listMessages() });
  if (req.method !== "POST") return null;
  const bodyRes = await readJsonBodyStrict(req);
  if (!bodyRes.ok) return bodyRes.response;
  const content = typeof bodyRes.data.content === "string" ? bodyRes.data.content.trim() : "";
  if (!content) return jsonResponse({ error: "content is required" }, 400);
  return jsonResponse(processOrchestratorMessage(store, baseDir, content), 201);
}

async function handleRunnerRoute(
  store: GenerationStore,
  baseDir: string,
  req: Request,
  url: URL,
): Promise<Response | null> {
  if (url.pathname !== "/api/runners") return null;
  if (req.method === "GET") return jsonResponse({ runs: store.listRunnerRuns() });
  if (req.method !== "POST") return null;
  const bodyRes = await readJsonBodyStrict(req);
  if (!bodyRes.ok) return bodyRes.response;
  const task = typeof bodyRes.data.task === "string" ? bodyRes.data.task.trim() : "";
  return executeLocalRunnerTask(store, baseDir, task);
}

export function startGenerationServer(config: ServerConfig): {
  server: ReturnType<typeof Bun.serve>;
  store: GenerationStore;
  updater: UpdateController;
} {
  const startedAt = Date.now();
  const store = new GenerationStore(config.dbPath);
  store.seedIfEmpty();
  let serverRef: ReturnType<typeof Bun.serve> | null = null;
  const updater = createUpdateController({
    baseDir: config.baseDir,
    store,
    host: config.host,
    port: config.port,
    onRestartRequested:
      process.env.GENERATION_SUPERVISED === "1"
        ? () => {
            updater.stop();
            serverRef?.stop(true);
            store.close();
            process.exit(RESTART_EXIT_CODE);
          }
        : undefined,
  });
  updater.start();

  const server = Bun.serve({
    hostname: config.host,
    port: config.port,
    async fetch(req: Request): Promise<Response> {
      const url = new URL(req.url);
      const voiceRes = await handleVoiceRoute(config.baseDir, req, url, config.host);
      if (voiceRes) return voiceRes;
      const guardRes = validateMutationRequest(req, config.host);
      if (guardRes) return guardRes;
      const staticRes = handleStaticRoute(config.baseDir, req, url);
      if (staticRes) return staticRes;
      if (url.pathname === "/api/health" && req.method === "GET") {
        return jsonResponse({
          ok: true,
          mode: "local-sqlite",
          os: `${platform()}/${arch()}`,
          dbPath: store.dbPath,
          skillCount: listBundledSkills(config.baseDir).length,
          stats: store.getStats(),
          uptimeMs: Date.now() - startedAt,
        });
      }
      const updateRes = await handleUpdateRoute(updater, req, url, config.host);
      if (updateRes) return updateRes;
      const ticketRes = await handleTicketRoute(store, req, url);
      if (ticketRes) return ticketRes;
      const spaceRes = await handleSpaceRoute(store, req, url);
      if (spaceRes) return spaceRes;
      const skillRes = handleSkillRoute(config.baseDir, req, url);
      if (skillRes) return skillRes;
      const chatRes = await handleChatRoute(store, config.baseDir, req, url);
      if (chatRes) return chatRes;
      const runnerRes = await handleRunnerRoute(store, config.baseDir, req, url);
      if (runnerRes) return runnerRes;
      return jsonResponse({ error: "Not found" }, 404);
    },
  });
  serverRef = server;
  return { server, store, updater };
}

function parsePort(argv: readonly string[]): number {
  const idx = argv.indexOf("--port");
  const fromFlag = idx >= 0 ? Number(argv[idx + 1]) : NaN;
  if (Number.isInteger(fromFlag) && fromFlag >= 0 && fromFlag <= 65535) return fromFlag;
  const fromEnv = Number(process.env.GENERATION_PORT ?? process.env.PORT ?? "3140");
  return Number.isInteger(fromEnv) && fromEnv >= 0 && fromEnv <= 65535 ? fromEnv : 3140;
}

if (import.meta.main) {
  const baseDir = resolve(process.cwd());
  const port = parsePort(process.argv.slice(2));
  const host = process.env.GENERATION_HOST?.trim() || "127.0.0.1";
  const dbPath = resolveDbPath(baseDir);
  const { server, store, updater } = startGenerationServer({ baseDir, port, host, dbPath });
  console.log(`Generation Lite listening on http://${host}:${server.port} (SQLite: ${dbPath})`);

  const shutdown = (): void => {
    updater.stop();
    server.stop(true);
    store.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
