import type { UpdateController } from "./updater.ts";

const MAX_UPDATE_BODY_BYTES = 16 * 1024;
const ALLOWED_FETCH_SITES = new Set(["same-origin", "same-site", "none"]);

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function updateJsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: SECURITY_HEADERS,
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isAllowedLocalOrigin(origin: string, bindHost: string): boolean {
  const hosts = ["127\\.0\\.0\\.1", "localhost", escapeRegExp(bindHost)].join("|");
  return new RegExp(`^https?:\\/\\/(?:${hosts})(?::\\d+)?$`, "i").test(origin.trim());
}

function guardUpdateMutation(req: Request, bindHost: string): Response | null {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedLocalOrigin(origin, bindHost)) {
    return updateJsonResponse({ error: "Cross-origin mutation rejected" }, 403);
  }
  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && !ALLOWED_FETCH_SITES.has(fetchSite)) {
    return updateJsonResponse({ error: "Cross-site mutation rejected" }, 403);
  }
  const contentType = req.headers.get("content-type")?.trim().toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) {
    return updateJsonResponse({ error: "Content-Type must be application/json" }, 415);
  }
  return null;
}

interface SettingsPayload {
  readonly autoUpdateEnabled: boolean;
}

type SettingsParseResult =
  | { readonly ok: true; readonly value: SettingsPayload }
  | { readonly ok: false; readonly response: Response };

function decodeSettingsPayload(raw: unknown): SettingsPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!("autoUpdateEnabled" in raw)) return null;
  const candidate = (raw as { readonly autoUpdateEnabled?: unknown }).autoUpdateEnabled;
  if (typeof candidate !== "boolean") return null;
  return { autoUpdateEnabled: candidate };
}

async function parseSettingsBody(req: Request): Promise<SettingsParseResult> {
  const buf = await req.arrayBuffer();
  if (buf.byteLength > MAX_UPDATE_BODY_BYTES) {
    return { ok: false, response: updateJsonResponse({ error: "Request body too large" }, 413) };
  }
  try {
    // boundary-ok: zero-dependency runtime decoder strictly validates boolean autoUpdateEnabled field
    const decoded = decodeSettingsPayload(JSON.parse(new TextDecoder().decode(buf)));
    if (!decoded) {
      return { ok: false, response: updateJsonResponse({ error: "autoUpdateEnabled boolean is required" }, 400) };
    }
    return { ok: true, value: decoded };
  } catch {
    return { ok: false, response: updateJsonResponse({ error: "Malformed JSON body" }, 400) };
  }
}

async function handleGetStatus(controller: UpdateController, url: URL): Promise<Response> {
  const forceRefresh = url.searchParams.get("refresh") === "1";
  const current = controller.getStatus();
  const next =
    forceRefresh || current.lastCheckedAt === null
      ? await controller.checkNow()
      : await controller.refreshLocalStatus();
  return updateJsonResponse({ update: next });
}

async function handlePostApply(
  controller: UpdateController,
  req: Request,
  bindHost: string,
): Promise<Response> {
  const guard = guardUpdateMutation(req, bindHost);
  if (guard) return guard;
  const result = await controller.applyNow({ manual: true });
  const ok = result.state === "updated" || result.state === "up-to-date";
  return updateJsonResponse({ ok, update: result });
}

async function handlePostSettings(
  controller: UpdateController,
  req: Request,
  bindHost: string,
): Promise<Response> {
  const guard = guardUpdateMutation(req, bindHost);
  if (guard) return guard;
  const parsed = await parseSettingsBody(req);
  if (!parsed.ok) return parsed.response;
  const updated = await controller.setAutoUpdateEnabled(parsed.value.autoUpdateEnabled);
  return updateJsonResponse({ ok: true, update: updated });
}

export async function handleUpdateRoute(
  controller: UpdateController,
  req: Request,
  url: URL,
  bindHost: string,
): Promise<Response | null> {
  if (url.pathname === "/api/update/status" && req.method === "GET") {
    return handleGetStatus(controller, url);
  }
  if (url.pathname === "/api/update/apply" && req.method === "POST") {
    return handlePostApply(controller, req, bindHost);
  }
  if (url.pathname === "/api/update/settings" && req.method === "POST") {
    return handlePostSettings(controller, req, bindHost);
  }
  return null;
}
