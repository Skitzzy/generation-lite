import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";

export interface VoiceMicButtonProps {
  readonly onTranscript: (text: string) => void;
  readonly disabled?: boolean;
}

interface VoicePlanSummary {
  readonly backend: string;
  readonly model: string;
  readonly estimatedLatency: string;
  readonly rationale: string;
  readonly installCommands: readonly string[];
  readonly readyToTranscribe: boolean;
}

interface VoiceHardwareResponse {
  readonly ready: boolean;
  readonly defaultShortcut: string;
  readonly plan: VoicePlanSummary;
}

type MicPhase = "idle" | "recording" | "transcribing";

function extractObject(raw: unknown): object | null {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function decodeHardwareResponse(raw: unknown): VoiceHardwareResponse | null {
  const root = extractObject(raw) as {
    readonly ready?: unknown;
    readonly plan?: unknown;
    readonly hotkey?: unknown;
  } | null;
  if (!root) return null;
  const planObj = extractObject(root.plan) as {
    readonly backend?: unknown;
    readonly model?: unknown;
    readonly estimatedLatency?: unknown;
    readonly rationale?: unknown;
    readonly installCommands?: unknown;
    readonly readyToTranscribe?: unknown;
  } | null;
  if (!planObj) return null;
  const hotkeyObj = extractObject(root.hotkey) as { readonly defaultShortcut?: unknown } | null;
  const installCommands = Array.isArray(planObj.installCommands)
    ? planObj.installCommands.filter((item): item is string => typeof item === "string")
    : [];
  return {
    ready: root.ready === true,
    defaultShortcut: asString(hotkeyObj?.defaultShortcut, "Super+V"),
    plan: {
      backend: asString(planObj.backend, "whisper-cpp-cpu"),
      model: asString(planObj.model, "small"),
      estimatedLatency: asString(planObj.estimatedLatency, "<2s"),
      rationale: asString(planObj.rationale, "Local speech-to-text with zero API keys."),
      installCommands,
      readyToTranscribe: planObj.readyToTranscribe === true,
    },
  };
}

function decodeTranscriptText(raw: unknown): string {
  const obj = extractObject(raw) as { readonly text?: unknown } | null;
  return obj && typeof obj.text === "string" ? obj.text.trim() : "";
}

function decodeErrorMessage(raw: unknown, fallback: string): string {
  const obj = extractObject(raw) as { readonly error?: unknown } | null;
  return obj && typeof obj.error === "string" && obj.error.trim() ? obj.error.trim() : fallback;
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "audio/webm";
  for (const candidate of ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "audio/webm";
}

function MicIcon({ active }: { readonly active: boolean }): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="9"
        y="3"
        width="6"
        height="11"
        rx="3"
        stroke={active ? "var(--gl-danger)" : "currentColor"}
        strokeWidth="1.8"
      />
      <path
        d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6"
        stroke={active ? "var(--gl-danger)" : "currentColor"}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface VoiceSetupDialogProps {
  readonly open: boolean;
  readonly info: VoiceHardwareResponse | null;
  readonly errorText: string | null;
  readonly onOpenChange: (next: boolean) => void;
}

function VoiceSetupDialog({ open, info, errorText, onOpenChange }: VoiceSetupDialogProps): React.JSX.Element {
  const commands = [
    ...(info?.plan.installCommands ?? ["bun run voice:setup"]),
    "bun run voice:setup --install-hotkey",
  ].join("\n");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop className="gl-dialog-backdrop" />
      <DialogContent className="gl-dialog-content">
        <div className="gl-dialog-header">
          <DialogTitle className="gl-dialog-title">Local Voice Dictation</DialogTitle>
          <DialogClose className="gl-btn gl-btn-tonal">Close</DialogClose>
        </div>
        {errorText ? (
          <p className="gl-card-body" style={{ color: "var(--gl-danger)" }}>
            {errorText}
          </p>
        ) : null}
        <p className="gl-card-body">
          Recommended: <strong>{info?.plan.backend ?? "local whisper"}</strong> · model{" "}
          <code>{info?.plan.model ?? "small"}</code> ({info?.plan.estimatedLatency ?? "local"}). Global hotkey:{" "}
          <strong>{info?.defaultShortcut ?? "Super+V"}</strong> (in-app: <strong>Alt+V</strong>).
        </p>
        {info?.plan.rationale ? <p className="gl-card-body">{info.plan.rationale}</p> : null}
        <pre className="gl-skill-pre">{commands}</pre>
      </DialogContent>
    </Dialog>
  );
}

export function VoiceMicButton({ onTranscript, disabled = false }: VoiceMicButtonProps): React.JSX.Element {
  const [phase, setPhase] = React.useState<MicPhase>("idle");
  const [info, setInfo] = React.useState<VoiceHardwareResponse | null>(null);
  const [setupOpen, setSetupOpen] = React.useState(false);
  const [errorText, setErrorText] = React.useState<string | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const streamRef = React.useRef<MediaStream | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch("/api/voice/hardware")
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active) return;
        const decoded = decodeHardwareResponse(payload);
        if (decoded) setInfo(decoded);
      })
      .catch(() => {
        // Ignore transient offline error
      });
    return () => {
      active = false;
    };
  }, []);

  const stopMediaTracks = React.useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      streamRef.current = null;
    }
  }, []);

  const uploadBlob = React.useCallback(
    async (blob: Blob, mime: string) => {
      setPhase("transcribing");
      try {
        const res = await fetch("/api/voice/transcribe", {
          method: "POST",
          headers: { "content-type": mime.split(";")[0] || "audio/webm" },
          body: blob,
        });
        const payload: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          setErrorText(decodeErrorMessage(payload, "Local speech-to-text is not configured yet."));
          setSetupOpen(true);
          return;
        }
        const text = decodeTranscriptText(payload);
        if (text) onTranscript(text);
      } catch {
        setErrorText("Could not reach local transcription endpoint.");
        setSetupOpen(true);
      } finally {
        setPhase("idle");
      }
    },
    [onTranscript],
  );

  const startRecording = React.useCallback(async () => {
    if (info && !info.ready) {
      setErrorText(null);
      setSetupOpen(true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorText("Microphone recording is unavailable in this browser.");
      setSetupOpen(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickRecorderMime();
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopMediaTracks();
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        recorderRef.current = null;
        void uploadBlob(blob, mime);
      };
      recorder.start();
      setPhase("recording");
    } catch {
      stopMediaTracks();
      setErrorText("Microphone access was denied or no microphone was detected.");
      setSetupOpen(true);
    }
  }, [info, stopMediaTracks, uploadBlob]);

  const toggleRecording = React.useCallback(() => {
    if (disabled || phase === "transcribing") return;
    if (phase === "recording") {
      recorderRef.current?.stop();
      return;
    }
    void startRecording();
  }, [disabled, phase, startRecording]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "v") {
        event.preventDefault();
        toggleRecording();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      stopMediaTracks();
    };
  }, [stopMediaTracks, toggleRecording]);

  const label =
    phase === "recording"
      ? "Stop voice dictation"
      : phase === "transcribing"
        ? "Transcribing voice input"
        : "Voice dictation (Alt+V)";

  return (
    <>
      <Button
        type="button"
        className="gl-btn gl-btn-tonal gl-btn-icon"
        disabled={disabled || phase === "transcribing"}
        onClick={toggleRecording}
        aria-label={label}
        data-voice-phase={phase}
      >
        <MicIcon active={phase === "recording"} />
      </Button>
      <VoiceSetupDialog open={setupOpen} info={info} errorText={errorText} onOpenChange={setSetupOpen} />
    </>
  );
}
