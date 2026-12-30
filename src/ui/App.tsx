import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { BoardView } from "./BoardView.tsx";
import { ChatView } from "./ChatView.tsx";
import { SpacesView } from "./SpacesView.tsx";
import {
  type ChatItem,
  type HealthInfo,
  type SkillDetailItem,
  type SkillItem,
  type SpaceKey,
  type SpaceNoteItem,
  type TabKey,
  type TicketItem,
} from "./types.ts";
import { UpdateStatusChip } from "./UpdateStatusChip.tsx";
import { WorkflowsView } from "./WorkflowsView.tsx";

type ThemeMode = "light" | "dark";

function resolveInitialTheme(): ThemeMode {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get("theme");
  if (fromQuery === "dark" || fromQuery === "light") return fromQuery;
  try {
    const saved = window.localStorage.getItem("gl-theme");
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // Ignore storage restriction
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`Request failed (${res.status}) for ${url}`);
  }
  return (await res.json()) as T;
}

function BrandMark(): React.JSX.Element {
  return (
    <svg
      className="gl-brand-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="3.5" fill="var(--dk-tahoe-dot)" />
    </svg>
  );
}

function ThemeIcon({ theme }: { readonly theme: ThemeMode }): React.JSX.Element {
  if (theme === "dark") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20.2 14.5A8.2 8.2 0 0 1 9.5 3.8a8.5 8.5 0 1 0 10.7 10.7Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IssueIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="2.1" fill="currentColor" />
    </svg>
  );
}

const UPSTREAM_CLI_SNIPPET = [
  "# List open issues on Skitzzy/generation-lite",
  "bun run upstream list-issues",
  "",
  "# Preview a privacy-scrubbed bug report (add --yes to submit)",
  'bun run upstream report-bug --title "Short summary" --body "Steps to reproduce"',
].join("\n");

