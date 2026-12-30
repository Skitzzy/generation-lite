import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { extname, join, resolve } from "node:path";
import { GenerationStore, isValidSpace, isValidStatus, resolveDataDir, resolveDbPath } from "./db.ts";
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
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SAFE_UPLOAD_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,80}$/i;
const ALLOWED_UPLOAD_MIME_BY_EXT: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".pdf": "application/pdf",
};
const ALLOWED_UPLOAD_EXT_BY_MIME: Readonly<Record<string, string>> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "text/plain": ".txt",
  "text/markdown": ".md",
  "application/json": ".json",
  "application/pdf": ".pdf",
};
const IMAGE_UPLOAD_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const MUTATION_METHODS = new Set(["POST", "PATCH", "DELETE"]);
const JSON_BODY_METHODS = new Set(["POST", "PATCH"]);
const ALLOWED_FETCH_SITES = new Set(["same-origin", "same-site", "none"]);

const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>.t{fill:#D9E2EA}.halo{fill:#9BB1C4;opacity:1}.core{fill:#46617A;opacity:1}@media (prefers-color-scheme:dark){.t{fill:#3A4552}.halo{fill:#7F97AD;opacity:1}.core{fill:#C0D4E5;opacity:1}}</style><rect class="t" width="100" height="100" rx="20"/><circle class="halo" cx="50" cy="50" r="45"/><circle class="core" cx="50" cy="59.5" r="27"/></svg>';

const SPECIMEN_DAYLIGHT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" fill="none"><rect width="640" height="360" fill="#f6f7f9"/><rect x="36" y="32" width="568" height="296" rx="18" fill="#ffffff" stroke="#dfe4ec" stroke-width="2"/><rect x="64" y="64" width="220" height="20" rx="6" fill="#0e131a"/><rect x="64" y="100" width="320" height="12" rx="6" fill="#c5cedb"/><rect x="64" y="142" width="160" height="140" rx="12" fill="#edf0f5"/><rect x="240" y="142" width="160" height="140" rx="12" fill="#edf0f5"/><rect x="416" y="142" width="160" height="140" rx="12" fill="#1e4ed8"/><circle cx="496" cy="212" r="24" fill="#ffffff" fill-opacity="0.22"/></svg>';

const SPECIMEN_MIDNIGHT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" fill="none"><rect width="640" height="360" fill="#0c0f14"/><rect x="36" y="32" width="568" height="296" rx="18" fill="#151a23" stroke="#2c3547" stroke-width="2"/><rect x="64" y="64" width="220" height="20" rx="6" fill="#f4f6fa"/><rect x="64" y="100" width="320" height="12" rx="6" fill="#475569"/><rect x="64" y="142" width="160" height="140" rx="12" fill="#10151e" stroke="#263042" stroke-width="1.5"/><rect x="240" y="142" width="160" height="140" rx="12" fill="#10151e" stroke="#263042" stroke-width="1.5"/><rect x="416" y="142" width="160" height="140" rx="12" fill="#2563eb"/><circle cx="496" cy="212" r="24" fill="#7db0ff" fill-opacity="0.32"/></svg>';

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

function validateUploadContentHeaders(req: Request, contentType: string): Response | null {
  if (!contentType.startsWith("multipart/form-data")) {
    return jsonResponse({ error: "Content-Type must be multipart/form-data" }, 415);
  }
  const uploadLen = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(uploadLen) && uploadLen > MAX_UPLOAD_BYTES + 65536) {
    return jsonResponse({ error: "Upload exceeds 10 MiB limit" }, 413);
  }
  return null;
}

function validateJsonContentHeaders(req: Request, contentType: string): Response | null {
  if (!contentType.startsWith("application/json")) {
    return jsonResponse({ error: "Content-Type must be application/json" }, 415);
  }
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: "Request body exceeds 1 MiB limit" }, 413);
  }
  return null;
}

function validateMutationRequest(req: Request, url: URL, bindHost: string): Response | null {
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
  if (req.method === "POST" && url.pathname === "/api/uploads") {
    return validateUploadContentHeaders(req, contentType);
  }
  return validateJsonContentHeaders(req, contentType);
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
  if (url.pathname === "/specimen-daylight.svg" || url.pathname === "/specimen-midnight.svg") {
    const svg = url.pathname === "/specimen-daylight.svg" ? SPECIMEN_DAYLIGHT_SVG : SPECIMEN_MIDNIGHT_SVG;
    return new Response(svg, {
      status: 200,
      headers: withSecurityHeaders({
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=86400",
      }),
    });
  }
  return null;
}

