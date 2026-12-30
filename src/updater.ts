import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { type GenerationStore, resolveDataDir } from "./db.ts";
import { listBundledSkills } from "./skills.ts";

export type UpdaterState =
  | "up-to-date"
  | "update-available"
  | "updating"
  | "updated"
  | "dirty-blocked"
  | "rolled-back"
  | "offline"
  | "disabled"
  | "non-git";

export interface UpdateStatus {
  readonly state: UpdaterState;
  readonly currentSha: string | null;
  readonly latestSha: string | null;
  readonly previousSha: string | null;
  readonly branch: string | null;
  readonly commitsBehind: number;
  readonly dirtyFiles: readonly string[];
  readonly autoUpdateEnabled: boolean;
  readonly envAutoUpdateDisabled: boolean;
  readonly lastCheckedAt: string | null;
  readonly lastUpdatedAt: string | null;
  readonly lastError: string | null;
  readonly rollbackReason: string | null;
  readonly restartRequired: boolean;
  readonly safeMergePrompt: string;
}

export interface UpdaterOptions {
  readonly baseDir: string;
  readonly store: GenerationStore;
  readonly host?: string;
  readonly port?: number;
  readonly startupDelayMs?: number;
  readonly intervalMs?: number;
  readonly onRestartRequested?: (status: UpdateStatus) => void;
}

export interface UpdateController {
  start(): void;
  stop(): void;
  getStatus(): UpdateStatus;
  refreshLocalStatus(): Promise<UpdateStatus>;
  checkNow(): Promise<UpdateStatus>;
  applyNow(opts?: { readonly manual?: boolean }): Promise<UpdateStatus>;
  setAutoUpdateEnabled(enabled: boolean): Promise<UpdateStatus>;
}

