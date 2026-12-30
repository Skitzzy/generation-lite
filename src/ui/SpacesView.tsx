import * as React from "react";
import { Textarea } from "@ui-sdk/react/textarea";
import {
  Button,
  EmptyState,
  Input,
  SegmentedControl,
  TaskCard,
  type SegmentedOption,
} from "../ui-kit/index.tsx";
import {
  formatShortDate,
  formatTagLabel,
  SPACE_LABELS,
  type SpaceKey,
  type SpaceNoteItem,
} from "./types.ts";

interface SpacesViewProps {
  readonly activeSpace: SpaceKey;
  readonly notes: readonly SpaceNoteItem[];
  readonly onSelectSpace: (space: SpaceKey) => void;
  readonly onCreateNote: (space: SpaceKey, title: string, body: string) => Promise<void>;
  readonly onDeleteNote: (space: SpaceKey, id: string) => Promise<void>;
}

const SPACE_OPTIONS: readonly SegmentedOption[] = [
  { value: "brain", label: "Brain" },
  { value: "health", label: "Health" },
  { value: "music", label: "Music" },
  { value: "projects", label: "Projects" },
];

export function SpacesView({
  activeSpace,
  notes,
  onSelectSpace,
  onCreateNote,
  onDeleteNote,
}: SpacesViewProps): React.JSX.Element {
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const titleRef = React.useRef<HTMLInputElement | null>(null);

  async function submitNote(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) {
      titleRef.current?.focus();
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      await onCreateNote(activeSpace, cleaned, body.trim());
      setTitle("");
      setBody("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="gl-section" aria-label="Local spaces">
      <div className="gl-toolbar">
        <SegmentedControl
          value={activeSpace}
          options={SPACE_OPTIONS}
          ariaLabel="Choose space"
          onValueChange={(value) => {
            if (value === "brain" || value === "health" || value === "music" || value === "projects") {
              onSelectSpace(value);
            }
          }}
        />
      </div>

      <form className="gl-card gl-note-form" onSubmit={(e) => void submitNote(e)}>
        <Input
          inputRef={titleRef}
          value={title}
          onValueChange={(val) => setTitle(val)}
          placeholder={`Capture a ${SPACE_LABELS[activeSpace]} note...`}
          aria-label="Note title"
        />
        <Textarea
          className="gl-textarea"
          rows={2}
          value={body}
          onValueChange={(val) => setBody(val)}
          placeholder="Optional details stored in local SQLite..."
          aria-label="Note details"
        />
        <div className="gl-note-form-footer">
          <Button variant="lit" type="submit" disabled={saving}>
            Save note
          </Button>
        </div>
      </form>

      <div className="gl-grid">
        {notes.map((note) => (
          <TaskCard
            key={note.id}
            className="gl-ticket-card"
            title={note.title}
            summary={note.body}
            statusLabel={formatTagLabel(note.tags[0])}
            statusTone="open"
            categoryLabel={SPACE_LABELS[note.space]}
            timestampLabel={formatShortDate(note.updatedAt)}
            secondaryActionLabel="Remove"
            onSecondaryAction={() => void onDeleteNote(note.space, note.id)}
          />
        ))}
        {notes.length === 0 ? (
          <EmptyState className="gl-grid-full" title={`No entries in ${SPACE_LABELS[activeSpace]} yet.`} />
        ) : null}
      </div>
    </section>
  );
}
