import { join, resolve } from "node:path";
import { GenerationStore, resolveDbPath } from "./db.ts";
import { RESTART_EXIT_CODE, rollbackToRecordedPreviousSha } from "./updater.ts";

export interface SupervisorOptions {
  readonly baseDir: string;
  readonly host: string;
  readonly port: number;
  readonly dbPath: string;
  readonly healthTimeoutMs?: number;
}

const DEFAULT_HEALTH_TIMEOUT_MS = 15_000;

function decodeHealthOk(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  return "ok" in raw && (raw as { readonly ok?: unknown }).ok === true;
}

async function waitForChildHealth(
  origin: string,
  child: ReturnType<typeof Bun.spawn>,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return false;
    try {
      const res = await fetch(`${origin}/api/health`);
      if (res.status === 200) {
        const body: unknown = await res.json();
        if (decodeHealthOk(body)) return true;
      }
    } catch {
      // Child still booting
    }
    await Bun.sleep(150);
  }
  return false;
}

function parsePortFlag(argv: readonly string[]): number {
  const idx = argv.indexOf("--port");
  const fromFlag = idx >= 0 ? Number(argv[idx + 1]) : NaN;
  if (Number.isInteger(fromFlag) && fromFlag > 0 && fromFlag <= 65535) return fromFlag;
  const fromEnv = Number(process.env.GENERATION_PORT ?? process.env.PORT ?? "3140");
  return Number.isInteger(fromEnv) && fromEnv > 0 && fromEnv <= 65535 ? fromEnv : 3140;
}

function spawnServerChild(options: SupervisorOptions): ReturnType<typeof Bun.spawn> {
  const entry = join(options.baseDir, "src", "server.ts");
  return Bun.spawn([process.execPath, entry, "--port", String(options.port)], {
    cwd: options.baseDir,
    env: {
      ...process.env,
      GENERATION_HOST: options.host,
      GENERATION_PORT: String(options.port),
      GENERATION_DB_PATH: options.dbPath,
      GENERATION_SUPERVISED: "1",
    },
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
}

async function attemptSupervisedRollback(options: SupervisorOptions): Promise<boolean> {
  const store = new GenerationStore(options.dbPath);
  try {
    return await rollbackToRecordedPreviousSha(options.baseDir, store);
  } finally {
    store.close();
  }
}

async function stopUnhealthyChild(
  child: ReturnType<typeof Bun.spawn>,
  postUpdateRestart: boolean,
  options: SupervisorOptions,
): Promise<boolean> {
  try {
    child.kill();
  } catch {
    // Already exited
  }
  await child.exited;
  if (!postUpdateRestart) return false;
  console.error("[supervisor] Updated server failed health check; rolling back to previous commit.");
  return attemptSupervisedRollback(options);
}

export async function runSupervisor(options: SupervisorOptions): Promise<number> {
  const origin = `http://${options.host}:${options.port}`;
  const healthTimeoutMs = options.healthTimeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS;
  let shuttingDown = false;
  let activeChild: ReturnType<typeof Bun.spawn> | null = null;
  let postUpdateRestart = false;

  const handleSignal = (): void => {
    shuttingDown = true;
    try {
      activeChild?.kill();
    } catch {
      // Ignore already exited child
    }
  };
  process.on("SIGINT", handleSignal);
  process.on("SIGTERM", handleSignal);

  try {
    while (!shuttingDown) {
      activeChild = spawnServerChild(options);
      const healthy = await waitForChildHealth(origin, activeChild, healthTimeoutMs);
      if (!healthy && !shuttingDown) {
        const shouldRetry = await stopUnhealthyChild(activeChild, postUpdateRestart, options);
        postUpdateRestart = false;
        if (shouldRetry) continue;
        return 1;
      }

      postUpdateRestart = false;
      const exitCode = await activeChild.exited;
      activeChild = null;
      if (shuttingDown) return 0;
      if (exitCode === RESTART_EXIT_CODE) {
        process.stdout.write("[supervisor] Reloading Generation Lite after update...\n");
        postUpdateRestart = true;
        continue;
      }
      return exitCode;
    }
    return 0;
  } finally {
    process.off("SIGINT", handleSignal);
    process.off("SIGTERM", handleSignal);
  }
}

if (import.meta.main) {
  const baseDir = resolve(process.cwd());
  const port = parsePortFlag(process.argv.slice(2));
  const host = process.env.GENERATION_HOST?.trim() || "127.0.0.1";
  const dbPath = resolveDbPath(baseDir);
  runSupervisor({ baseDir, host, port, dbPath })
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
