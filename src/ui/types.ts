export type TicketStatus = "open" | "active" | "review" | "done";
export type SpaceKey = "brain" | "health" | "music" | "projects";
export type TabKey = "board" | "chat" | "spaces" | "workflows" | "ui-kit";

export interface TicketItem {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly status: TicketStatus;
  readonly priority: number;
  readonly space: SpaceKey;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ChatItem {
  readonly id: string;
  readonly role: "user" | "orchestrator";
  readonly content: string;
  readonly ticketId: string | null;
  readonly createdAt: string;
}

export interface SpaceNoteItem {
  readonly id: string;
  readonly space: SpaceKey;
  readonly title: string;
  readonly body: string;
  readonly tags: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SkillItem {
  readonly name: string;
  readonly description: string;
  readonly category: string;
}

export interface SkillDetailItem extends SkillItem {
  readonly content: string;
}

export interface HealthInfo {
  readonly ok: boolean;
  readonly mode: string;
  readonly os: string;
  readonly skillCount: number;
  readonly stats: {
    readonly tickets: number;
    readonly openTickets: number;
    readonly notes: number;
    readonly messages: number;
    readonly runnerRuns: number;
  };
}

export const SPACE_LABELS: Readonly<Record<SpaceKey, string>> = {
  brain: "Brain",
  health: "Health",
  music: "Music",
  projects: "Projects",
};

export const STATUS_LABELS: Readonly<Record<TicketStatus, string>> = {
  open: "Open",
  active: "Active",
  review: "Review",
  done: "Done",
};

export function formatShortDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Recent";
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatTagLabel(raw: string | undefined): string {
  if (!raw || !raw.trim()) return "Note";
  return raw
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}
