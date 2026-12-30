import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type LocalSttPlan,
  probeLocalHardware,
  resolveModelPath,
  resolveVoiceDir,
  selectBestLocalSttPlan,
} from "./hardware-stt.ts";
import { buildHotkeyBundle } from "./hotkey-templates.ts";

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const MIN_AUDIO_BYTES = 12;
const STT_TIMEOUT_MS = 60_000;
const ALLOWED_FETCH_SITES = new Set(["same-origin", "same-site", "none"]);

const ALLOWED_AUDIO_MIME_TO_EXT: ReadonlyMap<string, string> = new Map([
  ["audio/wav", ".wav"],
  ["audio/x-wav", ".wav"],
  ["audio/wave", ".wav"],
  ["audio/webm", ".webm"],
  ["audio/ogg", ".ogg"],
  ["audio/mp4", ".m4a"],
]);

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

interface ExecOut {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

function voiceJson(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: SECURITY_HEADERS });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isAllowedOrigin(origin: string, bindHost: string): boolean {
  const hosts = ["127\\.0\\.0\\.1", "localhost", escapeRegExp(bindHost)].join("|");
  return new RegExp(`^https?:\\/\\/(?:${hosts})(?::\\d+)?$`, "i").test(origin.trim());
}

function parseBaseMime(rawHeader: string | null): string {
  return (rawHeader ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}

function guardTranscribeRequest(req: Request, bindHost: string): { readonly error?: Response; readonly ext?: string } {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, bindHost)) {
    return { error: voiceJson({ error: "Cross-origin mutation rejected" }, 403) };
  }
  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && !ALLOWED_FETCH_SITES.has(fetchSite)) {
    return { error: voiceJson({ error: "Cross-site mutation rejected" }, 403) };
  }
  const mime = parseBaseMime(req.headers.get("content-type"));
  const ext = ALLOWED_AUDIO_MIME_TO_EXT.get(mime);
  if (!ext) {
    return {
      error: voiceJson(
        { error: "Unsupported audio Content-Type. Expected audio/wav, audio/webm, audio/ogg, or audio/mp4." },
        415,
      ),
    };
  }
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES) {
    return { error: voiceJson({ error: "Audio payload exceeds 15 MiB limit" }, 413) };
  }
  return { ext };
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.byteLength < offset + length) return "";
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function hasValidContainerMagic(bytes: Uint8Array, ext: string): boolean {
  if (ext === ".wav") {
    return readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WAVE";
  }
  if (ext === ".webm") {
    return bytes.byteLength >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }
  if (ext === ".ogg") {
    return readAscii(bytes, 0, 4) === "OggS";
  }
  if (ext === ".m4a") {
    return readAscii(bytes, 4, 4) === "ftyp";
  }
  return false;
}

type BoundedBodyOutcome =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly tooLarge: boolean };

