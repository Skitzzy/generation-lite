import { type ChatMessageRecord, type GenerationStore, isValidSpace, type SpaceKey } from "./db.ts";
import { listBundledSkills } from "./skills.ts";

export interface OrchestratorReply {
  readonly userMessage: ChatMessageRecord;
  readonly assistantMessage: ChatMessageRecord;
  readonly createdTicketId?: string;
  readonly createdNoteId?: string;
}

function handleTicketCommand(store: GenerationStore, rest: string): { text: string; ticketId?: string } {
  const title = rest.trim();
  if (!title) {
    return { text: "Usage: /ticket <title> — adds a new ticket to your local board." };
  }
  const ticket = store.createTicket({ title, space: "brain", priority: 2, status: "open" });
  return {
    text: `Created ticket "${ticket.title}" (${ticket.id}) in Brain.`,
    ticketId: ticket.id,
  };
}

function handleNoteCommand(store: GenerationStore, rest: string): { text: string; noteId?: string } {
  const parts = rest.trim().split(/\s+/);
  const first = (parts[0] ?? "").toLowerCase();
  const hasExplicitSpace = isValidSpace(first);
  const space: SpaceKey = hasExplicitSpace ? first : "brain";
  const title = (hasExplicitSpace ? parts.slice(1).join(" ") : rest).trim();
  if (!title) {
    return { text: "Usage: /note [brain|health|music|projects] <title> — saves a note in that Space." };
  }
  const note = store.createSpaceNote({ space, title, body: "Captured from local Orchestrator chat.", tags: ["Chat"] });
  return {
    text: `Saved note "${note.title}" in ${space}.`,
    noteId: note.id,
  };
}

function handleSkillsCommand(baseDir: string, rest: string): string {
  const matches = listBundledSkills(baseDir, rest);
  if (matches.length === 0) {
    return `No bundled workflows matched "${rest.trim()}".`;
  }
  const top = matches.slice(0, 6).map((item) => item.name).join(", ");
  return `Found ${matches.length} local workflow(s): ${top}${matches.length > 6 ? ", ..." : ""}. Open the Workflows tab to inspect full guides.`;
}

function handleStatusCommand(store: GenerationStore, baseDir: string): string {
  const stats = store.getStats();
  const skillCount = listBundledSkills(baseDir).length;
  const palettePayload = JSON.stringify({
    blocks: [
      {
        type: "metric_strip",
        title: "Workspace Summary",
        items: [
          { label: "Open Tasks", value: String(stats.openTickets), tone: "accent" },
          { label: "Total Tasks", value: String(stats.tickets), tone: "neutral" },
          { label: "Space Notes", value: String(stats.notes), tone: "success" },
          { label: "Workflows", value: String(skillCount), tone: "neutral" },
        ],
      },
      {
        type: "quick_replies",
        prompt: "Next action",
        options: [
          { id: "palette", label: "Show UI Palette", value: "/palette", recommended: true },
          { id: "skills", label: "List Workflows", value: "/skills" },
          { id: "help", label: "Show Commands", value: "/help" },
        ],
      },
    ],
  });
  return [
    `Local workspace status: ${stats.openTickets} open ticket(s) (${stats.tickets} total), ${stats.notes} Space note(s), ${skillCount} bundled workflow(s).`,
    "",
    "```gl-ui",
    palettePayload,
    "```",
  ].join("\n");
}

