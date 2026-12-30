import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { type HostOs, resolveVoiceDir } from "./hardware-stt.ts";

export interface CompositorSnippet {
  readonly name: string;
  readonly configPath: string;
  readonly snippet: string;
}

export interface HotkeyBundle {
  readonly os: HostOs;
  readonly defaultShortcut: string;
  readonly avoidedConflict: string;
  readonly helperScriptName: string;
  readonly helperInstallPath: string;
  readonly helperScriptContent: string;
  readonly compositorSnippets: readonly CompositorSnippet[];
}

interface RawOsTemplate {
  readonly defaultShortcut?: unknown;
  readonly avoidedConflict?: unknown;
  readonly compositors?: unknown;
}

interface RawTemplatesDoc {
  readonly linux?: unknown;
  readonly darwin?: unknown;
  readonly win32?: unknown;
}

function decodeCompositorEntry(raw: unknown): CompositorSnippet | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as { readonly name?: unknown; readonly configPath?: unknown; readonly snippet?: unknown };
  if (typeof row.name !== "string" || typeof row.configPath !== "string" || typeof row.snippet !== "string") {
    return null;
  }
  return { name: row.name, configPath: row.configPath, snippet: row.snippet };
}

function decodeOsTemplate(raw: unknown): {
  readonly defaultShortcut: string;
  readonly avoidedConflict: string;
  readonly compositors: readonly CompositorSnippet[];
} | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as RawOsTemplate;
  if (typeof row.defaultShortcut !== "string" || typeof row.avoidedConflict !== "string") return null;
  const compositors = Array.isArray(row.compositors)
    ? row.compositors.map(decodeCompositorEntry).filter((c): c is CompositorSnippet => c !== null)
    : [];
  return {
    defaultShortcut: row.defaultShortcut,
    avoidedConflict: row.avoidedConflict,
    compositors,
  };
}

function loadOsTemplate(baseDir: string, os: HostOs): {
  readonly defaultShortcut: string;
  readonly avoidedConflict: string;
  readonly compositors: readonly CompositorSnippet[];
} {
  const candidates = [
    join(baseDir, "docs", "voice-hotkeys.json"),
    resolve(dirname(import.meta.path), "..", "..", "docs", "voice-hotkeys.json"),
  ];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    // boundary-ok: zero-dependency runtime decoder strictly validates OS hotkey template fields
    const doc = JSON.parse(readFileSync(filePath, "utf8")) as RawTemplatesDoc;
    const rawOs = os === "darwin" ? doc.darwin : os === "win32" ? doc.win32 : doc.linux;
    const decoded = decodeOsTemplate(rawOs);
    if (decoded) return decoded;
  }
  return {
    defaultShortcut: os === "darwin" ? "Option+V" : os === "win32" ? "Win+Alt+V" : "Super+V",
    avoidedConflict: "Preserves standard clipboard paste.",
    compositors: [],
  };
}

