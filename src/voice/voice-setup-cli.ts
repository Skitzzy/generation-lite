import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  type HardwareProbe,
  type HostOs,
  type LocalSttPlan,
  probeLocalHardware,
  resolveModelPath,
  selectBestLocalSttPlan,
} from "./hardware-stt.ts";
import { buildHotkeyBundle, type HotkeyBundle, installHotkeyHelper, validateServerUrl } from "./hotkey-templates.ts";

const MODEL_DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1_000;

function writeLine(text = ""): void {
  process.stdout.write(`${text}\n`);
}

function readFlag(argv: readonly string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx < 0) return undefined;
  const next = argv[idx + 1];
  return next && !next.startsWith("--") ? next : undefined;
}

function parseOsFlag(raw: string | undefined, fallback: HostOs): HostOs {
  if (raw === "linux" || raw === "darwin" || raw === "win32") return raw;
  return fallback;
}

function printHelp(): void {
  writeLine("Generation Lite Local Voice Speech-to-Text Setup");
  writeLine("");
  writeLine("Usage:");
  writeLine("  bun run voice:setup                      Inspect local hardware and recommended local STT model");
  writeLine("  bun run voice:setup --download-model     Download recommended GGML model into data/voice/models/");
  writeLine("  bun run voice:setup --print-hotkey       Print cross-OS global Super+V dictation helper & bindings");
  writeLine("  bun run voice:setup --install-hotkey     Write executable hotkey helper into data/voice/ & show bindings");
  writeLine("  bun run voice:setup --os linux|darwin|win32  Target a specific OS for hotkey output");
  writeLine("  bun run voice:setup --url http://127.0.0.1:3140  Override local Generation Lite server URL");
  writeLine("  bun run voice:setup --json               Output machine-readable JSON");
}

function printHardwareSummary(hardware: HardwareProbe, plan: LocalSttPlan, hotkey: HotkeyBundle): void {
  writeLine("Generation Lite Local Speech-to-Text (100% local, zero API keys)");
  writeLine(`  OS / Arch   : ${hardware.os}/${hardware.arch}`);
  writeLine(`  CPU / RAM   : ${hardware.cpuCores} cores / ${hardware.totalRamGb} GB RAM`);
  writeLine(
    `  GPU         : ${hardware.gpuName ?? hardware.gpuVendor}${hardware.vramGb ? ` (${hardware.vramGb} GB VRAM)` : ""}`,
  );
  writeLine(`  Recommended : ${plan.backend} · model ${plan.model} (${plan.estimatedLatency})`);
  writeLine(`  Rationale   : ${plan.rationale}`);
  writeLine(`  Ready now   : ${plan.readyToTranscribe ? "yes" : "no (install steps below)"}`);
  writeLine(`  Hotkey      : ${hotkey.defaultShortcut} (${hotkey.avoidedConflict})`);
  writeLine("");
  writeLine("Install steps:");
  for (const step of plan.installCommands) {
    writeLine(`  - ${step}`);
  }
  writeLine("");
  writeLine('Run "bun run voice:setup --print-hotkey" or "--install-hotkey" for global voice-to-paste setup.');
}

function printHotkeyDetails(bundle: HotkeyBundle, installed: boolean): void {
  writeLine(`Global Voice Dictation Hotkey (${bundle.os})`);
  writeLine(`  Shortcut : ${bundle.defaultShortcut}`);
  writeLine(`  Note     : ${bundle.avoidedConflict}`);
  writeLine(`  Helper   : ${bundle.helperInstallPath}${installed ? " (written)" : " (run --install-hotkey to write)"}`);
  writeLine("");
  for (const item of bundle.compositorSnippets) {
    writeLine(`--- ${item.name} (${item.configPath}) ---`);
    writeLine(item.snippet);
    writeLine("");
  }
}

async function downloadRecommendedModel(baseDir: string, plan: LocalSttPlan): Promise<string> {
  const destPath = resolveModelPath(baseDir, plan.modelFileName);
  mkdirSync(dirname(destPath), { recursive: true });
  const partPath = `${destPath}.part`;
  try {
    const res = await fetch(plan.modelDownloadUrl, {
      signal: AbortSignal.timeout(MODEL_DOWNLOAD_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Model download failed (HTTP ${res.status}) for ${plan.modelDownloadUrl}`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    writeFileSync(partPath, bytes);
    renameSync(partPath, destPath);
    return destPath;
  } catch (err) {
    rmSync(partPath, { force: true });
    throw err;
  }
}

async function main(argv: readonly string[]): Promise<void> {
  if (argv.includes("--help") || argv.includes("-h") || argv.includes("help")) {
    printHelp();
    return;
  }

  const baseDir = resolve(process.cwd());
  const jsonMode = argv.includes("--json");
  const printHotkey = argv.includes("--print-hotkey");
  const installHotkey = argv.includes("--install-hotkey");
  const downloadModel = argv.includes("--download-model");
  const serverUrl = validateServerUrl(
    readFlag(argv, "--url") ?? `http://127.0.0.1:${process.env.GENERATION_PORT ?? "3140"}`,
  );

  const hardware = probeLocalHardware();
  const targetOs = parseOsFlag(readFlag(argv, "--os"), hardware.os);
  const plan = selectBestLocalSttPlan(hardware, baseDir);

  let downloadedModelPath: string | null = null;
  if (downloadModel) {
    downloadedModelPath = await downloadRecommendedModel(baseDir, plan);
  }

  const hotkey = installHotkey
    ? installHotkeyHelper(targetOs, serverUrl, baseDir)
    : buildHotkeyBundle(targetOs, serverUrl, baseDir);

  if (jsonMode) {
    writeLine(
      JSON.stringify(
        { hardware, plan, hotkey, downloadedModelPath, hotkeyInstalled: installHotkey },
        null,
        2,
      ),
    );
    return;
  }

  if (downloadedModelPath) {
    writeLine(`Downloaded local STT model to: ${downloadedModelPath}`);
  }
  if (printHotkey || installHotkey) {
    printHotkeyDetails(hotkey, installHotkey);
    return;
  }
  printHardwareSummary(hardware, plan, hotkey);
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