function handlePaletteCommand(store: GenerationStore, baseDir: string): string {
  const stats = store.getStats();
  const skillCount = listBundledSkills(baseDir).length;
  const payload = JSON.stringify({
    blocks: [
      {
        type: "pill_strip",
        title: "Runtime Telemetry",
        items: [
          { label: "SQLite", value: "WAL Ready", tone: "success" },
          { label: "Workflows", value: String(skillCount), tone: "accent" },
          { label: "Uploads", value: "Local Disk", tone: "neutral" },
        ],
      },
      {
        type: "status_cards",
        title: "Local Stack",
        items: [
          { title: "SQLite Store", status: "Online", detail: `${stats.tickets} tickets, ${stats.notes} notes`, tone: "success" },
          { title: "Base UI Kit", status: "Bundled", detail: "src/ui-kit/index.tsx + REGISTRY.json", tone: "accent" },
        ],
      },
      {
        type: "comparison_table",
        title: "Built-in Commands",
        columns: ["Command", "Action", "Storage"],
        rows: [
          { cells: ["/status", "Workspace metrics + quick replies", "Local SQLite"] },
          { cells: ["/ticket <title>", "Add task to Board", "Local SQLite"] },
          { cells: ["/skills", `Browse ${skillCount} workflows`, "Local disk"] },
        ],
      },
      {
        type: "link_cards",
        title: "Workspace Links",
        items: [
          { title: "Local Health API", url: "/api/health", description: "Live JSON workspace stats" },
          { title: "Generation Lite Repo", url: "https://github.com/Skitzzy/generation-lite", description: "Source and releases" },
        ],
      },
      {
        type: "callout",
        tone: "info",
        title: "Emit Inline UI Blocks",
        body: "Wrap JSON in a fenced gl-ui block to render quick_replies, pill_strip, link_cards, metric_strip, status_cards, comparison_table, callout, or media_carousel.",
      },
      {
        type: "media_carousel",
        title: "Theme Specimens",
        items: [
          { kind: "image", src: "/specimen-daylight.svg", alt: "Daylight Precision light preview", caption: "Daylight Precision (Light)" },
          { kind: "image", src: "/specimen-midnight.svg", alt: "Midnight Glass dark preview", caption: "Midnight Glass (Dark)" },
        ],
      },
      {
        type: "quick_replies",
        prompt: "Try another command",
        options: [
          { id: "status", label: "Refresh Status", value: "/status", recommended: true },
          { id: "skills", label: "Browse Skills", value: "/skills" },
        ],
      },
    ],
  });
  return ["Interactive chat palette preview (all 8 elements):", "", "```gl-ui", payload, "```"].join("\n");
}

export function processOrchestratorMessage(
  store: GenerationStore,
  baseDir: string,
  rawText: string,
): OrchestratorReply {
  const text = rawText.trim();
  const userMessage = store.addMessage("user", text, null);
  const lower = text.toLowerCase();

  if (lower.startsWith("/ticket")) {
    const res = handleTicketCommand(store, text.slice(7));
    const assistantMessage = store.addMessage("orchestrator", res.text, res.ticketId ?? null);
    return { userMessage, assistantMessage, createdTicketId: res.ticketId };
  }
  if (lower.startsWith("/note")) {
    const res = handleNoteCommand(store, text.slice(5));
    const assistantMessage = store.addMessage("orchestrator", res.text, null);
    return { userMessage, assistantMessage, createdNoteId: res.noteId };
  }
  if (lower.startsWith("/skills")) {
    const replyText = handleSkillsCommand(baseDir, text.slice(7));
    return { userMessage, assistantMessage: store.addMessage("orchestrator", replyText, null) };
  }
  if (lower === "/palette") {
    const replyText = handlePaletteCommand(store, baseDir);
    return { userMessage, assistantMessage: store.addMessage("orchestrator", replyText, null) };
  }
  if (lower === "/status" || lower === "/help") {
    const replyText =
      lower === "/help"
        ? "Commands: /status, /palette, /ticket <title>, /note <space> <title>, /skills [query]. Everything stays 100% local in SQLite."
        : handleStatusCommand(store, baseDir);
    return { userMessage, assistantMessage: store.addMessage("orchestrator", replyText, null) };
  }

  const matchingSkills = listBundledSkills(baseDir, text.split(/\s+/)[0] ?? "").slice(0, 3);
  const hint =
    matchingSkills.length > 0
      ? ` Relevant bundled workflows: ${matchingSkills.map((s) => s.name).join(", ")}.`
      : "";
  const stats = store.getStats();
  const replyText = `Logged locally. You currently have ${stats.openTickets} open ticket(s) and ${stats.notes} Space note(s). Use /status, /palette, /ticket, or /note to work directly from chat.${hint}`;
  return { userMessage, assistantMessage: store.addMessage("orchestrator", replyText, null) };
}