export function App(): React.JSX.Element {
  const [theme, setTheme] = React.useState<ThemeMode>(() => resolveInitialTheme());
  const [tab, setTab] = React.useState<TabKey>("board");
  const [activeSpace, setActiveSpace] = React.useState<SpaceKey>("brain");
  const [upstreamOpen, setUpstreamOpen] = React.useState(false);
  const [tickets, setTickets] = React.useState<TicketItem[]>([]);
  const [messages, setMessages] = React.useState<ChatItem[]>([]);
  const [notes, setNotes] = React.useState<SpaceNoteItem[]>([]);
  const [skills, setSkills] = React.useState<SkillItem[]>([]);
  const [health, setHealth] = React.useState<HealthInfo | null>(null);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);

  React.useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const runSafe = React.useCallback(async (action: () => Promise<void>) => {
    try {
      await action();
      setErrorBanner(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Local request failed");
    }
  }, []);

  const refreshCore = React.useCallback(async () => {
    const [ticketData, chatData, skillData, healthData] = await Promise.all([
      fetchJson<{ tickets: TicketItem[] }>("/api/tickets"),
      fetchJson<{ messages: ChatItem[] }>("/api/chat"),
      fetchJson<{ skills: SkillItem[] }>("/api/skills"),
      fetchJson<HealthInfo>("/api/health"),
    ]);
    setTickets(ticketData.tickets);
    setMessages(chatData.messages);
    setSkills(skillData.skills);
    setHealth(healthData);
  }, []);

  const refreshSpace = React.useCallback(async (space: SpaceKey) => {
    const data = await fetchJson<{ notes: SpaceNoteItem[] }>(`/api/spaces/${space}/notes`);
    setNotes(data.notes);
  }, []);

  React.useEffect(() => {
    void runSafe(refreshCore);
  }, [refreshCore, runSafe]);

  React.useEffect(() => {
    void runSafe(() => refreshSpace(activeSpace));
  }, [activeSpace, refreshSpace, runSafe]);

  function toggleTheme(): void {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      window.localStorage.setItem("gl-theme", next);
    } catch {
      // Ignore storage error
    }
  }

  async function handleCreateTicket(title: string, space: SpaceKey): Promise<void> {
    await runSafe(async () => {
      await fetchJson("/api/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, space, priority: 2 }),
      });
      await refreshCore();
    });
  }

  async function handleAdvanceStatus(ticket: TicketItem): Promise<void> {
    await runSafe(async () => {
      await fetchJson(`/api/tickets/${ticket.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: ticket.status }),
      });
      await refreshCore();
    });
  }

  async function handleDeleteTicket(id: string): Promise<void> {
    await runSafe(async () => {
      await fetchJson(`/api/tickets/${id}`, { method: "DELETE" });
      await refreshCore();
    });
  }

  async function handleSendMessage(content: string): Promise<void> {
    await runSafe(async () => {
      await fetchJson("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content }),
      });
      await Promise.all([refreshCore(), refreshSpace(activeSpace)]);
    });
  }

  async function handleCreateNote(space: SpaceKey, title: string, body: string): Promise<void> {
    await runSafe(async () => {
      await fetchJson(`/api/spaces/${space}/notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, body }),
      });
      await Promise.all([refreshSpace(space), refreshCore()]);
    });
  }

  async function handleDeleteNote(space: SpaceKey, id: string): Promise<void> {
    await runSafe(async () => {
      await fetchJson(`/api/spaces/${space}/notes/${id}`, { method: "DELETE" });
      await Promise.all([refreshSpace(space), refreshCore()]);
    });
  }

  async function handleLoadSkill(name: string): Promise<SkillDetailItem | null> {
    try {
      const data = await fetchJson<{ skill: SkillDetailItem }>(`/api/skills/${name}`);
      return data.skill;
    } catch {
      setErrorBanner(`Could not load workflow "${name}".`);
      return null;
    }
  }

  return (
    <div className="gl-shell">
      <Tabs
        className="gl-tabs-root"
        value={tab}
        onValueChange={(value) => {
          if (value === "board" || value === "chat" || value === "spaces" || value === "workflows") {
            setTab(value);
          }
        }}
      >
        <header className="gl-header">
          <div className="gl-header-inner">
            <div className="gl-brand">
              <BrandMark />
              <span className="gl-brand-name">Generation Lite</span>
              {health?.ok ? <span className="gl-local-pill">Local SQLite</span> : null}
            </div>

            <TabsList className="gl-tablist" aria-label="Workspace sections">
              <TabsIndicator className="gl-tab-indicator" />
              <TabsTab className="gl-tab" value="board">Board</TabsTab>
              <TabsTab className="gl-tab" value="chat">Chat</TabsTab>
              <TabsTab className="gl-tab" value="spaces">Spaces</TabsTab>
              <TabsTab className="gl-tab" value="workflows">Workflows</TabsTab>
            </TabsList>

            <div className="gl-header-actions">
              <UpdateStatusChip />
              <Button
                className="gl-icon-btn"
                onClick={() => setUpstreamOpen(true)}
                aria-label="Report bug or view upstream issues"
              >
                <IssueIcon />
              </Button>
              <Button
                className="gl-icon-btn"
                onClick={() => toggleTheme()}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                <ThemeIcon theme={theme} />
              </Button>
            </div>
          </div>
        </header>

        <main className="gl-main">
          {errorBanner ? (
            <div className="gl-error-bar" role="alert">
              <span>{errorBanner}</span>
              <Button className="gl-btn gl-btn-ghost" onClick={() => setErrorBanner(null)}>
                Dismiss
              </Button>
            </div>
          ) : null}

          <TabsPanel className="gl-panel" value="board">
            <BoardView
              tickets={tickets}
              onCreateTicket={handleCreateTicket}
              onAdvanceStatus={handleAdvanceStatus}
              onDeleteTicket={handleDeleteTicket}
            />
          </TabsPanel>

          <TabsPanel className="gl-panel" value="chat">
            <ChatView messages={messages} health={health} onSendMessage={handleSendMessage} />
          </TabsPanel>

          <TabsPanel className="gl-panel" value="spaces">
            <SpacesView
              activeSpace={activeSpace}
              notes={notes}
              onSelectSpace={setActiveSpace}
              onCreateNote={handleCreateNote}
              onDeleteNote={handleDeleteNote}
            />
          </TabsPanel>

          <TabsPanel className="gl-panel" value="workflows">
            <WorkflowsView skills={skills} onLoadSkill={handleLoadSkill} />
          </TabsPanel>
        </main>
      </Tabs>

      <Dialog open={upstreamOpen} onOpenChange={(next) => setUpstreamOpen(next)}>
        <DialogBackdrop className="gl-dialog-backdrop" />
        <DialogContent className="gl-dialog-content">
          <div className="gl-dialog-header">
            <DialogTitle className="gl-dialog-title">Issues &amp; Bug Reports</DialogTitle>
            <DialogClose className="gl-btn gl-btn-tonal">Close</DialogClose>
          </div>
          <p className="gl-card-body">
            List issues, file scrubbed bug reports, or open PRs on Skitzzy/generation-lite using your own GitHub auth.
          </p>
          <pre className="gl-skill-pre">{UPSTREAM_CLI_SNIPPET}</pre>
          <div className="gl-card-actions">
            <a
              className="gl-btn gl-btn-lit"
              href="https://github.com/Skitzzy/generation-lite/issues/new/choose"
              target="_blank"
              rel="noopener noreferrer"
            >
              Report Bug
            </a>
            <a
              className="gl-btn gl-btn-tonal"
              href="https://github.com/Skitzzy/generation-lite/issues"
              target="_blank"
              rel="noopener noreferrer"
            >
              Browse Issues
            </a>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
