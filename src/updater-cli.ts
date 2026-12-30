import { resolve } from "node:path";
import { GenerationStore, resolveDbPath } from "./db.ts";
import { createUpdateController, type UpdateStatus } from "./updater.ts";

function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 7) : "none";
}

function writeLine(text = ""): void {
  process.stdout.write(`${text}\n`);
}

function printHelp(): void {
  writeLine("Generation Lite Auto-Updater");
  writeLine("");
  writeLine("Usage:");
  writeLine("  bun run update                 Check and fast-forward when clean & auto-update is enabled");
  writeLine("  bun run update --check         Check remote status without modifying files");
  writeLine("  bun run update --apply         Apply fast-forward update now (refuses if tree is dirty)");
  writeLine("  bun run update --enable        Enable automatic background updates");
  writeLine("  bun run update --disable       Disable automatic background updates");
  writeLine("  bun run update --json          Print machine-readable JSON status");
}

function printHumanStatus(status: UpdateStatus): void {
  writeLine(`Generation Lite update status: ${status.state}`);
  writeLine(`  Branch       : ${status.branch ?? "n/a"}`);
  writeLine(`  Current SHA  : ${shortSha(status.currentSha)}`);
  writeLine(`  Latest SHA   : ${shortSha(status.latestSha)}`);
  writeLine(`  Behind       : ${status.commitsBehind} commit(s)`);
  writeLine(
    `  Auto-update  : ${status.autoUpdateEnabled ? "enabled" : status.envAutoUpdateDisabled ? "disabled (GENERATION_AUTO_UPDATE=off)" : "disabled"}`,
  );
  if (status.dirtyFiles.length > 0) {
    writeLine(`  Local edits  : ${status.dirtyFiles.slice(0, 10).join(", ")}`);
    writeLine("  Safe prompt  :");
    writeLine(`    ${status.safeMergePrompt}`);
  }
  if (status.rollbackReason) {
    writeLine(`  Rolled back  : ${status.rollbackReason}`);
  }
  if (status.lastError && status.lastError !== status.rollbackReason) {
    writeLine(`  Detail       : ${status.lastError}`);
  }
  if (status.state === "updated") {
    writeLine("  Next step    : Restart Generation Lite (or run under bun run start:supervised) to load the new build.");
  }
}

async function runCli(argv: readonly string[]): Promise<void> {
  if (argv.includes("--help") || argv.includes("-h") || argv.includes("help")) {
    printHelp();
    return;
  }

  const jsonMode = argv.includes("--json");
  const checkOnly = argv.includes("--check");
  const forceApply = argv.includes("--apply");
  const enableFlag = argv.includes("--enable");
  const disableFlag = argv.includes("--disable");

  const baseDir = resolve(process.cwd());
  const dbPath = resolveDbPath(baseDir);
  const store = new GenerationStore(dbPath);
  const controller = createUpdateController({ baseDir, store });

  try {
    if (enableFlag) {
      await controller.setAutoUpdateEnabled(true);
    } else if (disableFlag) {
      await controller.setAutoUpdateEnabled(false);
    }

    let result: UpdateStatus;
    if (checkOnly || (enableFlag && !forceApply) || (disableFlag && !forceApply)) {
      result = await controller.checkNow();
    } else {
      result = await controller.applyNow({ manual: forceApply });
    }

    if (jsonMode) {
      writeLine(JSON.stringify(result, null, 2));
      return;
    }
    printHumanStatus(result);
  } finally {
    controller.stop();
    store.close();
  }
}

if (import.meta.main) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
