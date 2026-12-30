import * as React from "react";
import { ChatPaletteRenderer, parseChatPaletteContent } from "../chat-palette.tsx";
import { MarkdownInline } from "../markdown-inline.tsx";

export interface ChatBubbleProps {
  readonly sender: "user" | "assistant";
  readonly senderLabel: string;
  readonly timestampLabel: string;
  readonly content: string;
  readonly autoResolved?: boolean;
  readonly resolvedByReply?: string;
  readonly onSelectQuickReply?: (value: string, label: string) => void;
  readonly className?: string;
}

export function ChatBubble({
  sender,
  senderLabel,
  timestampLabel,
  content,
  autoResolved = false,
  resolvedByReply,
  onSelectQuickReply,
  className,
}: ChatBubbleProps): React.JSX.Element {
  const segments = React.useMemo(() => parseChatPaletteContent(content), [content]);

  const rowCls = [
    "gl-pe-chat-row",
    sender === "user" ? "gl-pe-chat-row-user" : "gl-pe-chat-row-assistant",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rowCls}>
      <div className="gl-pe-chat-bubble">
        <div className="gl-pe-chat-meta">
          <span>{senderLabel}</span>
          <span className="gl-tabular">{timestampLabel}</span>
        </div>
        {segments.map((seg, idx) => {
          if (seg.kind === "text") {
            return sender === "user" ? (
              <p key={idx} className="gl-pe-chat-text">
                {seg.text}
              </p>
            ) : (
              <MarkdownInline key={idx} text={seg.text} />
            );
          }
          if (seg.kind === "palette") {
            return (
              <ChatPaletteRenderer
                key={idx}
                blocks={seg.blocks}
                autoResolved={autoResolved}
                resolvedByReply={resolvedByReply}
                onSelectQuickReply={onSelectQuickReply}
              />
            );
          }
          return (
            <span key={idx} className="gl-cp-fallback">
              {seg.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
