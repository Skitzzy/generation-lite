import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Input } from "@ui-sdk/react/input";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  formatShortDate,
  SPACE_LABELS,
  STATUS_LABELS,
  type SpaceKey,
  type TicketItem,
  type TicketStatus,
} from "./types.ts";

interface BoardViewProps {
  readonly tickets: readonly TicketItem[];
  readonly onCreateTicket: (title: string, space: SpaceKey) => Promise<void>;
  readonly onAdvanceStatus: (ticket: TicketItem) => Promise<void>;
  readonly onDeleteTicket: (id: string) => Promise<void>;
}

type FilterKey = "all" | "open" | "done";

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

function isSpaceChoice(value: string | null): value is SpaceKey {
  return value === "brain" || value === "health" || value === "music" || value === "projects";
}

function isFilterChoice(value: string | null): value is FilterKey {
  return value === "all" || value === "open" || value === "done";
}

function TicketCard({
  ticket,
  onAdvanceStatus,
  onDeleteTicket,
}: {
  readonly ticket: TicketItem;
  readonly onAdvanceStatus: (ticket: TicketItem) => Promise<void>;
  readonly onDeleteTicket: (id: string) => Promise<void>;
}): React.JSX.Element {
  return (
    <article className="gl-card gl-ticket-card">
      <div className="gl-card-meta">
        <span className={`gl-dot gl-dot-${ticket.status}`} aria-hidden="true" />
        <span className="gl-meta-text">{STATUS_LABELS[ticket.status]}</span>
        <span className="gl-meta-sep" aria-hidden="true">·</span>
        <span className="gl-meta-text">{SPACE_LABELS[ticket.space]}</span>
        <span className="gl-meta-date">{formatShortDate(ticket.updatedAt)}</span>
      </div>
      <h2 className="gl-card-title">{ticket.title}</h2>
      {ticket.summary ? <p className="gl-card-body">{ticket.summary}</p> : null}
      <div className="gl-card-actions">
        <Button
          className="gl-btn gl-btn-tonal"
          onClick={() => void onAdvanceStatus({ ...ticket, status: NEXT_STATUS[ticket.status] })}
        >
          {ACTION_LABEL[ticket.status]}
        </Button>
        <Button
          className="gl-btn gl-btn-ghost gl-push-right"
          onClick={() => void onDeleteTicket(ticket.id)}
        >
          Remove
        </Button>
      </div>
    </article>
  );
}

function SpaceSegmented({
  value,
  onChange,
}: {
  readonly value: SpaceKey;
  readonly onChange: (space: SpaceKey) => void;
}): React.JSX.Element {
  return (
    <SegmentedControl
      className="gl-segmented"
      value={value}
      onValueChange={(val) => {
        if (isSpaceChoice(val)) onChange(val);
      }}
      aria-label="Ticket space"
    >
      <SegmentedControlIndicator className="gl-segmented-indicator" />
      <SegmentedControlItem className="gl-segmented-item" value="brain">Brain</SegmentedControlItem>
      <SegmentedControlItem className="gl-segmented-item" value="health">Health</SegmentedControlItem>
      <SegmentedControlItem className="gl-segmented-item" value="music">Music</SegmentedControlItem>
      <SegmentedControlItem className="gl-segmented-item" value="projects">Projects</SegmentedControlItem>
    </SegmentedControl>
  );
}

function StatusSegmented({
  value,
  className,
  label,
  onChange,
}: {
  readonly value: FilterKey;
  readonly className: string;
  readonly label: string;
  readonly onChange: (next: FilterKey) => void;
}): React.JSX.Element {
  return (
    <SegmentedControl
      className={className}
      value={value}
      onValueChange={(val) => {
        if (isFilterChoice(val)) onChange(val);
      }}
      aria-label={label}
    >
      <SegmentedControlIndicator className="gl-segmented-indicator" />
      <SegmentedControlItem className="gl-segmented-item" value="all">All</SegmentedControlItem>
      <SegmentedControlItem className="gl-segmented-item" value="open">Active</SegmentedControlItem>
      <SegmentedControlItem className="gl-segmented-item" value="done">Done</SegmentedControlItem>
    </SegmentedControl>
  );
}

export function BoardView({
  tickets,
  onCreateTicket,
  onAdvanceStatus,
  onDeleteTicket,
}: BoardViewProps): React.JSX.Element {
  const [title, setTitle] = React.useState("");
  const [space, setSpace] = React.useState<SpaceKey>("brain");
  const [filter, setFilter] = React.useState<FilterKey>("all");
  const [mobileDialogOpen, setMobileDialogOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const visibleTickets = React.useMemo(() => {
    if (filter === "open") return tickets.filter((t) => t.status !== "done");
    if (filter === "done") return tickets.filter((t) => t.status === "done");
    return tickets;
  }, [tickets, filter]);

  async function submitTicket(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) {
      inputRef.current?.focus();
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await onCreateTicket(cleaned, space);
      setTitle("");
      setMobileDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="gl-section" aria-label="Ticket board">
      <div className="gl-board-bar">
        <div className="gl-mobile-board-trigger">
          <Button className="gl-btn gl-btn-lit gl-mobile-new-btn" onClick={() => setMobileDialogOpen(true)}>
            + New task
          </Button>
          <StatusSegmented
            value={filter}
            className="gl-segmented gl-mobile-filter"
            label="Filter tasks on mobile"
            onChange={setFilter}
          />
        </div>

        <form className="gl-card gl-composer-row gl-desktop-composer" onSubmit={(e) => void submitTicket(e)}>
          <Input
            ref={inputRef}
            className="gl-input gl-grow"
            value={title}
            onValueChange={(value) => setTitle(value)}
            placeholder="Add a task to your local board..."
            aria-label="New ticket title"
          />
          <SpaceSegmented value={space} onChange={setSpace} />
          <Button className="gl-btn gl-btn-lit" type="submit" disabled={busy}>
            Add task
          </Button>
        </form>

        <div className="gl-card gl-board-filter-card">
          <StatusSegmented
            value={filter}
            className="gl-segmented gl-segmented-full"
            label="Filter tickets"
            onChange={setFilter}
          />
        </div>
      </div>

      <div className="gl-grid">
        {visibleTickets.map((ticket) => (
          <TicketCard
            key={ticket.id}
            ticket={ticket}
            onAdvanceStatus={onAdvanceStatus}
            onDeleteTicket={onDeleteTicket}
          />
        ))}
        {visibleTickets.length === 0 ? (
          <div className="gl-card gl-empty">
            <p className="gl-card-body">No tasks in this view yet.</p>
          </div>
        ) : null}
      </div>

      <Dialog open={mobileDialogOpen} onOpenChange={(next) => setMobileDialogOpen(next)}>
        <DialogBackdrop className="gl-dialog-backdrop" />
        <DialogContent className="gl-dialog-content">
          <div className="gl-dialog-header">
            <DialogTitle className="gl-dialog-title">New task</DialogTitle>
            <DialogClose className="gl-btn gl-btn-tonal">Close</DialogClose>
          </div>
          <form className="gl-note-form" onSubmit={(e) => void submitTicket(e)}>
            <Input
              className="gl-input"
              value={title}
              onValueChange={(value) => setTitle(value)}
              placeholder="What do you want to work on?"
              aria-label="Mobile task title"
            />
            <SpaceSegmented value={space} onChange={setSpace} />
            <Button className="gl-btn gl-btn-lit" type="submit" disabled={busy}>
              Add task
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
