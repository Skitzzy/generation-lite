import * as React from "react";
import { Button, Card } from "../primitives.tsx";

export type TaskStatusTone = "open" | "active" | "review" | "done";

export interface TaskCardProps {
  readonly title: string;
  readonly summary?: string;
  readonly statusLabel: string;
  readonly statusTone: TaskStatusTone;
  readonly categoryLabel: string;
  readonly timestampLabel?: string;
  readonly primaryActionLabel?: string;
  readonly onPrimaryAction?: () => void;
  readonly secondaryActionLabel?: string;
  readonly onSecondaryAction?: () => void;
  readonly className?: string;
}

export function TaskCard({
  title,
  summary,
  statusLabel,
  statusTone,
  categoryLabel,
  timestampLabel,
  primaryActionLabel,
  onPrimaryAction,
  secondaryActionLabel,
  onSecondaryAction,
  className,
}: TaskCardProps): React.JSX.Element {
  return (
    <Card as="article" className={className ? `gl-pe-task-card ${className}` : "gl-pe-task-card"}>
      <div className="gl-pe-task-meta">
        <span className={`gl-pe-dot gl-pe-dot-${statusTone}`} aria-hidden="true" />
        <span className="gl-pe-task-meta-label">{statusLabel}</span>
        <span aria-hidden="true">·</span>
        <span className="gl-pe-task-meta-label">{categoryLabel}</span>
        {timestampLabel ? <span className="gl-pe-task-date">{timestampLabel}</span> : null}
      </div>
      <h2 className="gl-pe-task-title">{title}</h2>
      {summary ? <p className="gl-pe-task-body">{summary}</p> : null}
      {primaryActionLabel || secondaryActionLabel ? (
        <div className="gl-pe-task-actions">
          {primaryActionLabel && onPrimaryAction ? (
            <Button variant="tonal" onClick={onPrimaryAction}>
              {primaryActionLabel}
            </Button>
          ) : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <Button variant="ghost" className="gl-pe-push-right" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
