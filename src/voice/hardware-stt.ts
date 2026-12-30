import { existsSync } from "node:fs";
import { arch, cpus, platform, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { resolveDataDir } from "../db.ts";

export type HostOs = "darwin" | "linux" | "win32";
export type GpuVendor = "apple-silicon" | "nvidia" | "amd" | "intel" | "none";
export type SttBackend =
  | "whisper-cpp-metal"
  | "mlx-whisper"
  | "faster-whisper-cuda"
  | "whisper-cpp-cuda"
  | "whisper-cpp-vulkan"
  | "whisper-cpp-cpu";

export type SttTier =
  | "apple-high"
  | "apple-mid"
  | "cuda-high"
  | "cuda-mid"
  | "vulkan-gpu"
  | "cpu-fast"
  | "cpu-lite";

export interface HardwareProbe {
  readonly os: HostOs;
  readonly arch: string;
  readonly cpuCores: number;
  readonly totalRamGb: number;
  readonly gpuVendor: GpuVendor;
  readonly gpuName: string | null;
  readonly vramGb: number | null;
  readonly installedTools: readonly string[];
}

export interface LocalSttPlan {
  readonly tier: SttTier;
  readonly backend: SttBackend;
  readonly alternateBackend: SttBackend | null;
  readonly model: string;
  readonly modelFileName: string;
  readonly estimatedLatency: string;
  readonly rationale: string;
  readonly installCommands: readonly string[];
  readonly modelDownloadUrl: string;
  readonly localApiKeyRequired: false;
  readonly detectedBinary: string | null;
  readonly readyToTranscribe: boolean;
}

const GGML_BASE_URL = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main";
const PROBE_TOOLS = [
  "whisper-cli",
  "whisper-cpp",
  "mlx_whisper",
  "faster-whisper",
  "ffmpeg",
  "pw-record",
  "arecord",
  "wl-copy",
  "wtype",
  "xdotool",
  "pbcopy",
  "hs",
] as const;

export function resolveVoiceDir(baseDir = process.cwd()): string {
  return join(resolveDataDir(baseDir), "voice");
}

export function resolveVoiceModelsDir(baseDir = process.cwd()): string {
  return join(resolveVoiceDir(baseDir), "models");
}

export function resolveModelPath(baseDir: string, modelFileName: string): string {
  const explicit = process.env.GENERATION_STT_MODEL_PATH?.trim();
  if (explicit) return resolve(explicit);
  return join(resolveVoiceModelsDir(baseDir), modelFileName);
}

function normalizeHostOs(raw: string): HostOs {
  if (raw === "darwin") return "darwin";
  if (raw === "win32") return "win32";
  return "linux";
}

function runQuickProbe(cmd: readonly string[]): string | null {
  try {
    const proc = Bun.spawnSync([...cmd], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      timeout: 3_500,
    });
    if (proc.exitCode !== 0) return null;
    const text = new TextDecoder().decode(proc.stdout).trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

function probeNvidiaGpu(): { readonly gpuName: string; readonly vramGb: number } | null {
  const out = runQuickProbe([
    "nvidia-smi",
    "--query-gpu=name,memory.total",
    "--format=csv,noheader,nounits",
  ]);
  if (!out) return null;
  const firstLine = out.split(/\r?\n/)[0]?.trim() ?? "";
  const parts = firstLine.split(",").map((p) => p.trim());
  const name = parts[0] || "NVIDIA GPU";
  const mib = Number.parseFloat(parts[1] ?? "0");
  const vramGb = Number.isFinite(mib) && mib > 0 ? Math.max(1, Math.round(mib / 1024)) : 4;
  return { gpuName: name, vramGb };
}

function probeLinuxAmdOrIntelGpu(): { readonly vendor: GpuVendor; readonly name: string | null } {
  const rocm = runQuickProbe(["rocminfo"]);
  if (rocm && /AMD|Radeon/i.test(rocm)) {
    return { vendor: "amd", name: "AMD ROCm/Vulkan GPU" };
  }
  const pci = runQuickProbe(["lspci"]);
  if (!pci) return { vendor: "none", name: null };
  const gpuLine = pci.split(/\r?\n/).find((l) => /VGA|3D|Display/i.test(l)) ?? "";
  if (/AMD|ATI|Radeon/i.test(gpuLine)) return { vendor: "amd", name: gpuLine.trim().slice(0, 80) };
  if (/Intel/i.test(gpuLine)) return { vendor: "intel", name: gpuLine.trim().slice(0, 80) };
  return { vendor: "none", name: null };
}

function probeWindowsAmdOrIntelGpu(): { readonly vendor: GpuVendor; readonly name: string | null } {
  const wmic = runQuickProbe(["wmic", "path", "win32_VideoController", "get", "name"]);
  if (!wmic) return { vendor: "none", name: null };
  if (/AMD|Radeon/i.test(wmic)) return { vendor: "amd", name: "AMD Radeon GPU" };
  if (/Intel/i.test(wmic)) return { vendor: "intel", name: "Intel Integrated GPU" };
  return { vendor: "none", name: null };
}

function probeAmdOrIntelGpu(hostOs: HostOs): { readonly vendor: GpuVendor; readonly name: string | null } {
  if (hostOs === "linux") return probeLinuxAmdOrIntelGpu();
  if (hostOs === "win32") return probeWindowsAmdOrIntelGpu();
  return { vendor: "none", name: null };
}

function detectInstalledTools(): string[] {
  const found: string[] = [];
  for (const tool of PROBE_TOOLS) {
    if (Bun.which(tool)) found.push(tool);
  }
  return found;
}

export function probeLocalHardware(): HardwareProbe {
  const hostOs = normalizeHostOs(platform());
  const hostArch = arch();
  const cpuCores = Math.max(1, cpus().length);
  const totalRamGb = Math.max(1, Math.round(totalmem() / (1024 * 1024 * 1024)));
  const installedTools = detectInstalledTools();

  if (hostOs === "darwin" && hostArch === "arm64") {
    const chip = runQuickProbe(["sysctl", "-n", "machdep.cpu.brand_string"]) ?? "Apple Silicon";
    return {
      os: hostOs,
      arch: hostArch,
      cpuCores,
      totalRamGb,
      gpuVendor: "apple-silicon",
      gpuName: chip,
      vramGb: totalRamGb,
      installedTools,
    };
  }

  const nvidia = probeNvidiaGpu();
  if (nvidia) {
    return {
      os: hostOs,
      arch: hostArch,
      cpuCores,
      totalRamGb,
      gpuVendor: "nvidia",
      gpuName: nvidia.gpuName,
      vramGb: nvidia.vramGb,
      installedTools,
    };
  }

  const fallbackGpu = probeAmdOrIntelGpu(hostOs);
  return {
    os: hostOs,
    arch: hostArch,
    cpuCores,
    totalRamGb,
    gpuVendor: fallbackGpu.vendor,
    gpuName: fallbackGpu.name,
    vramGb: null,
    installedTools,
  };
}

function findInstalledSttBinary(tools: readonly string[], preferred: SttBackend): string | null {
  const set = new Set(tools);
  if (preferred === "mlx-whisper" && set.has("mlx_whisper")) return "mlx_whisper";
  if (preferred === "faster-whisper-cuda" && set.has("faster-whisper")) return "faster-whisper";
  if (set.has("whisper-cli")) return "whisper-cli";
  if (set.has("whisper-cpp")) return "whisper-cpp";
  if (set.has("mlx_whisper")) return "mlx_whisper";
  if (set.has("faster-whisper")) return "faster-whisper";
  return null;
}

function selectApplePlan(probe: HardwareProbe): Omit<LocalSttPlan, "detectedBinary" | "readyToTranscribe"> {
  const preferMlx =
    probe.installedTools.includes("mlx_whisper") &&
    !probe.installedTools.includes("whisper-cli") &&
    !probe.installedTools.includes("whisper-cpp");
  const backend: SttBackend = preferMlx ? "mlx-whisper" : "whisper-cpp-metal";
  const alternateBackend: SttBackend = preferMlx ? "whisper-cpp-metal" : "mlx-whisper";

  if (probe.totalRamGb >= 16) {
    const modelFileName = "ggml-large-v3-turbo-q5_0.bin";
    return {
      tier: "apple-high",
      backend,
      alternateBackend,
      model: "large-v3-turbo",
      modelFileName,
      estimatedLatency: "<0.8s (Metal GPU)",
      rationale: `Apple Silicon with ${probe.totalRamGb} GB unified memory runs large-v3-turbo locally at Metal speed.`,
      installCommands: [
        "brew install whisper-cpp ffmpeg",
        "bun run voice:setup --download-model",
      ],
      modelDownloadUrl: `${GGML_BASE_URL}/${modelFileName}`,
      localApiKeyRequired: false,
    };
  }

  const useMedium = probe.totalRamGb >= 12;
  const model = useMedium ? "medium" : "small";
  const modelFileName = useMedium ? "ggml-medium-q5_0.bin" : "ggml-small-q5_1.bin";
  return {
    tier: "apple-mid",
    backend,
    alternateBackend,
    model,
    modelFileName,
    estimatedLatency: "<1.0s (Metal GPU)",
    rationale: `Apple Silicon with ${probe.totalRamGb} GB unified memory fits quantized ${model} cleanly without memory pressure.`,
    installCommands: [
      "brew install whisper-cpp ffmpeg",
      "bun run voice:setup --download-model",
    ],
    modelDownloadUrl: `${GGML_BASE_URL}/${modelFileName}`,
    localApiKeyRequired: false,
  };
}

function selectNvidiaPlan(probe: HardwareProbe): Omit<LocalSttPlan, "detectedBinary" | "readyToTranscribe"> | null {
  const vram = probe.vramGb ?? 0;
  if (vram < 4) return null;

  const isWin = probe.os === "win32";
  const installCommands = isWin
    ? [
        "winget install Gyan.FFmpeg",
        "uv tool install faster-whisper  # or install whisper.cpp CUDA binary on PATH",
        "bun run voice:setup --download-model",
      ]
    : [
        "uv tool install faster-whisper  # or install whisper.cpp with CUDA support",
        "bun run voice:setup --download-model",
      ];

  if (vram >= 8) {
    const modelFileName = "ggml-large-v3-turbo-q5_0.bin";
    return {
      tier: "cuda-high",
      backend: "faster-whisper-cuda",
      alternateBackend: "whisper-cpp-cuda",
      model: "large-v3-turbo",
      modelFileName,
      estimatedLatency: "<0.5s (NVIDIA CUDA)",
      rationale: `${probe.gpuName ?? "NVIDIA GPU"} (${vram} GB VRAM) runs large-v3-turbo locally with sub-second latency.`,
      installCommands,
      modelDownloadUrl: `${GGML_BASE_URL}/${modelFileName}`,
      localApiKeyRequired: false,
    };
  }

  const model = vram >= 6 ? "medium" : "small";
  const modelFileName = vram >= 6 ? "ggml-medium-q5_0.bin" : "ggml-small-q5_1.bin";
  return {
    tier: "cuda-mid",
    backend: "faster-whisper-cuda",
    alternateBackend: "whisper-cpp-cuda",
    model,
    modelFileName,
    estimatedLatency: "<0.9s (NVIDIA CUDA)",
    rationale: `${probe.gpuName ?? "NVIDIA GPU"} (${vram} GB VRAM) balances accuracy and speed on ${model}.`,
    installCommands,
    modelDownloadUrl: `${GGML_BASE_URL}/${modelFileName}`,
    localApiKeyRequired: false,
  };
}

function selectVulkanOrCpuPlan(probe: HardwareProbe): Omit<LocalSttPlan, "detectedBinary" | "readyToTranscribe"> {
  const isWin = probe.os === "win32";
  const installCommands = isWin
    ? [
        "winget install Gyan.FFmpeg",
        "Install whisper-cli (whisper.cpp release) onto PATH",
        "bun run voice:setup --download-model",
      ]
    : [
        "Install whisper-cli (whisper.cpp) and ffmpeg via your package manager",
        "bun run voice:setup --download-model",
      ];

  if (probe.gpuVendor === "amd") {
    const modelFileName = "ggml-small-q5_1.bin";
    return {
      tier: "vulkan-gpu",
      backend: "whisper-cpp-vulkan",
      alternateBackend: "whisper-cpp-cpu",
      model: "small",
      modelFileName,
      estimatedLatency: "<1.2s (Vulkan/ROCm)",
      rationale: `${probe.gpuName ?? "AMD GPU"} runs quantized ggml-small-q5_1 cleanly over Vulkan or ROCm.`,
      installCommands,
      modelDownloadUrl: `${GGML_BASE_URL}/${modelFileName}`,
      localApiKeyRequired: false,
    };
  }

  if (probe.cpuCores >= 6 && probe.totalRamGb >= 8) {
    const modelFileName = "ggml-small-q5_1.bin";
    return {
      tier: "cpu-fast",
      backend: "whisper-cpp-cpu",
      alternateBackend: null,
      model: "small",
      modelFileName,
      estimatedLatency: "~1.2-2.0s (CPU quantized)",
      rationale: `${probe.cpuCores} CPU cores and ${probe.totalRamGb} GB RAM run quantized ggml-small-q5_1 fast without a discrete GPU.`,
      installCommands,
      modelDownloadUrl: `${GGML_BASE_URL}/${modelFileName}`,
      localApiKeyRequired: false,
    };
  }

  const modelFileName = "ggml-base-q5_1.bin";
  return {
    tier: "cpu-lite",
    backend: "whisper-cpp-cpu",
    alternateBackend: null,
    model: "base",
    modelFileName,
    estimatedLatency: "<1.2s (CPU quantized)",
    rationale: `${probe.cpuCores} CPU cores and ${probe.totalRamGb} GB RAM stay responsive with lightweight ggml-base-q5_1.`,
    installCommands,
    modelDownloadUrl: `${GGML_BASE_URL}/${modelFileName}`,
    localApiKeyRequired: false,
  };
}

export function selectBestLocalSttPlan(probe: HardwareProbe, baseDir = process.cwd()): LocalSttPlan {
  let core: Omit<LocalSttPlan, "detectedBinary" | "readyToTranscribe">;
  if (probe.os === "darwin" && probe.gpuVendor === "apple-silicon") {
    core = selectApplePlan(probe);
  } else if (probe.gpuVendor === "nvidia") {
    core = selectNvidiaPlan(probe) ?? selectVulkanOrCpuPlan(probe);
  } else {
    core = selectVulkanOrCpuPlan(probe);
  }

  const detectedBinary = findInstalledSttBinary(probe.installedTools, core.backend);
  const customCmdConfigured = Boolean(process.env.GENERATION_STT_CMD_JSON?.trim());
  const modelFileReady =
    detectedBinary === "mlx_whisper" ||
    detectedBinary === "faster-whisper" ||
    existsSync(resolveModelPath(baseDir, core.modelFileName));

  return {
    ...core,
    detectedBinary,
    readyToTranscribe: customCmdConfigured || (detectedBinary !== null && modelFileReady),
  };
}