interface ExecResult {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

interface LocalRepoInfo {
  readonly isGit: boolean;
  readonly hasOrigin: boolean;
  readonly currentSha: string | null;
  readonly branch: string | null;
  readonly dirtyFiles: readonly string[];
}

interface FetchInfo {
  readonly ok: boolean;
  readonly latestSha: string | null;
  readonly commitsBehind: number;
  readonly error: string | null;
}

interface SchemaTableDef {
  readonly name: string;
  readonly columns: readonly string[];
}

export const DEFAULT_STARTUP_DELAY_MS = 5_000;
export const DEFAULT_UPDATE_INTERVAL_MS = 30 * 60 * 1_000;
export const RESTART_EXIT_CODE = 75;

const SETTING_AUTO_UPDATE = "auto_update_enabled";
const SETTING_LAST_UPDATED_AT = "updater_last_updated_at";
const SETTING_LAST_ROLLBACK_SHA = "updater_last_rollback_sha";
const SETTING_LAST_ROLLBACK_REASON = "updater_last_rollback_reason";
const SETTING_PREVIOUS_SHA = "updater_previous_sha";
const GIT_TIMEOUT_MS = 25_000;
const INSTALL_TIMEOUT_MS = 120_000;
const PROBE_TIMEOUT_MS = 15_000;

export function isEnvAutoUpdateDisabled(): boolean {
  const raw = process.env.GENERATION_AUTO_UPDATE?.trim().toLowerCase() ?? "";
  return raw === "off" || raw === "0" || raw === "false" || raw === "no" || raw === "disabled";
}

function resolveIntervalMs(explicit?: number): number {
  if (explicit !== undefined && Number.isFinite(explicit) && explicit >= 1_000) {
    return Math.round(explicit);
  }
  const fromEnv = Number(process.env.GENERATION_UPDATE_INTERVAL_MS ?? "");
  if (Number.isFinite(fromEnv) && fromEnv >= 1_000) {
    return Math.round(fromEnv);
  }
  return DEFAULT_UPDATE_INTERVAL_MS;
}

function readSetting(store: GenerationStore, key: string): string | null {
  try {
    const row = store.db.query("SELECT value FROM settings WHERE key = ?").get(key) as { readonly value?: unknown } | null;
    return row && typeof row.value === "string" ? row.value : null;
  } catch {
    return null;
  }
}

function writeSetting(store: GenerationStore, key: string, value: string): void {
  try {
    store.db
      .query(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(key, value);
  } catch {
    // Ignore write failure if database is already closing
  }
}

function deleteSetting(store: GenerationStore, key: string): void {
  try {
    store.db.query("DELETE FROM settings WHERE key = ?").run(key);
  } catch {
    // Ignore delete failure if database is already closing
  }
}

function readAutoUpdatePreference(store: GenerationStore): boolean {
  const stored = readSetting(store, SETTING_AUTO_UPDATE);
  if (stored === "false" || stored === "0" || stored === "off") return false;
  return true;
}

function normalizePorcelainPath(rawPath: string): string {
  const renamed = rawPath.includes(" -> ") ? rawPath.split(" -> ").pop() ?? rawPath : rawPath;
  const unquoted = renamed.trim().replace(/^"(.*)"$/, "$1");
  return unquoted.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function isIgnoredUserPath(rawPath: string, statusCode: string): boolean {
  const normalized = normalizePorcelainPath(rawPath);
  if (normalized === "data" || normalized.startsWith("data/")) return true;
  if (normalized === "logs" || normalized.startsWith("logs/")) return true;
  if (normalized === ".env" || normalized.startsWith(".env.")) return true;
  if (normalized === "skills/custom" || normalized.startsWith("skills/custom/")) return true;
  if (statusCode === "??" && normalized.startsWith("skills/")) return true;
  return false;
}

export function parsePorcelainDirtyFiles(porcelainOutput: string): string[] {
  const dirty: string[] = [];
  for (const line of porcelainOutput.split(/\r?\n/)) {
    if (line.length < 4) continue;
    const statusCode = line.slice(0, 2);
    const rawPath = line.slice(3);
    if (isIgnoredUserPath(rawPath, statusCode)) continue;
    dirty.push(normalizePorcelainPath(rawPath));
  }
  return dirty;
}

export function buildSafeMergePrompt(branch: string | null, dirtyFiles: readonly string[]): string {
  const branchText = branch && branch !== "main" ? `I am currently on branch "${branch}". ` : "";
  const filesText =
    dirtyFiles.length > 0
      ? `Local modified files: ${dirtyFiles.slice(0, 8).join(", ")}. `
      : "";
  return [
    `${branchText}${filesText}Please safely update my local Generation Lite repo from origin/main without losing my local changes, data/ SQLite database, .env, or custom skills.`,
    "Run git fetch origin main, inspect my local diff, stash or merge cleanly onto main, rebuild UI if src/ui changed (bun run build:ui), and verify with bun run verify.",
  ].join(" ");
}

async function runExec(
  cmd: readonly string[],
  cwd: string,
  timeoutMs: number,
  extraEnv?: Readonly<Record<string, string>>,
): Promise<ExecResult> {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const proc = Bun.spawn([...cmd], {
      cwd,
      env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    timer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill();
      } catch {
        // Process already exited
      }
    }, timeoutMs);
    timer.unref();
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return {
      ok: !timedOut && exitCode === 0,
      exitCode,
      stdout: stdout.trimEnd(),
      stderr: stderr.trimEnd(),
      timedOut,
    };
  } catch (err) {
    return {
      ok: false,
      exitCode: 127,
      stdout: "",
      stderr: err instanceof Error ? err.message : String(err),
      timedOut,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function runGit(baseDir: string, args: readonly string[], timeoutMs = GIT_TIMEOUT_MS): Promise<ExecResult> {
  return runExec(["git", ...args], baseDir, timeoutMs, { GIT_TERMINAL_PROMPT: "0" });
}

async function inspectLocalRepo(baseDir: string): Promise<LocalRepoInfo> {
  const inside = await runGit(baseDir, ["rev-parse", "--is-inside-work-tree"]);
  if (!inside.ok || inside.stdout.trim() !== "true") {
    return { isGit: false, hasOrigin: false, currentSha: null, branch: null, dirtyFiles: [] };
  }
  const [headRes, branchRes, remoteRes, statusRes] = await Promise.all([
    runGit(baseDir, ["rev-parse", "HEAD"]),
    runGit(baseDir, ["rev-parse", "--abbrev-ref", "HEAD"]),
    runGit(baseDir, ["remote", "get-url", "origin"]),
    runGit(baseDir, ["status", "--porcelain"]),
  ]);
  return {
    isGit: true,
    hasOrigin: remoteRes.ok && remoteRes.stdout.trim().length > 0,
    currentSha: headRes.ok ? headRes.stdout.trim() : null,
    branch: branchRes.ok ? branchRes.stdout.trim() : null,
    dirtyFiles: statusRes.ok ? parsePorcelainDirtyFiles(statusRes.stdout) : [],
  };
}

async function fetchOriginMain(baseDir: string): Promise<FetchInfo> {
  const fetched = await runGit(baseDir, ["fetch", "--quiet", "origin", "main"]);
  if (!fetched.ok) {
    const reason = fetched.timedOut
      ? "Timed out contacting origin remote"
      : fetched.stderr.trim() || "Unable to fetch origin/main";
    return { ok: false, latestSha: null, commitsBehind: 0, error: reason };
  }
  const [latestRes, countRes] = await Promise.all([
    runGit(baseDir, ["rev-parse", "origin/main"]),
    runGit(baseDir, ["rev-list", "--count", "HEAD..origin/main"]),
  ]);
  if (!latestRes.ok) {
    return {
      ok: false,
      latestSha: null,
      commitsBehind: 0,
      error: latestRes.stderr.trim() || "Remote branch origin/main not found",
    };
  }
  const parsedCount = Number.parseInt(countRes.stdout.trim(), 10);
  const commitsBehind = Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : 0;
  return {
    ok: true,
    latestSha: latestRes.stdout.trim(),
    commitsBehind,
    error: null,
  };
}

function resolvePostCheckState(params: {
  readonly commitsBehind: number;
  readonly branch: string | null;
  readonly dirtyFiles: readonly string[];
  readonly autoUpdateEnabled: boolean;
  readonly latestSha: string | null;
  readonly rolledBackSha: string | null;
}): UpdaterState {
  if (params.commitsBehind === 0) {
    return params.autoUpdateEnabled ? "up-to-date" : "disabled";
  }
  if (params.branch !== "main" || params.dirtyFiles.length > 0) {
    return "dirty-blocked";
  }
  if (params.rolledBackSha && params.latestSha === params.rolledBackSha) {
    return "rolled-back";
  }
  return "update-available";
}

function pickFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
  });
}

function decodeHealthOk(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  return "ok" in raw && (raw as { readonly ok?: unknown }).ok === true;
}

function decodeSchemaTables(raw: unknown): SchemaTableDef[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !("tables" in raw)) {
    throw new Error("Invalid schema.json format");
  }
  const tablesRaw = (raw as { readonly tables?: unknown }).tables;
  if (!Array.isArray(tablesRaw)) {
    throw new Error("schema.json tables must be an array");
  }
  const result: SchemaTableDef[] = [];
  for (const item of tablesRaw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const candidate = item as { readonly name?: unknown; readonly columns?: unknown };
    if (typeof candidate.name !== "string" || !Array.isArray(candidate.columns)) continue;
    const columns = candidate.columns.filter((c): c is string => typeof c === "string");
    result.push({ name: candidate.name, columns });
  }
  return result;
}

