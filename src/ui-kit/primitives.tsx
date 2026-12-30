import * as React from "react";
import { Button as SdkButton } from "@ui-sdk/react/button";
import {
  Dialog as SdkDialog,
  DialogBackdrop as SdkDialogBackdrop,
  DialogClose as SdkDialogClose,
  DialogContent as SdkDialogContent,
  DialogTitle as SdkDialogTitle,
} from "@ui-sdk/react/dialog";
import { Input as SdkInput } from "@ui-sdk/react/input";
import {
  SegmentedControl as SdkSegmentedControl,
  SegmentedControlIndicator as SdkSegmentedControlIndicator,
  SegmentedControlItem as SdkSegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  Tabs as SdkTabs,
  TabsIndicator as SdkTabsIndicator,
  TabsList as SdkTabsList,
  TabsPanel as SdkTabsPanel,
  TabsTab as SdkTabsTab,
} from "@ui-sdk/react/tabs";

function joinClasses(...parts: ReadonlyArray<string | undefined | false | null>): string {
  return parts.filter((part): part is string => Boolean(part)).join(" ");
}

export type ButtonVariant = "primary" | "lit" | "tonal" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends Omit<React.ComponentProps<typeof SdkButton>, "className"> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly iconOnly?: boolean;
  readonly className?: string;
}

export function Button({
  variant = "tonal",
  size = "md",
  iconOnly = false,
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps): React.JSX.Element {
  const variantClass = variant === "lit" ? "gl-btn-lit" : `gl-btn-${variant}`;
  return (
    <SdkButton
      type={type}
      className={joinClasses(
        "gl-btn",
        variantClass,
        size === "sm" && "gl-btn-sm",
        iconOnly && "gl-btn-icon",
        className,
      )}
      {...rest}
    >
      {children}
    </SdkButton>
  );
}

export type CardVariant = "tile" | "well" | "elevated";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  readonly variant?: CardVariant;
  readonly compact?: boolean;
  readonly as?: "div" | "article" | "section";
}

export function Card({
  variant = "tile",
  compact = false,
  as = "div",
  className,
  children,
  ...rest
}: CardProps): React.JSX.Element {
  const cls = joinClasses(
    "gl-card",
    variant === "well" && "gl-card-well",
    variant === "elevated" && "gl-card-elevated",
    compact && "gl-card-compact",
    className,
  );
  if (as === "article") {
    return (
      <article className={cls} {...rest}>
        {children}
      </article>
    );
  }
  if (as === "section") {
    return (
      <section className={cls} {...rest}>
        {children}
      </section>
    );
  }
  return (
    <div className={cls} {...rest}>
      {children}
    </div>
  );
}

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger";

export interface BadgeProps {
  readonly tone?: BadgeTone;
  readonly className?: string;
  readonly children: React.ReactNode;
}

export function Badge({ tone = "neutral", className, children }: BadgeProps): React.JSX.Element {
  return (
    <span className={joinClasses("gl-badge", tone !== "neutral" && `gl-badge-${tone}`, className)}>
      {children}
    </span>
  );
}

export interface InputProps extends Omit<React.ComponentProps<typeof SdkInput>, "onValueChange" | "className"> {
  readonly value: string;
  readonly onValueChange: (next: string) => void;
  readonly label?: string;
  readonly error?: string;
  readonly inputRef?: React.Ref<HTMLInputElement>;
  readonly className?: string;
}

