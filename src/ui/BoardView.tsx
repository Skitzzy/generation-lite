import * as React from "react";
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Input,
  SegmentedControl,
  TaskCard,
  type SegmentedOption,
} from "../ui-kit/index.tsx";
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

const SPACE_OPTIONS: readonly SegmentedOption[] = [
  { value: "brain", label: "Brain" },
  { value: "health", label: "Health" },
  { value: "music", label: "Music" },
  { value: "projects", label: "Projects" },
];

const FILTER_OPTIONS: readonly SegmentedOption[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Active" },
  { value: "done", label: "Done" },
];

function isSpaceChoice(value: string): value is SpaceKey {
  return value === "brain" || value === "health" || value === "music" || value === "projects";
}

function isFilterChoice(value: string): value is FilterKey {
  return value === "all" || value === "open" || value === "done";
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
          <Button variant="lit" className="gl-mobile-new-btn" onClick={() => setMobileDialogOpen(true)}>
            + New task
          </Button>
          <SegmentedControl
            value={filter}
            options={FILTER_OPTIONS}
            ariaLabel="Filter tasks on mobile"
            className="gl-mobile-filter"
            onValueChange={(next) => {
              if (isFilterChoice(next)) setFilter(next);
            }}
          />
        </div>

        <form className="gl-card gl-composer-row gl-desktop-composer" onSubmit={(e) => void submitTicket(e)}>
          <Input
            inputRef={inputRef}
            className="gl-grow"
            value={title}
            onValueChange={(value) => setTitle(value)}
            placeholder="Add a task to your local board..."
            aria-label="New ticket title"
          />
          <SegmentedControl
            value={space}
            options={SPACE_OPTIONS}
            ariaLabel="Ticket space"
            onValueChange={(next) => {
              if (isSpaceChoice(next)) setSpace(next);
            }}
          />
          <Button variant="lit" type="submit" disabled={busy}>
            Add task
          </Button>
        </form>

        <Card className="gl-board-filter-card">
          <SegmentedControl
            value={filter}
            options={FILTER_OPTIONS}
            ariaLabel="Filter tickets"
            fullWidth
            onValueChange={(next) => {
              if (isFilterChoice(next)) setFilter(next);
            }}
          />
        </Card>
      </div>

      <div className="gl-grid">
        {visibleTickets.map((ticket) => (
          <TaskCard
            key={ticket.id}
            className="gl-ticket-card"
            title={ticket.title}
            summary={ticket.summary}
            statusLabel={STATUS_LABELS[ticket.status]}
            statusTone={ticket.status}
            categoryLabel={SPACE_LABELS[ticket.space]}
            timestampLabel={formatShortDate(ticket.updatedAt)}
            primaryActionLabel={ACTION_LABEL[ticket.status]}
            onPrimaryAction={() => void onAdvanceStatus({ ...ticket, status: NEXT_STATUS[ticket.status] })}
            secondaryActionLabel="Remove"
            onSecondaryAction={() => void onDeleteTicket(ticket.id)}
          />
        ))}
        {visibleTickets.length === 0 ? (
          <EmptyState className="gl-grid-full" title="No tasks in this view yet." />
        ) : null}
      </div>

      <Dialog open={mobileDialogOpen} onOpenChange={(next) => setMobileDialogOpen(next)} title="New task">
        <form className="gl-note-form" onSubmit={(e) => void submitTicket(e)}>
          <Input
            value={title}
            onValueChange={(value) => setTitle(value)}
            placeholder="What do you want to work on?"
            aria-label="Mobile task title"
          />
          <SegmentedControl
            value={space}
            options={SPACE_OPTIONS}
            ariaLabel="Mobile ticket space"
            fullWidth
            onValueChange={(next) => {
              if (isSpaceChoice(next)) setSpace(next);
            }}
          />
          <Button variant="lit" type="submit" disabled={busy}>
            Add task
          </Button>
        </form>
      </Dialog>
    </section>
  );
}
