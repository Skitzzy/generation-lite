import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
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

const SPACES: readonly SpaceKey[] = ["brain", "health", "music", "projects"];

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
          className="gl-segmented"
          value={activeSpace}
          onValueChange={(value) => {
            if (value === "brain" || value === "health" || value === "music" || value === "projects") {
              onSelectSpace(value);
            }
          }}
          aria-label="Choose space"
        >
          <SegmentedControlIndicator className="gl-segmented-indicator" />
          {SPACES.map((key) => (
            <SegmentedControlItem key={key} className="gl-segmented-item" value={key}>
              {SPACE_LABELS[key]}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </div>

      <form className="gl-card gl-note-form" onSubmit={(e) => void submitNote(e)}>
        <Input
          ref={titleRef}
          className="gl-input"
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
          <Button className="gl-btn gl-btn-lit" type="submit" disabled={saving}>
            Save note
          </Button>
        </div>
      </form>

      <div className="gl-grid">
        {notes.map((note) => (
          <article key={note.id} className="gl-card gl-ticket-card">
            <div className="gl-card-meta">
              <span className="gl-meta-text">{formatTagLabel(note.tags[0])}</span>
              <span className="gl-meta-date">{formatShortDate(note.updatedAt)}</span>
            </div>
            <h2 className="gl-card-title">{note.title}</h2>
            {note.body ? <p className="gl-card-body">{note.body}</p> : null}
            <div className="gl-card-actions">
              <Button
                className="gl-btn gl-btn-ghost gl-push-right"
                onClick={() => void onDeleteNote(note.space, note.id)}
              >
                Remove
              </Button>
            </div>
          </article>
        ))}
        {notes.length === 0 ? (
          <div className="gl-card gl-empty">
            <p className="gl-card-body">No entries in {SPACE_LABELS[activeSpace]} yet.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