function resolveUploadsDir(baseDir: string): string {
  const dir = resolve(resolveDataDir(baseDir), "uploads");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveSafeUploadExtension(originalName: string, mimeRaw: string): string | null {
  const ext = extname(originalName).toLowerCase();
  if (ext && Object.prototype.hasOwnProperty.call(ALLOWED_UPLOAD_MIME_BY_EXT, ext)) {
    return ext;
  }
  const cleanMime = mimeRaw.split(";")[0].trim().toLowerCase();
  return ALLOWED_UPLOAD_EXT_BY_MIME[cleanMime] ?? null;
}

async function handleUploadPost(baseDir: string, req: Request): Promise<Response> {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonResponse({ error: "Malformed multipart upload" }, 400);
  }
  const entry = formData.get("file");
  if (!(entry instanceof File)) {
    return jsonResponse({ error: "file field is required" }, 400);
  }
  if (entry.size <= 0) {
    return jsonResponse({ error: "Uploaded file is empty" }, 400);
  }
  if (entry.size > MAX_UPLOAD_BYTES) {
    return jsonResponse({ error: "Upload exceeds 10 MiB limit" }, 413);
  }
  const ext = resolveSafeUploadExtension(entry.name || "", entry.type || "");
  if (!ext) {
    return jsonResponse({ error: "Unsupported file type (allowed: png, jpg, webp, gif, txt, md, json, pdf)" }, 415);
  }
  const uploadsDir = resolveUploadsDir(baseDir);
  const storedName = `upl-${randomUUID().replace(/-/g, "").slice(0, 16)}${ext}`;
  const destPath = resolve(uploadsDir, storedName);
  const bytes = new Uint8Array(await entry.arrayBuffer());
  writeFileSync(destPath, bytes);
  const cleanOriginal = (entry.name || storedName).replace(/[\r\n\0/\\]+/g, "_").slice(0, 120);
  return jsonResponse(
    {
      file: {
        name: storedName,
        originalName: cleanOriginal,
        mimeType: ALLOWED_UPLOAD_MIME_BY_EXT[ext],
        size: bytes.byteLength,
        url: `/api/uploads/${storedName}`,
        isImage: IMAGE_UPLOAD_EXTS.has(ext),
      },
    },
    201,
  );
}

function handleUploadGet(baseDir: string, rawName: string): Response {
  let decodedName: string;
  try {
    decodedName = decodeURIComponent(rawName);
  } catch {
    return jsonResponse({ error: "Invalid upload filename" }, 400);
  }
  if (!SAFE_UPLOAD_NAME_RE.test(decodedName) || decodedName.includes("..")) {
    return jsonResponse({ error: "Upload not found" }, 404);
  }
  const ext = extname(decodedName).toLowerCase();
  const mimeType = ALLOWED_UPLOAD_MIME_BY_EXT[ext];
  if (!mimeType) {
    return jsonResponse({ error: "Upload not found" }, 404);
  }
  const uploadsDir = resolveUploadsDir(baseDir);
  const targetPath = resolve(uploadsDir, decodedName);
  if (!targetPath.startsWith(`${uploadsDir}/`) && !targetPath.startsWith(`${uploadsDir}\\`)) {
    return jsonResponse({ error: "Upload not found" }, 404);
  }
  if (!existsSync(targetPath)) {
    return jsonResponse({ error: "Upload not found" }, 404);
  }
  const stat = lstatSync(targetPath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    return jsonResponse({ error: "Upload not found" }, 404);
  }
  const disposition = IMAGE_UPLOAD_EXTS.has(ext) ? "inline" : `attachment; filename="${decodedName}"`;
  return new Response(readFileSync(targetPath), {
    status: 200,
    headers: withSecurityHeaders({
      "content-type": mimeType,
      "content-disposition": disposition,
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "private, max-age=3600",
    }),
  });
}

async function handleUploadsRoute(baseDir: string, req: Request, url: URL): Promise<Response | null> {
  if (url.pathname === "/api/uploads" && req.method === "POST") {
    return handleUploadPost(baseDir, req);
  }
  if (url.pathname.startsWith("/api/uploads/") && req.method === "GET") {
    const rawName = url.pathname.slice("/api/uploads/".length);
    if (!rawName || rawName.includes("/") || rawName.includes("\\")) {
      return jsonResponse({ error: "Upload not found" }, 404);
    }
    return handleUploadGet(baseDir, rawName);
  }
  return null;
}

function handleSearchRoute(store: GenerationStore, req: Request, url: URL): Response | null {
  if (url.pathname !== "/api/search" || req.method !== "GET") return null;
  const query = url.searchParams.get("q") ?? "";
  return jsonResponse(store.searchWorkspace(query));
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

async function dispatchApiRoute(
  store: GenerationStore,
  updater: UpdateController,
  config: ServerConfig,
  req: Request,
  url: URL,
): Promise<Response | null> {
  const routes: ReadonlyArray<() => Promise<Response | null> | Response | null> = [
    () => handleUpdateRoute(updater, req, url, config.host),
    () => handleSearchRoute(store, req, url),
    () => handleUploadsRoute(config.baseDir, req, url),
    () => handleTicketRoute(store, req, url),
    () => handleSpaceRoute(store, req, url),
    () => handleSkillRoute(config.baseDir, req, url),
    () => handleChatRoute(store, config.baseDir, req, url),
    () => handleRunnerRoute(store, config.baseDir, req, url),
  ];
  for (const route of routes) {
    const res = await route();
    if (res) return res;
  }
  return null;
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
      const guardRes = validateMutationRequest(req, url, config.host);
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
      const apiRes = await dispatchApiRoute(store, updater, config, req, url);
      return apiRes ?? jsonResponse({ error: "Not found" }, 404);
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
