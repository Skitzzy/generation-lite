import * as React from "react";
import {
  ArtifactFoldout,
  Badge,
  Button,
  Card,
  ChatBubble,
  ChatComposer,
  EmptyState,
  TaskCard,
  ToastNotice,
  type AttachedUploadItem,
} from "../ui-kit/index.tsx";
import {
  formatShortDate,
  SPACE_LABELS,
  STATUS_LABELS,
  type ChatItem,
  type HealthInfo,
  type TicketItem,
  type TicketStatus,
} from "./types.ts";
import { VoiceMicButton } from "./VoiceMicButton.tsx";

interface ChatViewProps {
  readonly messages: readonly ChatItem[];
  readonly tickets: readonly TicketItem[];
  readonly health: HealthInfo | null;
  readonly onSendMessage: (content: string) => Promise<void>;
  readonly onAdvanceStatus: (ticket: TicketItem) => Promise<void>;
}

const NEXT_STATUS: Readonly<Record<TicketStatus, TicketStatus>> = {
  open: "active",
  active: "review",
  review: "done",
  done: "open",
};

const ACTION_LABEL: Readonly<Record<TicketStatus, string>> = {
  open: "Start",
  active: "Review",
  review: "Complete",
  done: "Reopen",
};

function findSubsequentUserReply(messages: readonly ChatItem[], index: number): string | undefined {
  for (let i = index + 1; i < messages.length; i += 1) {
    if (messages[i].role === "user") return messages[i].content;
  }
  return undefined;
}

function buildMessageWithAttachments(text: string, attachments: readonly AttachedUploadItem[]): string {
  if (attachments.length === 0) return text;
  const images = attachments.filter((a) => a.isImage);
  const files = attachments.filter((a) => !a.isImage);
  const blocks: Array<object> = [];
  if (images.length > 0) {
    blocks.push({
      type: "media_carousel",
      title: images.length === 1 ? "Attached Image" : "Attached Images",
      items: images.map((img) => ({
        kind: "image",
        src: img.url,
        alt: img.originalName,
        caption: img.originalName,
      })),
    });
  }
  if (files.length > 0) {
    blocks.push({
      type: "link_cards",
      title: "Attached Files",
      items: files.map((file) => ({
        title: file.originalName,
        url: file.url,
        description: "Stored locally in data/uploads/",
        domain: "local",
      })),
    });
  }
  const heading = text.trim() || `Shared ${attachments.length} local file(s).`;
  return [heading, "", "```gl-ui", JSON.stringify({ blocks }), "```"].join("\n");
}

function SidebarIcon(): React.JSX.Element {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M15 4v16" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function NeedsReviewQueueList({
  tickets,
  compact,
  onAdvanceStatus,
}: {
  readonly tickets: readonly TicketItem[];
  readonly compact?: boolean;
  readonly onAdvanceStatus: (ticket: TicketItem) => Promise<void>;
}): React.JSX.Element {
  return (
    <div className="gl-queue-list">
      {tickets.map((ticket) => (
        <TaskCard
          key={ticket.id}
          className="gl-ticket-card"
          title={ticket.title}
          summary={compact ? undefined : ticket.summary}
          statusLabel={STATUS_LABELS[ticket.status]}
          statusTone={ticket.status}
          categoryLabel={SPACE_LABELS[ticket.space]}
          timestampLabel={formatShortDate(ticket.updatedAt)}
          primaryActionLabel={ACTION_LABEL[ticket.status]}
          onPrimaryAction={() => void onAdvanceStatus({ ...ticket, status: NEXT_STATUS[ticket.status] })}
        />
      ))}
      {tickets.length === 0 ? (
        <EmptyState
          title={compact ? "All caught up." : "Queue clear"}
          body={compact ? undefined : "Open or review tickets will appear here."}
        />
      ) : null}
    </div>
  );
}

async function uploadSingleFile(file: File): Promise<AttachedUploadItem> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/uploads", { method: "POST", body: form });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { readonly error?: string } | null;
    throw new Error(errBody?.error ?? `Upload failed (${res.status})`);
  }
  const data = (await res.json()) as { readonly file: AttachedUploadItem };
  return data.file;
}

