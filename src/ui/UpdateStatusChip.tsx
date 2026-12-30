import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";

type UpdaterState =
  | "up-to-date"
  | "update-available"
  | "updating"
  | "updated"
  | "dirty-blocked"
  | "rolled-back"
  | "offline"
  | "disabled"
  | "non-git";

interface UpdateStatusView {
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
  readonly lastError: string | null;
  readonly rollbackReason: string | null;
  readonly restartRequired: boolean;
  readonly safeMergePrompt: string;
}

interface RawUpdateRow {
  readonly state?: unknown;
  readonly currentSha?: unknown;
  readonly latestSha?: unknown;
  readonly previousSha?: unknown;
  readonly branch?: unknown;
  readonly commitsBehind?: unknown;
  readonly dirtyFiles?: unknown;
  readonly autoUpdateEnabled?: unknown;
  readonly envAutoUpdateDisabled?: unknown;
  readonly lastCheckedAt?: unknown;
  readonly lastError?: unknown;
  readonly rollbackReason?: unknown;
  readonly restartRequired?: unknown;
  readonly safeMergePrompt?: unknown;
}

const VALID_STATES = new Set<UpdaterState>([
  "up-to-date",
  "update-available",
  "updating",
  "updated",
  "dirty-blocked",
  "rolled-back",
  "offline",
  "disabled",
  "non-git",
]);

function isUpdaterState(value: unknown): value is UpdaterState {
  return typeof value === "string" && VALID_STATES.has(value as UpdaterState);
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNonNegativeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function asStringList(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function extractRawUpdate(raw: unknown): RawUpdateRow | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !("update" in raw)) return null;
  const candidate = (raw as { readonly update?: unknown }).update;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  return candidate as RawUpdateRow;
}

function decodeUpdatePayload(raw: unknown): UpdateStatusView | null {
  const row = extractRawUpdate(raw);
  if (!row || !isUpdaterState(row.state)) return null;
  return {
    state: row.state,
    currentSha: asNullableString(row.currentSha),
    latestSha: asNullableString(row.latestSha),
    previousSha: asNullableString(row.previousSha),
    branch: asNullableString(row.branch),
    commitsBehind: asNonNegativeNumber(row.commitsBehind),
    dirtyFiles: asStringList(row.dirtyFiles),
    autoUpdateEnabled: row.autoUpdateEnabled === true,
    envAutoUpdateDisabled: row.envAutoUpdateDisabled === true,
    lastCheckedAt: asNullableString(row.lastCheckedAt),
    lastError: asNullableString(row.lastError),
    rollbackReason: asNullableString(row.rollbackReason),
    restartRequired: row.restartRequired === true,
    safeMergePrompt: typeof row.safeMergePrompt === "string" ? row.safeMergePrompt : "",
  };
}

function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 7) : "unknown";
}

function formatChipLabel(status: UpdateStatusView): string {
  const behind = status.commitsBehind;
  const unit = behind === 1 ? "commit" : "commits";
  if (status.state === "update-available") return `Update available · ${behind} ${unit} behind`;
  if (status.state === "dirty-blocked") return `Update paused · ${behind} behind`;
  if (status.state === "rolled-back") return "Update rolled back";
  if (status.state === "updating") return "Updating…";
  return "Updated";
}

function dotColorForState(state: UpdaterState): string {
  if (state === "dirty-blocked") return "var(--gl-warning)";
  if (state === "rolled-back") return "var(--gl-danger)";
  if (state === "updated") return "var(--gl-success)";
  return "var(--gl-dot-active)";
}

function isActionableState(state: UpdaterState): boolean {
  return (
    state === "update-available" ||
    state === "updating" ||
    state === "dirty-blocked" ||
    state === "rolled-back" ||
    state === "updated"
  );
}

function UpdateIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const CHIP_STYLE: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  height: 36,
  maxWidth: 256,
  padding: "0 11px",
  border: 0,
  borderRadius: 9,
  background: "var(--gl-tonal)",
  color: "var(--gl-fg)",
  fontFamily: "inherit",
  fontSize: 12.5,
  fontWeight: 550,
  cursor: "pointer",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const ROW_STYLE: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  padding: "10px 12px",
  borderRadius: 10,
  background: "var(--gl-surface-well)",
};

