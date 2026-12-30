import * as React from "react";
import { Badge, Button, Dialog, EmptyState, SearchInput } from "../ui-kit/index.tsx";
import {
  formatShortDate,
  SPACE_LABELS,
  STATUS_LABELS,
  type ChatItem,
  type SpaceKey,
  type SpaceNoteItem,
  type TabKey,
  type TicketItem,
} from "./types.ts";

export interface SearchPayload {
  readonly query: string;
  readonly tickets: readonly TicketItem[];
  readonly messages: readonly ChatItem[];
  readonly notes: readonly SpaceNoteItem[];
}

interface CommandSearchModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onNavigate: (tab: TabKey, space?: SpaceKey) => void;
}

interface SearchHit {
  readonly key: string;
  readonly kind: "Ticket" | "Chat" | "Space";
  readonly title: string;
  readonly detail: string;
  readonly meta: string;
  readonly targetTab: TabKey;
  readonly targetSpace?: SpaceKey;
}

function summarizeMessage(content: string): string {
  const firstLine = content.replace(/```[\s\S]*?```/g, "").trim().split(/\r?\n/)[0] ?? "";
  return firstLine.slice(0, 110) || "Structured chat message";
}

function buildHits(payload: SearchPayload | null): readonly SearchHit[] {
  if (!payload) return [];
  const hits: SearchHit[] = [];
  for (const ticket of payload.tickets) {
    hits.push({
      key: `t-${ticket.id}`,
      kind: "Ticket",
      title: ticket.title,
      detail: ticket.summary || SPACE_LABELS[ticket.space],
      meta: `${STATUS_LABELS[ticket.status]} · ${SPACE_LABELS[ticket.space]}`,
      targetTab: "board",
    });
  }
  for (const note of payload.notes) {
    hits.push({
      key: `n-${note.id}`,
      kind: "Space",
      title: note.title,
      detail: note.body || SPACE_LABELS[note.space],
      meta: `${SPACE_LABELS[note.space]} · ${formatShortDate(note.updatedAt)}`,
      targetTab: "spaces",
      targetSpace: note.space,
    });
  }
  for (const msg of payload.messages) {
    hits.push({
      key: `m-${msg.id}`,
      kind: "Chat",
      title: summarizeMessage(msg.content),
      detail: msg.role === "user" ? "You" : "Orchestrator",
      meta: formatShortDate(msg.createdAt),
      targetTab: "chat",
    });
  }
  return hits.slice(0, 24);
}

export function CommandSearchModal({
  open,
  onOpenChange,
  onNavigate,
}: CommandSearchModalProps): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<SearchPayload | null>(null);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const controller = new AbortController();
    const run = async (): Promise<void> => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as SearchPayload;
        if (!cancelled) {
          setResults(data);
          setActiveIndex(0);
        }
      } catch {
        // Ignore aborted search request
      }
    };
    void run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, query]);

  const hits = React.useMemo(() => buildHits(results), [results]);

  function selectHit(hit: SearchHit): void {
    onNavigate(hit.targetTab, hit.targetSpace);
    onOpenChange(false);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    if (hits.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % hits.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + hits.length) % hits.length);
    } else if (event.key === "Enter") {
      const hit = hits[activeIndex];
      if (hit) {
        event.preventDefault();
        selectHit(hit);
      }
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search Workspace"
      subtitle="Tickets, chat history, and local Space notes"
      className="gl-cmdk-dialog"
    >
      <div className="gl-cmdk-body" onKeyDown={handleKeyDown}>
        <SearchInput
          inputRef={inputRef}
          value={query}
          onValueChange={setQuery}
          placeholder="Search tickets, chat messages, or Space notes..."
          ariaLabel="Universal workspace search"
        />

        <div className="gl-cmdk-list" role="listbox" aria-label="Search results">
          {hits.map((hit, idx) => (
            <Button
              key={hit.key}
              variant="ghost"
              className={idx === activeIndex ? "gl-cmdk-row gl-cmdk-row-active" : "gl-cmdk-row"}
              onClick={() => selectHit(hit)}
            >
              <div className="gl-cmdk-row-main">
                <div className="gl-cmdk-row-head">
                  <Badge tone={hit.kind === "Ticket" ? "accent" : "neutral"}>{hit.kind}</Badge>
                  <span className="gl-cmdk-row-title">{hit.title}</span>
                </div>
                <span className="gl-cmdk-row-detail">{hit.detail}</span>
              </div>
              <span className="gl-cmdk-row-meta">{hit.meta}</span>
            </Button>
          ))}
          {hits.length === 0 ? (
            <EmptyState title="No matching results" body="Try searching for a ticket title, note, or chat command." />
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