export function ChatView({
  messages,
  tickets,
  health,
  onSendMessage,
  onAdvanceStatus,
}: ChatViewProps): React.JSX.Element {
  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);
  const [attachments, setAttachments] = React.useState<readonly AttachedUploadItem[]>([]);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = React.useState(true);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const reviewQueue = React.useMemo(
    () => tickets.filter((t) => t.status !== "done").slice(0, 6),
    [tickets],
  );

  async function uploadFiles(fileList: FileList): Promise<void> {
    if (fileList.length === 0 || uploading) return;
    setUploading(true);
    setUploadError(null);
    try {
      const uploaded: AttachedUploadItem[] = [];
      for (const file of Array.from(fileList).slice(0, 4)) {
        uploaded.push(await uploadSingleFile(file));
      }
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Local upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function sendText(raw: string): Promise<void> {
    const cleaned = raw.trim();
    if (!cleaned && attachments.length === 0) {
      inputRef.current?.focus();
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      await onSendMessage(buildMessageWithAttachments(cleaned, attachments));
      setDraft("");
      setAttachments([]);
    } finally {
      setSending(false);
    }
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setDragActive(false);
    if (event.dataTransfer.files.length > 0) {
      void uploadFiles(event.dataTransfer.files);
    }
  }

  const queueTone = reviewQueue.length > 0 ? "accent" : "neutral";
  const sessionMeta = health?.ok ? `SQLite · ${health.skillCount} workflows` : "Local SQLite";

  return (
    <section className="gl-chat-layout" aria-label="Local orchestrator chat">
      <div className="gl-mobile-queue-fold">
        <ArtifactFoldout
          title="Decisions & Needs Review"
          badgeLabel={String(reviewQueue.length)}
          badgeTone={queueTone}
        >
          <NeedsReviewQueueList tickets={reviewQueue} compact onAdvanceStatus={onAdvanceStatus} />
        </ArtifactFoldout>
      </div>

      <Card
        className={dragActive ? "gl-chat-shell gl-chat-drop-active" : "gl-chat-shell"}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
      >
        <div className="gl-chat-header">
          <div className="gl-chat-header-left">
            <span className="gl-pe-dot gl-pe-dot-active" aria-hidden="true" />
            <span className="gl-chat-session-title">Orchestrator Chat</span>
            <span className="gl-chat-session-meta">{sessionMeta}</span>
          </div>
          <Button
            variant="tonal"
            size="sm"
            className="gl-sidebar-toggle-btn"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((prev) => !prev)}
          >
            <SidebarIcon />
            <span>{sidebarOpen ? "Hide Queue" : `Queue (${reviewQueue.length})`}</span>
          </Button>
        </div>

        {uploadError ? (
          <ToastNotice tone="danger" message={uploadError} onDismiss={() => setUploadError(null)} />
        ) : null}

        <div className="gl-chat-log" role="log" aria-live="polite">
          {messages.map((msg, idx) => {
            const subsequentReply = msg.role === "orchestrator" ? findSubsequentUserReply(messages, idx) : undefined;
            const isUser = msg.role === "user";
            return (
              <ChatBubble
                key={msg.id}
                sender={isUser ? "user" : "assistant"}
                senderLabel={isUser ? "You" : "Orchestrator"}
                timestampLabel={formatShortDate(msg.createdAt)}
                content={msg.content}
                autoResolved={subsequentReply !== undefined}
                resolvedByReply={subsequentReply}
                onSelectQuickReply={(value) => void sendText(value)}
              />
            );
          })}
        </div>

        <div className="gl-chat-dock">
          <ChatComposer
            inputRef={inputRef}
            value={draft}
            onValueChange={setDraft}
            onSubmit={(text) => void sendText(text)}
            attachments={attachments}
            onAttachFiles={(files) => void uploadFiles(files)}
            onRemoveAttachment={(name) => setAttachments((prev) => prev.filter((item) => item.name !== name))}
            uploading={uploading}
            trailingSlot={
              <VoiceMicButton
                disabled={sending}
                onTranscript={(text) => {
                  setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
                  inputRef.current?.focus();
                }}
              />
            }
            placeholder="Message orchestrator, drop files, or run /status, /palette, /ticket..."
            disabled={sending}
          />
        </div>
      </Card>

      <aside
        className={sidebarOpen ? "gl-chat-sidebar" : "gl-chat-sidebar gl-chat-sidebar-collapsed"}
        data-collapsed={sidebarOpen ? "false" : "true"}
        aria-hidden={!sidebarOpen}
        aria-label="Decisions and Needs Review"
      >
        <div className="gl-chat-sidebar-head">
          <span className="gl-chat-sidebar-title">Needs Review</span>
          <Badge tone={queueTone}>{reviewQueue.length}</Badge>
        </div>
        <NeedsReviewQueueList tickets={reviewQueue} onAdvanceStatus={onAdvanceStatus} />
      </aside>
    </section>
  );
}