function buildSwitchTrackStyle(enabled: boolean, disabled: boolean): React.CSSProperties {
  return {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    width: 42,
    height: 24,
    padding: 2,
    border: 0,
    borderRadius: 999,
    background: enabled ? "var(--gl-accent)" : "var(--gl-border-strong)",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.55 : 1,
    transition: "background-color 160ms var(--gl-ease-calm)",
    flexShrink: 0,
  };
}

function buildSwitchThumbStyle(enabled: boolean): React.CSSProperties {
  return {
    width: 20,
    height: 20,
    borderRadius: 999,
    background: "#ffffff",
    transform: enabled ? "translateX(18px)" : "translateX(0px)",
    transition: "transform 160ms var(--gl-ease-calm)",
  };
}

interface UpdateDialogProps {
  readonly status: UpdateStatusView;
  readonly open: boolean;
  readonly busy: boolean;
  readonly copied: boolean;
  readonly actionError: string | null;
  readonly onOpenChange: (next: boolean) => void;
  readonly onApply: () => void;
  readonly onCheck: () => void;
  readonly onToggleAuto: () => void;
  readonly onCopyPrompt: () => void;
}

function canApplyCleanly(status: UpdateStatusView): boolean {
  return (
    status.commitsBehind > 0 &&
    status.dirtyFiles.length === 0 &&
    status.branch === "main" &&
    (status.state === "update-available" || status.state === "rolled-back")
  );
}

function UpdateNoticeSection({ status }: { readonly status: UpdateStatusView }): React.JSX.Element | null {
  if (status.state === "rolled-back" && status.rollbackReason) {
    return (
      <p className="gl-card-body" style={{ color: "var(--gl-danger)" }}>
        Rolled back to {shortSha(status.currentSha)}: {status.rollbackReason}
      </p>
    );
  }
  if (status.state === "dirty-blocked") {
    const filesNote =
      status.dirtyFiles.length > 0 ? `: ${status.dirtyFiles.slice(0, 6).join(", ")}` : "";
    return (
      <>
        <p className="gl-card-body">
          Local changes detected{filesNote}. Paste this prompt into your AI agent to merge safely:
        </p>
        <pre className="gl-skill-pre">{status.safeMergePrompt}</pre>
      </>
    );
  }
  if (status.state === "updated" && status.restartRequired) {
    return (
      <p className="gl-card-body" style={{ color: "var(--gl-success)" }}>
        Updated to {shortSha(status.currentSha)}. Restart Generation Lite to load the new build.
      </p>
    );
  }
  return null;
}