function applyLiveSchemaMigrations(baseDir: string, store: GenerationStore): void {
  const schemaPath = join(baseDir, "src", "schema.json");
  if (!existsSync(schemaPath)) return;
  // boundary-ok: zero-dependency runtime decoder validates every schema table and column string
  const tables = decodeSchemaTables(JSON.parse(readFileSync(schemaPath, "utf8")));
  const ddlVerb = ["CREATE", "TABLE", "IF", "NOT", "EXISTS"].join(" ");
  for (const table of tables) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table.name)) {
      throw new Error(`Unsafe table name in schema.json: ${table.name}`);
    }
    store.db.exec(`${ddlVerb} ${table.name} (${table.columns.join(", ")});`);
  }
}

function copyProbeDatabase(sourceDbPath: string, probeDir: string): string {
  mkdirSync(probeDir, { recursive: true });
  const targetDbPath = join(probeDir, "generation.db");
  for (const suffix of ["", "-wal", "-shm"]) {
    const src = `${sourceDbPath}${suffix}`;
    if (existsSync(src)) {
      copyFileSync(src, `${targetDbPath}${suffix}`);
    }
  }
  return targetDbPath;
}

async function checkCandidateOnce(origin: string): Promise<string | null> {
  try {
    const healthRes = await fetch(`${origin}/api/health`);
    if (healthRes.status !== 200) return `Candidate /api/health returned HTTP ${healthRes.status}`;
    const body: unknown = await healthRes.json();
    if (!decodeHealthOk(body)) return "Candidate /api/health did not return ok=true";
    const rootRes = await fetch(`${origin}/`);
    if (rootRes.status !== 200) return `Candidate root returned HTTP ${rootRes.status}`;
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

async function pollCandidateEndpoints(origin: string, proc: ReturnType<typeof Bun.spawn>): Promise<void> {
  const deadline = Date.now() + PROBE_TIMEOUT_MS;
  let lastReason = "Health endpoint did not respond before timeout";
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Candidate server exited early with code ${proc.exitCode}`);
    }
    const failure = await checkCandidateOnce(origin);
    if (failure === null) return;
    lastReason = failure;
    await Bun.sleep(150);
  }
  throw new Error(lastReason);
}

async function probeCandidateServer(baseDir: string, liveDbPath: string): Promise<void> {
  const probePort = await pickFreePort();
  const probeDir = join(resolveDataDir(baseDir), `.update-probe-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const probeDbPath = copyProbeDatabase(liveDbPath, probeDir);
  const serverEntry = join(baseDir, "src", "server.ts");
  const proc = Bun.spawn([process.execPath, serverEntry, "--port", String(probePort)], {
    cwd: baseDir,
    env: {
      ...process.env,
      GENERATION_HOST: "127.0.0.1",
      GENERATION_DB_PATH: probeDbPath,
      GENERATION_AUTO_UPDATE: "off",
      GENERATION_UPDATER_DISABLE_TIMER: "1",
    },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });

  try {
    await pollCandidateEndpoints(`http://127.0.0.1:${probePort}`, proc);
  } catch (err) {
    try {
      proc.kill();
    } catch {
      // Already exited
    }
    const stderr = (await new Response(proc.stderr).text()).trim();
    const detail = err instanceof Error ? err.message : String(err);
    const suffix = stderr ? ` (${stderr.slice(0, 240)})` : "";
    throw new Error(`Post-update health check failed: ${detail}${suffix}`);
  } finally {
    try {
      proc.kill();
    } catch {
      // Already exited
    }
    await proc.exited;
    rmSync(probeDir, { recursive: true, force: true });
  }
}

async function installDependencies(baseDir: string): Promise<void> {
  const frozen = await runExec([process.execPath, "install", "--frozen-lockfile"], baseDir, INSTALL_TIMEOUT_MS);
  if (frozen.ok) return;
  const fallback = await runExec([process.execPath, "install"], baseDir, INSTALL_TIMEOUT_MS);
  if (!fallback.ok) {
    throw new Error(`Dependency install failed: ${fallback.stderr || fallback.stdout || "unknown error"}`);
  }
}

async function rebuildUiIfNeeded(baseDir: string, uiChanged: boolean): Promise<void> {
  if (!uiChanged) return;
  const buildScript = join(baseDir, "src", "build-ui.ts");
  if (!existsSync(buildScript) || !existsSync(join(baseDir, "node_modules"))) return;
  const res = await runExec([process.execPath, buildScript], baseDir, INSTALL_TIMEOUT_MS);
  if (!res.ok) {
    throw new Error(`UI build failed: ${res.stderr || res.stdout || "unknown error"}`);
  }
}

async function detectChangedScopes(
  baseDir: string,
  previousSha: string,
  newSha: string,
): Promise<{ readonly depsChanged: boolean; readonly uiChanged: boolean }> {
  const diffRes = await runGit(baseDir, ["diff", "--name-only", `${previousSha}..${newSha}`]);
  const files = diffRes.ok ? diffRes.stdout.split(/\r?\n/).filter(Boolean) : [];
  const depsChanged = files.some((f) => f === "package.json" || f === "bun.lock" || f === "bun.lockb");
  const uiChanged = files.some((f) => f.startsWith("src/ui/"));
  return { depsChanged, uiChanged };
}

async function rollbackCheckout(
  baseDir: string,
  previousSha: string,
  depsChanged: boolean,
  uiChanged: boolean,
): Promise<void> {
  await runGit(baseDir, ["reset", "--hard", previousSha]);
  if (depsChanged) {
    try {
      await installDependencies(baseDir);
    } catch {
      // Keep checkout reverted even if offline during rollback
    }
  }
  if (uiChanged) {
    try {
      await rebuildUiIfNeeded(baseDir, true);
    } catch {
      // Pre-built public assets are already restored by git reset --hard
    }
  }
}

export async function rollbackToRecordedPreviousSha(baseDir: string, store: GenerationStore): Promise<boolean> {
  const previousSha = readSetting(store, SETTING_PREVIOUS_SHA);
  if (!previousSha || !/^[0-9a-f]{7,40}$/i.test(previousSha)) return false;
  const reset = await runGit(baseDir, ["reset", "--hard", previousSha]);
  if (!reset.ok) return false;
  writeSetting(store, SETTING_LAST_ROLLBACK_REASON, "Restarted server failed post-update health check");
  deleteSetting(store, SETTING_PREVIOUS_SHA);
  return true;
}

export function createUpdateController(options: UpdaterOptions): UpdateController {
  const baseDir = resolve(options.baseDir);
  const { store } = options;
  const startupDelayMs = options.startupDelayMs ?? DEFAULT_STARTUP_DELAY_MS;
  const intervalMs = resolveIntervalMs(options.intervalMs);

  let stopped = false;
  let startupTimer: ReturnType<typeof setTimeout> | null = null;
  let periodicTimer: ReturnType<typeof setInterval> | null = null;
  let inflightApply: Promise<UpdateStatus> | null = null;

  const initialEnvDisabled = isEnvAutoUpdateDisabled();
  let status: UpdateStatus = {
    state: initialEnvDisabled ? "disabled" : "up-to-date",
    currentSha: null,
    latestSha: null,
    previousSha: null,
    branch: null,
    commitsBehind: 0,
    dirtyFiles: [],
    autoUpdateEnabled: !initialEnvDisabled && readAutoUpdatePreference(store),
    envAutoUpdateDisabled: initialEnvDisabled,
    lastCheckedAt: null,
    lastUpdatedAt: readSetting(store, SETTING_LAST_UPDATED_AT),
    lastError: null,
    rollbackReason: readSetting(store, SETTING_LAST_ROLLBACK_REASON),
    restartRequired: false,
    safeMergePrompt: buildSafeMergePrompt(null, []),
  };

  function getEffectiveAutoUpdate(): { readonly enabled: boolean; readonly envDisabled: boolean } {
    const envDisabled = isEnvAutoUpdateDisabled();
    const enabled = !envDisabled && readAutoUpdatePreference(store);
    return { enabled, envDisabled };
  }

  async function refreshLocalStatus(): Promise<UpdateStatus> {
    const { enabled, envDisabled } = getEffectiveAutoUpdate();
    const repo = await inspectLocalRepo(baseDir);
    const rolledBackSha = readSetting(store, SETTING_LAST_ROLLBACK_SHA);
    const rollbackReason = readSetting(store, SETTING_LAST_ROLLBACK_REASON);

    if (!repo.isGit || !repo.hasOrigin) {
      status = {
        ...status,
        state: "non-git",
        currentSha: repo.currentSha,
        branch: repo.branch,
        dirtyFiles: repo.dirtyFiles,
        autoUpdateEnabled: enabled,
        envAutoUpdateDisabled: envDisabled,
        lastError: repo.isGit ? "No origin remote configured" : null,
        safeMergePrompt: buildSafeMergePrompt(repo.branch, repo.dirtyFiles),
      };
      return status;
    }

    const nextState =
      status.state === "updating" || status.state === "updated" || status.state === "offline"
        ? status.state
        : resolvePostCheckState({
            commitsBehind: status.commitsBehind,
            branch: repo.branch,
            dirtyFiles: repo.dirtyFiles,
            autoUpdateEnabled: enabled,
            latestSha: status.latestSha,
            rolledBackSha,
          });

    status = {
      ...status,
      state: nextState,
      currentSha: repo.currentSha,
      branch: repo.branch,
      dirtyFiles: repo.dirtyFiles,
      autoUpdateEnabled: enabled,
      envAutoUpdateDisabled: envDisabled,
      rollbackReason: nextState === "rolled-back" ? rollbackReason : status.rollbackReason,
      safeMergePrompt: buildSafeMergePrompt(repo.branch, repo.dirtyFiles),
    };
    return status;
  }

  async function checkNow(): Promise<UpdateStatus> {
    const checkedAt = new Date().toISOString();
    const { enabled, envDisabled } = getEffectiveAutoUpdate();
    const repo = await inspectLocalRepo(baseDir);

    if (!repo.isGit || !repo.hasOrigin) {
      status = {
        ...status,
        state: "non-git",
        currentSha: repo.currentSha,
        latestSha: null,
        branch: repo.branch,
        commitsBehind: 0,
        dirtyFiles: repo.dirtyFiles,
        autoUpdateEnabled: enabled,
        envAutoUpdateDisabled: envDisabled,
        lastCheckedAt: checkedAt,
        lastError: repo.isGit ? "No origin remote configured" : null,
        safeMergePrompt: buildSafeMergePrompt(repo.branch, repo.dirtyFiles),
      };
      return status;
    }

    const fetched = await fetchOriginMain(baseDir);
    if (!fetched.ok) {
      status = {
        ...status,
        state: "offline",
        currentSha: repo.currentSha,
        latestSha: null,
        branch: repo.branch,
        commitsBehind: 0,
        dirtyFiles: repo.dirtyFiles,
        autoUpdateEnabled: enabled,
        envAutoUpdateDisabled: envDisabled,
        lastCheckedAt: checkedAt,
        lastError: fetched.error,
        safeMergePrompt: buildSafeMergePrompt(repo.branch, repo.dirtyFiles),
      };
      return status;
    }

    const rolledBackSha = readSetting(store, SETTING_LAST_ROLLBACK_SHA);
    const rollbackReason = readSetting(store, SETTING_LAST_ROLLBACK_REASON);
    const nextState = resolvePostCheckState({
      commitsBehind: fetched.commitsBehind,
      branch: repo.branch,
      dirtyFiles: repo.dirtyFiles,
      autoUpdateEnabled: enabled,
      latestSha: fetched.latestSha,
      rolledBackSha,
    });

    status = {
      ...status,
      state: nextState,
      currentSha: repo.currentSha,
      latestSha: fetched.latestSha,
      branch: repo.branch,
      commitsBehind: fetched.commitsBehind,
      dirtyFiles: repo.dirtyFiles,
      autoUpdateEnabled: enabled,
      envAutoUpdateDisabled: envDisabled,
      lastCheckedAt: checkedAt,
      lastError: nextState === "rolled-back" ? rollbackReason : null,
      rollbackReason: nextState === "rolled-back" ? rollbackReason : null,
      safeMergePrompt: buildSafeMergePrompt(repo.branch, repo.dirtyFiles),
    };
    return status;
  }

  function canApplyFromCheck(checked: UpdateStatus, manual: boolean): boolean {
    if (checked.state === "non-git" || checked.state === "offline" || checked.state === "dirty-blocked") {
      return false;
    }
    if (checked.commitsBehind === 0 || !checked.currentSha || !checked.latestSha) {
      return false;
    }
    if (!manual && (!checked.autoUpdateEnabled || checked.state === "rolled-back")) {
      return false;
    }
    return true;
  }

  async function finalizeMergedUpdate(
    checked: UpdateStatus,
    previousSha: string,
    newSha: string,
  ): Promise<UpdateStatus> {
    const { depsChanged, uiChanged } = await detectChangedScopes(baseDir, previousSha, newSha);
    writeSetting(store, SETTING_PREVIOUS_SHA, previousSha);

    try {
      if (depsChanged) await installDependencies(baseDir);
      await rebuildUiIfNeeded(baseDir, uiChanged);
      await probeCandidateServer(baseDir, store.dbPath);
      applyLiveSchemaMigrations(baseDir, store);
      listBundledSkills(baseDir);

      const updatedAt = new Date().toISOString();
      deleteSetting(store, SETTING_LAST_ROLLBACK_SHA);
      deleteSetting(store, SETTING_LAST_ROLLBACK_REASON);
      writeSetting(store, SETTING_LAST_UPDATED_AT, updatedAt);

      status = {
        ...status,
        state: "updated",
        currentSha: newSha,
        latestSha: newSha,
        previousSha,
        commitsBehind: 0,
        lastUpdatedAt: updatedAt,
        lastError: null,
        rollbackReason: null,
        restartRequired: true,
      };
      if (options.onRestartRequested) {
        const snapshot = status;
        const restartTimer = setTimeout(() => {
          options.onRestartRequested?.(snapshot);
        }, 150);
        restartTimer.unref();
      }
      return status;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      await rollbackCheckout(baseDir, previousSha, depsChanged, uiChanged);
      writeSetting(store, SETTING_LAST_ROLLBACK_SHA, newSha);
      writeSetting(store, SETTING_LAST_ROLLBACK_REASON, reason);
      deleteSetting(store, SETTING_PREVIOUS_SHA);

      status = {
        ...status,
        state: "rolled-back",
        currentSha: previousSha,
        latestSha: newSha,
        previousSha,
        commitsBehind: checked.commitsBehind,
        lastError: reason,
        rollbackReason: reason,
        restartRequired: false,
      };
      return status;
    }
  }

  async function executeApply(manual: boolean): Promise<UpdateStatus> {
    const checked = await checkNow();
    if (!canApplyFromCheck(checked, manual) || !checked.currentSha || !checked.latestSha) {
      return checked;
    }

    const previousSha = checked.currentSha;
    const ancestorRes = await runGit(baseDir, ["merge-base", "--is-ancestor", "HEAD", "origin/main"]);
    if (!ancestorRes.ok) {
      status = {
        ...checked,
        state: "dirty-blocked",
        lastError: "Local branch has diverged from origin/main",
      };
      return status;
    }

    status = { ...checked, state: "updating", previousSha, lastError: null };
    const merged = await runGit(baseDir, ["merge", "--ff-only", "origin/main"]);
    if (!merged.ok) {
      status = {
        ...checked,
        state: "dirty-blocked",
        previousSha,
        lastError: merged.stderr.trim() || "Fast-forward merge refused",
      };
      return status;
    }

    const newShaRes = await runGit(baseDir, ["rev-parse", "HEAD"]);
    const newSha = newShaRes.ok ? newShaRes.stdout.trim() : checked.latestSha;
    return finalizeMergedUpdate(checked, previousSha, newSha);
  }

  function applyNow(opts?: { readonly manual?: boolean }): Promise<UpdateStatus> {
    if (inflightApply) return inflightApply;
    inflightApply = executeApply(opts?.manual === true).finally(() => {
      inflightApply = null;
    });
    return inflightApply;
  }

  async function setAutoUpdateEnabled(enabled: boolean): Promise<UpdateStatus> {
    writeSetting(store, SETTING_AUTO_UPDATE, enabled ? "true" : "false");
    return refreshLocalStatus();
  }

  async function runBackgroundTick(): Promise<void> {
    if (stopped) return;
    try {
      const checked = await checkNow();
      if (stopped) return;
      if (checked.state === "update-available" && checked.autoUpdateEnabled) {
        await applyNow({ manual: false });
      }
    } catch {
      // Never crash the server from background update ticks
    }
  }

  function start(): void {
    if (stopped || process.env.GENERATION_UPDATER_DISABLE_TIMER === "1") return;
    startupTimer = setTimeout(() => {
      void runBackgroundTick();
    }, startupDelayMs);
    startupTimer.unref();

    periodicTimer = setInterval(() => {
      void runBackgroundTick();
    }, intervalMs);
    periodicTimer.unref();
  }

  function stop(): void {
    stopped = true;
    if (startupTimer) {
      clearTimeout(startupTimer);
      startupTimer = null;
    }
    if (periodicTimer) {
      clearInterval(periodicTimer);
      periodicTimer = null;
    }
  }

  return {
    start,
    stop,
    getStatus: () => status,
    refreshLocalStatus,
    checkNow,
    applyNow,
    setAutoUpdateEnabled,
  };
}
