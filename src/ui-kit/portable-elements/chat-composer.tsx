import * as React from "react";
import { Button, Input } from "../primitives.tsx";

export interface AttachedUploadItem {
  readonly name: string;
  readonly originalName: string;
  readonly url: string;
  readonly isImage: boolean;
}

export interface ChatComposerProps {
  readonly value: string;
  readonly onValueChange: (next: string) => void;
  readonly onSubmit: (text: string) => void;
  readonly attachments?: readonly AttachedUploadItem[];
  readonly onAttachFiles?: (files: FileList) => void;
  readonly onRemoveAttachment?: (name: string) => void;
  readonly uploading?: boolean;
  readonly trailingSlot?: React.ReactNode;
  readonly placeholder?: string;
  readonly submitLabel?: string;
  readonly ariaLabel?: string;
  readonly disabled?: boolean;
  readonly inputRef?: React.Ref<HTMLInputElement>;
  readonly className?: string;
}

function PaperclipIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21.4 11.1L12.2 20.3a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 1 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChatComposer({
  value,
  onValueChange,
  onSubmit,
  attachments = [],
  onAttachFiles,
  onRemoveAttachment,
  uploading = false,
  trailingSlot,
  placeholder = "Write a message...",
  submitLabel = "Send",
  ariaLabel = "Chat message",
  disabled = false,
  inputRef,
  className,
}: ChatComposerProps): React.JSX.Element {
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  return (
    <div className={className ? `gl-pe-composer-wrap ${className}` : "gl-pe-composer-wrap"}>
      {attachments.length > 0 ? (
        <div className="gl-pe-attach-strip" aria-label="Pending attachments">
          {attachments.map((file) => (
            <div key={file.name} className="gl-pe-attach-chip">
              {file.isImage ? (
                <img className="gl-pe-attach-thumb" src={file.url} alt={file.originalName} />
              ) : null}
              <span className="gl-pe-attach-name">{file.originalName}</span>
              {onRemoveAttachment ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="gl-pe-attach-rm"
                  aria-label={`Remove ${file.originalName}`}
                  onClick={() => onRemoveAttachment(file.name)}
                >
                  ×
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <form
        className="gl-pe-composer"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(value);
        }}
      >
        {onAttachFiles ? (
          <>
            <input
              ref={fileRef}
              type="file"
              className="gl-sr-only"
              accept="image/png,image/jpeg,image/webp,image/gif,.txt,.md,.json,.pdf"
              multiple
              aria-label="Attach image or file"
              onChange={(event) => {
                if (event.target.files && event.target.files.length > 0) {
                  onAttachFiles(event.target.files);
                  event.target.value = "";
                }
              }}
            />
            <Button
              variant="tonal"
              iconOnly
              disabled={disabled || uploading}
              aria-label="Attach image or file"
              onClick={() => fileRef.current?.click()}
            >
              <PaperclipIcon />
            </Button>
          </>
        ) : null}
        <Input
          inputRef={inputRef}
          className="gl-pe-composer-input"
          value={value}
          onValueChange={onValueChange}
          placeholder={placeholder}
          aria-label={ariaLabel}
        />
        {trailingSlot}
        <Button variant="lit" type="submit" disabled={disabled || uploading}>
          {uploading ? "Uploading..." : submitLabel}
        </Button>
      </form>
    </div>
  );
}
