import * as React from "react";
import { Badge, Button, type BadgeTone } from "../primitives.tsx";

export interface ArtifactFoldoutProps {
  readonly title: string;
  readonly badgeLabel?: string;
  readonly badgeTone?: BadgeTone;
  readonly defaultOpen?: boolean;
  readonly children: React.ReactNode;
  readonly className?: string;
}

function FoldChevronIcon(): React.JSX.Element {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 9.5L12 15.5L18 9.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ArtifactFoldout({
  title,
  badgeLabel,
  badgeTone = "neutral",
  defaultOpen = false,
  children,
  className,
}: ArtifactFoldoutProps): React.JSX.Element {
  const [open, setOpen] = React.useState(defaultOpen);
  const contentId = React.useId();

  return (
    <div
      className={[
        "gl-pe-foldout",
        open ? "gl-pe-foldout-open" : "",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Button
        variant="ghost"
        className="gl-pe-foldout-trigger"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="gl-pe-foldout-summary">
          <span>{title}</span>
          {badgeLabel ? <Badge tone={badgeTone}>{badgeLabel}</Badge> : null}
        </span>
        <span className="gl-pe-foldout-chevron" aria-hidden="true">
          <FoldChevronIcon />
        </span>
      </Button>
      <div id={contentId} className="gl-pe-foldout-region" aria-hidden={!open}>
        <div className="gl-pe-foldout-inner">
          <div className="gl-pe-foldout-content">{children}</div>
        </div>
      </div>
    </div>
  );
}