function UpdateDialog(props: UpdateDialogProps): React.JSX.Element {
  const { status, open, busy, copied, actionError } = props;
  const switchDisabled = busy || status.envAutoUpdateDisabled;
  const behindSuffix =
    status.latestSha && status.latestSha !== status.currentSha
      ? ` -> ${shortSha(status.latestSha)} (${status.commitsBehind} behind)`
      : " · up to date";

  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogBackdrop className="gl-dialog-backdrop" />
      <DialogContent className="gl-dialog-content">
        <div className="gl-dialog-header">
          <DialogTitle className="gl-dialog-title">Updates</DialogTitle>
          <DialogClose className="gl-btn gl-btn-tonal">Close</DialogClose>
        </div>

        <p className="gl-card-body">
          Branch <strong>{status.branch ?? "unknown"}</strong> · commit{" "}
          <code>{shortSha(status.currentSha)}</code>
          {behindSuffix}
        </p>

        <UpdateNoticeSection status={status} />

        {actionError ? (
          <p className="gl-card-body" style={{ color: "var(--gl-danger)" }}>
            {actionError}
          </p>
        ) : null}

        <div style={ROW_STYLE}>
          <div>
            <strong style={{ fontSize: 13.5 }}>Auto-update</strong>
            {status.envAutoUpdateDisabled ? (
              <div style={{ fontSize: 12, color: "var(--gl-muted)" }}>Disabled by GENERATION_AUTO_UPDATE=off</div>
            ) : null}
          </div>
          <Button
            type="button"
            role="switch"
            aria-checked={status.autoUpdateEnabled}
            aria-label="Toggle automatic updates"
            disabled={switchDisabled}
            onClick={props.onToggleAuto}
            style={buildSwitchTrackStyle(status.autoUpdateEnabled, switchDisabled)}
          >
            <span style={buildSwitchThumbStyle(status.autoUpdateEnabled)} />
          </Button>
        </div>

        <div className="gl-card-actions">
          {canApplyCleanly(status) ? (
            <Button className="gl-btn gl-btn-lit" disabled={busy} onClick={props.onApply}>
              {busy ? "Updating…" : "Apply update"}
            </Button>
          ) : null}
          {status.state === "dirty-blocked" ? (
            <Button className="gl-btn gl-btn-lit" onClick={props.onCopyPrompt}>
              {copied ? "Copied" : "Copy prompt"}
            </Button>
          ) : null}
          <Button className="gl-btn gl-btn-tonal" disabled={busy} onClick={props.onCheck}>
            {busy ? "Checking…" : "Check now"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

async function postUpdateJson(url: string, body: object): Promise<UpdateStatusView | null> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return decodeUpdatePayload(await res.json());
}

export function UpdateStatusChip(): React.JSX.Element | null {
  const [status, setStatus] = React.useState<UpdateStatusView | null>(null);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const loadStatus = React.useCallback(async (refresh = false) => {
    try {
      const res = await fetch(refresh ? "/api/update/status?refresh=1" : "/api/update/status");
      if (!res.ok) return;
      const decoded = decodeUpdatePayload(await res.json());
      if (decoded) setStatus(decoded);
    } catch {
      // Non-fatal while offline or restarting
    }
  }, []);

  React.useEffect(() => {
    void loadStatus(false);
    const id = window.setInterval(() => void loadStatus(false), 60_000);
    return () => window.clearInterval(id);
  }, [loadStatus]);

  async function runBusyAction(fn: () => Promise<void>, fallbackError: string): Promise<void> {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch {
      setActionError(fallbackError);
    } finally {
      setBusy(false);
    }
  }

  function handleApply(): void {
    void runBusyAction(async () => {
      const next = await postUpdateJson("/api/update/apply", {});
      if (next) setStatus(next);
    }, "Could not apply update.");
  }

  function handleToggleAuto(): void {
    if (!status || status.envAutoUpdateDisabled) return;
    const nextEnabled = !status.autoUpdateEnabled;
    void runBusyAction(async () => {
      const next = await postUpdateJson("/api/update/settings", { autoUpdateEnabled: nextEnabled });
      if (next) setStatus(next);
    }, "Could not save update setting.");
  }

  function handleCopyPrompt(): void {
    if (!status?.safeMergePrompt) return;
    navigator.clipboard
      .writeText(status.safeMergePrompt)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => setActionError("Clipboard unavailable; copy the prompt manually."));
  }

  if (!status || status.state === "non-git") return null;

  return (
    <>
      {isActionableState(status.state) ? (
        <Button
          style={CHIP_STYLE}
          onClick={() => setOpen(true)}
          aria-label="Open workspace update status"
          data-update-state={status.state}
        >
          <span className="gl-pe-dot" style={{ background: dotColorForState(status.state) }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{formatChipLabel(status)}</span>
        </Button>
      ) : (
        <Button
          className="gl-btn gl-btn-tonal gl-btn-icon"
          onClick={() => setOpen(true)}
          aria-label="Workspace updates"
          data-update-state={status.state}
        >
          <UpdateIcon />
        </Button>
      )}

      <UpdateDialog
        status={status}
        open={open}
        busy={busy}
        copied={copied}
        actionError={actionError}
        onOpenChange={setOpen}
        onApply={handleApply}
        onCheck={() => void runBusyAction(() => loadStatus(true), "Could not check for updates.")}
        onToggleAuto={handleToggleAuto}
        onCopyPrompt={handleCopyPrompt}
      />
    </>
  );
}