const UNSAFE_URL_CHAR_RE = /["'`$\\\r\n\u0000-\u001f\u007f]/;

export function validateServerUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_URL_CHAR_RE.test(trimmed)) {
    throw new Error("Invalid server URL: contains forbidden control or shell characters");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid server URL: "${trimmed}"`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported server URL protocol "${parsed.protocol}" (expected http: or https:)`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Server URL must not embed credentials");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("Server URL must not contain query parameters or fragments");
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${cleanPath}`;
}

export function renderLinuxHotkeyScript(serverUrl: string): string {
  const safeUrl = validateServerUrl(serverUrl);
  return `// Generation Lite Global Voice Toggle (Linux: Super+V)
// Run via: bun "<helper-path>" (press once to record, press again to transcribe & paste into focused app).
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const serverUrl = (process.env.GENERATION_VOICE_URL || ${JSON.stringify(safeUrl)}).replace(/\\/+$/, "");
const stateDir = join(dirname(import.meta.path), ".state");
mkdirSync(stateDir, { recursive: true });
const pidFile = join(stateDir, "rec.pid");
const wavFile = join(stateDir, "capture.wav");

if (existsSync(pidFile)) {
  const pid = Number.parseInt(readFileSync(pidFile, "utf8").trim(), 10);
  rmSync(pidFile, { force: true });
  if (Number.isInteger(pid) && pid > 0) {
    try { process.kill(pid, "SIGINT"); } catch {}
    await Bun.sleep(220);
  }
  if (!existsSync(wavFile) || statSync(wavFile).size < 44) process.exit(0);
  const wavBytes = readFileSync(wavFile);
  rmSync(wavFile, { force: true });
  const res = await fetch(\`\${serverUrl}/api/voice/transcribe\`, {
    method: "POST",
    headers: { "content-type": "audio/wav" },
    body: wavBytes,
  });
  if (!res.ok) process.exit(1);
  const data = (await res.json()) as { readonly text?: string };
  const text = String(data.text ?? "").trim();
  if (!text) process.exit(0);
  if (Bun.which("wl-copy")) {
    Bun.spawnSync(["wl-copy"], { stdin: new TextEncoder().encode(text) });
    if (Bun.which("wtype")) Bun.spawnSync(["wtype", "-M", "ctrl", "v", "-m", "ctrl"]);
  } else if (Bun.which("xclip")) {
    Bun.spawnSync(["xclip", "-selection", "clipboard"], { stdin: new TextEncoder().encode(text) });
    if (Bun.which("xdotool")) Bun.spawnSync(["xdotool", "key", "--clearmodifiers", "ctrl+v"]);
  }
  process.exit(0);
}

rmSync(wavFile, { force: true });
const recCmd = Bun.which("pw-record")
  ? ["pw-record", "--format=s16", "--rate=16000", "--channels=1", wavFile]
  : Bun.which("arecord")
    ? ["arecord", "-q", "-f", "S16_LE", "-r", "16000", "-c", "1", "-t", "wav", wavFile]
    : null;
if (!recCmd) {
  console.error("Install pipewire (pw-record) or alsa-utils (arecord) for microphone capture.");
  process.exit(1);
}
const child = Bun.spawn(recCmd, { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
writeFileSync(pidFile, String(child.pid), "utf8");
child.unref();
`;
}

export function renderMacosHotkeyScript(serverUrl: string): string {
  const safeUrl = validateServerUrl(serverUrl);
  return `// Generation Lite Global Voice Toggle (macOS: Option+V or Cmd+Shift+V)
// Avoids Cmd+V standard paste. Run via: bun "<helper-path>" (toggle start/stop -> transcribe -> pbcopy -> paste).
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const serverUrl = (process.env.GENERATION_VOICE_URL || ${JSON.stringify(safeUrl)}).replace(/\\/+$/, "");
const stateDir = join(dirname(import.meta.path), ".state");
mkdirSync(stateDir, { recursive: true });
const pidFile = join(stateDir, "rec.pid");
const wavFile = join(stateDir, "capture.wav");

if (existsSync(pidFile)) {
  const pid = Number.parseInt(readFileSync(pidFile, "utf8").trim(), 10);
  rmSync(pidFile, { force: true });
  if (Number.isInteger(pid) && pid > 0) {
    try { process.kill(pid, "SIGINT"); } catch {}
    await Bun.sleep(240);
  }
  if (!existsSync(wavFile) || statSync(wavFile).size < 44) process.exit(0);
  const wavBytes = readFileSync(wavFile);
  rmSync(wavFile, { force: true });
  const res = await fetch(\`\${serverUrl}/api/voice/transcribe\`, {
    method: "POST",
    headers: { "content-type": "audio/wav" },
    body: wavBytes,
  });
  if (!res.ok) process.exit(1);
  const data = (await res.json()) as { readonly text?: string };
  const text = String(data.text ?? "").trim();
  if (!text) process.exit(0);
  Bun.spawnSync(["pbcopy"], { stdin: new TextEncoder().encode(text) });
  Bun.spawnSync(["osascript", "-e", 'tell application "System Events" to keystroke "v" using command down']);
  process.exit(0);
}

rmSync(wavFile, { force: true });
const child = Bun.spawn(
  ["ffmpeg", "-y", "-f", "avfoundation", "-i", ":0", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wavFile],
  { stdin: "ignore", stdout: "ignore", stderr: "ignore" },
);
writeFileSync(pidFile, String(child.pid), "utf8");
child.unref();
`;
}

export function renderWindowsHotkeyScript(serverUrl: string): string {
  const safeUrl = validateServerUrl(serverUrl);
  const psSingleQuotedUrl = safeUrl.replace(/'/g, "''");
  return `# Generation Lite Global Voice Toggle (Windows: Win+Alt+V or Ctrl+Alt+V)
# Avoids Win+V (Clipboard History) and Ctrl+V (standard paste).
$ErrorActionPreference = "Stop"
$ServerUrl = if ($env:GENERATION_VOICE_URL) { $env:GENERATION_VOICE_URL } else { '${psSingleQuotedUrl}' }
$StateDir = Join-Path $env:LOCALAPPDATA "generation-lite-voice"
New-Item -ItemType Directory -Force $StateDir | Out-Null
$PidFile = Join-Path $StateDir "rec.pid"
$WavFile = Join-Path $StateDir "capture.wav"

if (Test-Path $PidFile) {
  $RecPid = [int](Get-Content $PidFile -Raw).Trim()
  Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
  Stop-Process -Id $RecPid -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 180
  if (-not (Test-Path $WavFile)) { exit 0 }
  $Bytes = [System.IO.File]::ReadAllBytes($WavFile)
  $Resp = Invoke-RestMethod -Method Post -Uri "$ServerUrl/api/voice/transcribe" -ContentType "audio/wav" -Body $Bytes
  Remove-Item $WavFile -Force -ErrorAction SilentlyContinue
  $Text = ($Resp.text | Out-String).Trim()
  if (-not $Text) { exit 0 }
  Set-Clipboard -Value $Text
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.SendKeys]::SendWait("^v")
  exit 0
}

Remove-Item $WavFile -Force -ErrorAction SilentlyContinue
$Proc = Start-Process -FilePath "ffmpeg" -ArgumentList @("-y", "-f", "dshow", "-i", "audio=default", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", $WavFile) -WindowStyle Hidden -PassThru
Set-Content -Path $PidFile -Value $Proc.Id
`;
}

export function buildHotkeyBundle(os: HostOs, serverUrl: string, baseDir = process.cwd()): HotkeyBundle {
  const cleanUrl = validateServerUrl(serverUrl);
  const helperScriptName = os === "win32" ? "generation-lite-voice.ps1" : "generation-lite-voice.ts";
  const helperInstallPath = join(resolveVoiceDir(baseDir), helperScriptName);
  const template = loadOsTemplate(baseDir, os);
  const helperScriptContent =
    os === "darwin"
      ? renderMacosHotkeyScript(cleanUrl)
      : os === "win32"
        ? renderWindowsHotkeyScript(cleanUrl)
        : renderLinuxHotkeyScript(cleanUrl);

  const compositorSnippets = template.compositors.map((item) => ({
    name: item.name,
    configPath: item.configPath,
    snippet: item.snippet.replace(/\{\{HELPER_PATH\}\}/g, helperInstallPath),
  }));

  return {
    os,
    defaultShortcut: template.defaultShortcut,
    avoidedConflict: template.avoidedConflict,
    helperScriptName,
    helperInstallPath,
    helperScriptContent,
    compositorSnippets,
  };
}

export function installHotkeyHelper(os: HostOs, serverUrl: string, baseDir = process.cwd()): HotkeyBundle {
  const bundle = buildHotkeyBundle(os, serverUrl, baseDir);
  mkdirSync(dirname(bundle.helperInstallPath), { recursive: true });
  writeFileSync(bundle.helperInstallPath, bundle.helperScriptContent, "utf8");
  if (os !== "win32") {
    chmodSync(bundle.helperInstallPath, 0o755);
  }
  return bundle;
}
