import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { formatShortDate, type ChatItem, type HealthInfo } from "./types.ts";
import { VoiceMicButton } from "./VoiceMicButton.tsx";

interface ChatViewProps {
  readonly messages: readonly ChatItem[];
  readonly health: HealthInfo | null;
  readonly onSendMessage: (content: string) => Promise<void>;
}

const STARTER_PROMPTS: readonly {
  readonly command: string;
  readonly label: string;
  readonly detail: string;
  readonly immediate: boolean;
}[] = [
  { command: "/status", label: "/status", detail: "Inspect open tickets, notes, and bundled skills", immediate: true },
  { command: "/skills", label: "/skills", detail: "Search portable local workflows on disk", immediate: true },
  { command: "/ticket ", label: "/ticket", detail: "Create a new board task directly from chat", immediate: false },
  { command: "/note brain ", label: "/note", detail: "Save a note into Brain, Health, Music, or Projects", immediate: false },
];

export function ChatView({ messages, health, onSendMessage }: ChatViewProps): React.JSX.Element {
  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  async function sendText(raw: string): Promise<void> {
    const cleaned = raw.trim();
    if (!cleaned) {
      inputRef.current?.focus();
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      await onSendMessage(cleaned);
      setDraft("");
    } finally {
      setSending(false);
    }
  }

  function applyPrompt(prompt: (typeof STARTER_PROMPTS)[number]): void {
    if (prompt.immediate) {
      void sendText(prompt.command);
      return;
    }
    setDraft(prompt.command);
    inputRef.current?.focus();
  }

  const showStarterCards = messages.length <= 1;

  return (
    <section className="gl-section" aria-label="Local orchestrator chat">
      <div className="gl-card gl-chat-shell">
        <div className="gl-chat-header">
          <div className="gl-chat-header-left">
            <span className="gl-dot gl-dot-active" aria-hidden="true" />
            <span className="gl-chat-session-title">Local Orchestrator</span>
          </div>
          <span className="gl-chat-session-meta">
            {health?.ok ? `SQLite · ${health.skillCount} workflows · BYOK optional` : "Local SQLite · Offline"}
          </span>
        </div>

        <div className="gl-chat-log" role="log" aria-live="polite">
          {messages.map((msg) => (
            <div key={msg.id} className={`gl-chat-row gl-chat-${msg.role}`}>
              <div className="gl-chat-bubble">
                <div className="gl-chat-meta">
                  <span>{msg.role === "user" ? "You" : "Orchestrator"}</span>
                  <span>{formatShortDate(msg.createdAt)}</span>
                </div>
                <p className="gl-chat-text">{msg.content}</p>
              </div>
            </div>
          ))}

          {showStarterCards ? (
            <div className="gl-prompt-grid">
              {STARTER_PROMPTS.map((item) => (
                <Button
                  key={item.label}
                  className="gl-prompt-card"
                  onClick={() => applyPrompt(item)}
                >
                  <span className="gl-prompt-cmd">{item.label}</span>
                  <span className="gl-prompt-desc">{item.detail}</span>
                </Button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="gl-chat-dock">
          <form
            className="gl-chat-form"
            onSubmit={(event) => {
              event.preventDefault();
              void sendText(draft);
            }}
          >
            <Input
              ref={inputRef}
              className="gl-input gl-grow"
              value={draft}
              onValueChange={(value) => setDraft(value)}
              placeholder="Message local orchestrator or run /ticket, /note, /skills..."
              aria-label="Chat message"
            />
            <VoiceMicButton
              disabled={sending}
              onTranscript={(text) => {
                setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
                inputRef.current?.focus();
              }}
            />
            <Button className="gl-btn gl-btn-lit" type="submit" disabled={sending}>
              Send
            </Button>
          </form>
        </div>
      </div>
    </section>
  );
}