export function Input({
  value,
  onValueChange,
  label,
  error,
  inputRef,
  className,
  id,
  ...rest
}: InputProps): React.JSX.Element {
  const autoId = React.useId();
  const fieldId = id ?? autoId;
  const control = (
    <SdkInput
      ref={inputRef}
      id={fieldId}
      className={joinClasses("gl-input", className)}
      value={value}
      onValueChange={onValueChange}
      aria-invalid={error ? true : undefined}
      {...rest}
    />
  );

  if (!label && !error) return control;
  return (
    <div className="gl-field">
      {label ? (
        <label className="gl-field-label" htmlFor={fieldId}>
          {label}
        </label>
      ) : null}
      {control}
      {error ? (
        <span className="gl-field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function SearchLensIcon(): React.JSX.Element {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.8" stroke="currentColor" strokeWidth="1.8" />
      <path d="M16.2 16.2L20.5 20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export interface SearchInputProps {
  readonly value: string;
  readonly onValueChange: (next: string) => void;
  readonly placeholder?: string;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly inputRef?: React.Ref<HTMLInputElement>;
}

export function SearchInput({
  value,
  onValueChange,
  placeholder = "Search...",
  ariaLabel = "Search",
  className,
  inputRef,
}: SearchInputProps): React.JSX.Element {
  return (
    <div className={joinClasses("gl-search-wrap", className)}>
      <span className="gl-search-icon" aria-hidden="true">
        <SearchLensIcon />
      </span>
      <SdkInput
        ref={inputRef}
        type="search"
        className="gl-input gl-search-input"
        value={value}
        onValueChange={onValueChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
      {value ? (
        <Button
          variant="ghost"
          size="sm"
          className="gl-search-clear"
          aria-label="Clear search"
          onClick={() => onValueChange("")}
        >
          ×
        </Button>
      ) : null}
    </div>
  );
}

export interface TabOption {
  readonly value: string;
  readonly label: string;
}

export interface TabsProps {
  readonly value: string;
  readonly onValueChange: (next: string) => void;
  readonly items: readonly TabOption[];
  readonly ariaLabel: string;
  readonly className?: string;
  readonly listClassName?: string;
  readonly children?: React.ReactNode;
}

export function Tabs({
  value,
  onValueChange,
  items,
  ariaLabel,
  className,
  listClassName,
  children,
}: TabsProps): React.JSX.Element {
  return (
    <SdkTabs
      className={joinClasses("gl-tabs-root", className)}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
    >
      <SdkTabsList className={joinClasses("gl-tablist", listClassName)} aria-label={ariaLabel}>
        <SdkTabsIndicator className="gl-tab-indicator" />
        {items.map((item) => (
          <SdkTabsTab key={item.value} className="gl-tab" value={item.value}>
            {item.label}
          </SdkTabsTab>
        ))}
      </SdkTabsList>
      {children}
    </SdkTabs>
  );
}

export function TabPanel({
  value,
  className,
  children,
}: {
  readonly value: string;
  readonly className?: string;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  return (
    <SdkTabsPanel className={joinClasses("gl-panel", className)} value={value}>
      {children}
    </SdkTabsPanel>
  );
}

export interface SegmentedOption {
  readonly value: string;
  readonly label: string;
}

export interface SegmentedControlProps {
  readonly value: string;
  readonly onValueChange: (next: string) => void;
  readonly options: readonly SegmentedOption[];
  readonly ariaLabel: string;
  readonly fullWidth?: boolean;
  readonly className?: string;
}

export function SegmentedControl({
  value,
  onValueChange,
  options,
  ariaLabel,
  fullWidth = false,
  className,
}: SegmentedControlProps): React.JSX.Element {
  return (
    <SdkSegmentedControl
      className={joinClasses("gl-segmented", fullWidth && "gl-segmented-full", className)}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      aria-label={ariaLabel}
    >
      <SdkSegmentedControlIndicator className="gl-segmented-indicator" />
      {options.map((option) => (
        <SdkSegmentedControlItem key={option.value} className="gl-segmented-item" value={option.value}>
          {option.label}
        </SdkSegmentedControlItem>
      ))}
    </SdkSegmentedControl>
  );
}

export interface DialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly subtitle?: string;
  readonly closeLabel?: string;
  readonly className?: string;
  readonly children: React.ReactNode;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  subtitle,
  closeLabel = "Close",
  className,
  children,
}: DialogProps): React.JSX.Element {
  return (
    <SdkDialog open={open} onOpenChange={onOpenChange}>
      <SdkDialogBackdrop className="gl-dialog-backdrop" />
      <SdkDialogContent className={joinClasses("gl-dialog-content", className)}>
        <div className="gl-dialog-header">
          <div>
            <SdkDialogTitle className="gl-dialog-title">{title}</SdkDialogTitle>
            {subtitle ? <p className="gl-dialog-subtitle">{subtitle}</p> : null}
          </div>
          <SdkDialogClose className="gl-btn gl-btn-tonal">{closeLabel}</SdkDialogClose>
        </div>
        <div className="gl-dialog-body">{children}</div>
      </SdkDialogContent>
    </SdkDialog>
  );
}

export interface SectionHeaderProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly actions?: React.ReactNode;
  readonly className?: string;
}

export function SectionHeader({
  title,
  subtitle,
  actions,
  className,
}: SectionHeaderProps): React.JSX.Element {
  return (
    <div className={joinClasses("gl-section-header", className)}>
      <div>
        <h2 className="gl-section-heading">{title}</h2>
        {subtitle ? <p className="gl-section-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="gl-section-actions">{actions}</div> : null}
    </div>
  );
}

export interface EmptyStateProps {
  readonly title: string;
  readonly body?: string;
  readonly action?: React.ReactNode;
  readonly className?: string;
}

export function EmptyState({ title, body, action, className }: EmptyStateProps): React.JSX.Element {
  return (
    <div className={joinClasses("gl-card gl-empty-state", className)}>
      <p className="gl-empty-title">{title}</p>
      {body ? <p className="gl-empty-body">{body}</p> : null}
      {action ? <div>{action}</div> : null}
    </div>
  );
}

export interface KeyValueRowProps {
  readonly label: string;
  readonly value: React.ReactNode;
  readonly mono?: boolean;
  readonly className?: string;
}

export function KeyValueRow({
  label,
  value,
  mono = false,
  className,
}: KeyValueRowProps): React.JSX.Element {
  return (
    <div className={joinClasses("gl-kv-row", className)}>
      <span className="gl-kv-label">{label}</span>
      <span className={joinClasses("gl-kv-value", mono && "gl-kv-mono")}>{value}</span>
    </div>
  );
}

export type ToastTone = "info" | "success" | "warning" | "danger";

export interface ToastNoticeProps {
  readonly message: string;
  readonly tone?: ToastTone;
  readonly onDismiss?: () => void;
  readonly dismissLabel?: string;
  readonly className?: string;
}

export function ToastNotice({
  message,
  tone = "info",
  onDismiss,
  dismissLabel = "Dismiss",
  className,
}: ToastNoticeProps): React.JSX.Element {
  return (
    <div
      className={joinClasses("gl-toast", tone !== "info" && `gl-toast-${tone}`, className)}
      role={tone === "danger" ? "alert" : "status"}
    >
      <div className="gl-toast-body">
        <span className="gl-toast-dot" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onDismiss ? (
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          {dismissLabel}
        </Button>
      ) : null}
    </div>
  );
}