function concatChunks(chunks: readonly Uint8Array[], totalBytes: number): Uint8Array {
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

async function readBoundedAudioBody(req: Request, maxBytes: number): Promise<BoundedBodyOutcome> {
  const stream = req.body;
  if (!stream) return { ok: true, bytes: new Uint8Array(0) };
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, tooLarge: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return { ok: true, bytes: concatChunks(chunks, total) };
}

async function runArgvCommand(cmd: readonly string[], cwd: string, timeoutMs = STT_TIMEOUT_MS): Promise<ExecOut> {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const proc = Bun.spawn([...cmd], {
      cwd,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    timer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill();
      } catch {
        // Already exited
      }
    }, timeoutMs);
    timer.unref();
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { ok: !timedOut && exitCode === 0, exitCode, stdout: stdout.trim(), stderr: stderr.trim(), timedOut };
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

function parseCustomSttCommand(wavPath: string): readonly string[] | null {
  const raw = process.env.GENERATION_STT_CMD_JSON?.trim();
  if (!raw) return null;
  try {
    // boundary-ok: zero-dependency runtime decoder strictly requires non-empty string[] argv array
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const args = parsed.filter((item): item is string => typeof item === "string" && item.length > 0);
    if (args.length !== parsed.length) return null;
    const hasPlaceholder = args.some((a) => a.includes("{input}"));
    return hasPlaceholder ? args.map((a) => a.replace(/\{input\}/g, wavPath)) : [...args, wavPath];
  } catch {
    return null;
  }
}

function buildSttArgv(baseDir: string, plan: LocalSttPlan, wavPath: string): readonly string[] | null {
  const custom = parseCustomSttCommand(wavPath);
  if (custom) return custom;

  const bin = plan.detectedBinary;
  if (!bin) return null;
  if (bin === "mlx_whisper") {
    return [bin, wavPath, "--model", `mlx-community/whisper-${plan.model}-mlx`, "--output-format", "txt"];
  }
  if (bin === "faster-whisper") {
    return [bin, wavPath, "--model", plan.model, "--output_format", "txt"];
  }
  const modelPath = resolveModelPath(baseDir, plan.modelFileName);
  if (!existsSync(modelPath)) return null;
  return [bin, "-m", modelPath, "-f", wavPath, "--no-timestamps"];
}

async function ensureWavInput(baseDir: string, inputPath: string, ext: string): Promise<{ readonly wavPath: string; readonly error?: string }> {
  if (ext === ".wav") return { wavPath: inputPath };
  if (!Bun.which("ffmpeg")) {
    return { wavPath: inputPath, error: "ffmpeg is required to decode non-WAV audio. Run: bun run voice:setup" };
  }
  const wavPath = `${inputPath}.16k.wav`;
  const converted = await runArgvCommand(
    ["ffmpeg", "-y", "-i", inputPath, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wavPath],
    baseDir,
    30_000,
  );
  if (!converted.ok || !existsSync(wavPath)) {
    return { wavPath, error: `Audio conversion failed: ${converted.stderr.slice(0, 180) || "ffmpeg error"}` };
  }
  return { wavPath };
}

function handleGetHardware(baseDir: string, url: URL): Response {
  const hardware = probeLocalHardware();
  const plan = selectBestLocalSttPlan(hardware, baseDir);
  const hotkey = buildHotkeyBundle(hardware.os, url.origin, baseDir);
  return voiceJson({
    hardware,
    plan,
    hotkey: {
      os: hotkey.os,
      defaultShortcut: hotkey.defaultShortcut,
      avoidedConflict: hotkey.avoidedConflict,
      helperScriptName: hotkey.helperScriptName,
      compositorCount: hotkey.compositorSnippets.length,
    },
    ready: plan.readyToTranscribe,
  });
}

async function runTranscriptionOnFile(
  baseDir: string,
  plan: LocalSttPlan,
  rawPath: string,
  ext: string,
): Promise<Response> {
  const startedAt = Date.now();
  const prepared = await ensureWavInput(baseDir, rawPath, ext);
  if (prepared.error) {
    return voiceJson({ error: prepared.error, setupCommand: "bun run voice:setup" }, 503);
  }
  const argv = buildSttArgv(baseDir, plan, prepared.wavPath);
  if (!argv) {
    return voiceJson(
      {
        error: "Local speech-to-text engine or model is not installed yet. Run: bun run voice:setup",
        setupCommand: "bun run voice:setup",
        plan,
      },
      503,
    );
  }
  const execRes = await runArgvCommand(argv, baseDir, STT_TIMEOUT_MS);
  if (!execRes.ok) {
    return voiceJson(
      { error: `Local transcription failed: ${execRes.stderr.slice(0, 200) || "engine error"}` },
      500,
    );
  }
  const text = execRes.stdout.replace(/\s+/g, " ").trim();
  return voiceJson({
    text,
    durationMs: Date.now() - startedAt,
    model: plan.model,
    backend: plan.backend,
  });
}

async function handlePostTranscribe(baseDir: string, req: Request, bindHost: string): Promise<Response> {
  const guard = guardTranscribeRequest(req, bindHost);
  if (guard.error || !guard.ext) return guard.error ?? voiceJson({ error: "Invalid request" }, 400);

  const bodyOutcome = await readBoundedAudioBody(req, MAX_AUDIO_BYTES);
  if (!bodyOutcome.ok) {
    return voiceJson({ error: "Audio payload exceeds 15 MiB limit" }, 413);
  }
  const buf = bodyOutcome.bytes;
  if (buf.byteLength < MIN_AUDIO_BYTES) {
    return voiceJson({ error: "Audio payload is empty or too short" }, 400);
  }
  if (!hasValidContainerMagic(buf, guard.ext)) {
    return voiceJson({ error: `Invalid audio container header for ${guard.ext}` }, 400);
  }

  const hardware = probeLocalHardware();
  const plan = selectBestLocalSttPlan(hardware, baseDir);
  const ingestDir = join(resolveVoiceDir(baseDir), `.ingest-${randomBytes(6).toString("hex")}`);
  mkdirSync(ingestDir, { recursive: true });
  const rawPath = join(ingestDir, `audio${guard.ext}`);
  try {
    writeFileSync(rawPath, buf);
    return await runTranscriptionOnFile(baseDir, plan, rawPath, guard.ext);
  } finally {
    rmSync(ingestDir, { recursive: true, force: true });
  }
}

export async function handleVoiceRoute(
  baseDir: string,
  req: Request,
  url: URL,
  bindHost: string,
): Promise<Response | null> {
  if (url.pathname === "/api/voice/hardware" && req.method === "GET") {
    return handleGetHardware(baseDir, url);
  }
  if (url.pathname === "/api/voice/transcribe" && req.method === "POST") {
    return handlePostTranscribe(baseDir, req, bindHost);
  }
  return null;
}
