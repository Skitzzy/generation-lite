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
  return `Local workspace status: ${stats.openTickets} open ticket(s) (${stats.tickets} total), ${stats.notes} Space note(s), ${skillCount} bundled workflow(s).`;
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
  if (lower === "/status" || lower === "/help") {
    const replyText =
      lower === "/help"
        ? "Commands: /status, /ticket <title>, /note <space> <title>, /skills [query]. Everything stays 100% local in SQLite."
        : handleStatusCommand(store, baseDir);
    return { userMessage, assistantMessage: store.addMessage("orchestrator", replyText, null) };
  }

  const matchingSkills = listBundledSkills(baseDir, text.split(/\s+/)[0] ?? "").slice(0, 3);
  const hint =
    matchingSkills.length > 0
      ? ` Relevant bundled workflows: ${matchingSkills.map((s) => s.name).join(", ")}.`
      : "";
  const stats = store.getStats();
  const replyText = `Logged locally. You currently have ${stats.openTickets} open ticket(s) and ${stats.notes} Space note(s). Use /ticket or /note to capture work directly.${hint}`;
  return { userMessage, assistantMessage: store.addMessage("orchestrator", replyText, null) };
}
