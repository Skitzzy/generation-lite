import * as React from "react";
import {
  ArtifactFoldout,
  Badge,
  Button,
  Card,
  ChatBubble,
  ChatComposer,
  ChatPaletteRenderer,
  Dialog,
  EmptyState,
  Input,
  KeyValueRow,
  SearchFilterBar,
  SearchInput,
  SectionHeader,
  SegmentedControl,
  TabPanel,
  Tabs,
  TaskCard,
  ToastNotice,
  type ChatPaletteBlock,
  type SegmentedOption,
} from "../ui-kit/index.tsx";

type SpecimenSection = "tokens" | "primitives" | "palette" | "portable";

const SECTION_OPTIONS: readonly SegmentedOption[] = [
  { value: "tokens", label: "Tokens" },
  { value: "primitives", label: "Primitives" },
  { value: "palette", label: "Chat Palette" },
  { value: "portable", label: "Portable" },
];

const SWATCH_TOKENS: readonly { readonly name: string; readonly token: string; readonly swatchClass: string }[] = [
  { name: "Canvas", token: "--gl-bg", swatchClass: "gl-swatch-bg" },
  { name: "Surface", token: "--gl-surface", swatchClass: "gl-swatch-surface" },
  { name: "Well", token: "--gl-surface-well", swatchClass: "gl-swatch-well" },
  { name: "Accent", token: "--gl-accent", swatchClass: "gl-swatch-accent" },
  { name: "Success", token: "--gl-success", swatchClass: "gl-swatch-success" },
  { name: "Warning", token: "--gl-warning", swatchClass: "gl-swatch-warning" },
  { name: "Danger", token: "--gl-danger", swatchClass: "gl-swatch-danger" },
];

const PALETTE_DEMO_BLOCKS: readonly ChatPaletteBlock[] = [
  {
    type: "quick_replies",
    prompt: "Pick a starting layout for your new Space",
    options: [
      { id: "board", label: "Task Board", value: "board", recommended: true },
      { id: "notes", label: "Notes Feed", value: "notes" },
      { id: "metrics", label: "KPI Strip", value: "metrics" },
    ],
  },
  {
    type: "pill_strip",
    title: "Live Telemetry Strip",
    items: [
      { label: "SQLite", value: "WAL", tone: "success" },
      { label: "Uploads", value: "Local", tone: "accent" },
      { label: "External CDN", value: "0", tone: "neutral" },
    ],
  },
  {
    type: "metric_strip",
    title: "Local Workspace Metrics",
    items: [
      { label: "Open Tasks", value: "4", delta: "+1 today", tone: "accent" },
      { label: "Storage", value: "SQLite", delta: "100% local", tone: "success" },
      { label: "Latency", value: "1.4 ms", delta: "p95 warm", tone: "neutral" },
    ],
  },
  {
    type: "status_cards",
    title: "Runtime Checks",
    items: [
      { title: "Local Database", status: "Ready", detail: "WAL mode enabled", tone: "success" },
      { title: "Zero-CDN Bundle", status: "Active", detail: "No remote scripts or fonts", tone: "accent" },
      { title: "Unsafe URL Guard", status: "Enforced", detail: "Blocks javascript: and data:", tone: "warning" },
    ],
  },
  {
    type: "comparison_table",
    title: "Remote Access Options",
    columns: ["Option", "Monthly Cost", "Domain Needed", "Docs"],
    rows: [
      {
        cells: [
          { label: "Cloudflare Tunnel + Access" },
          { label: "$0/mo" },
          { label: "Your own domain" },
          { label: "Setup guide", url: "https://developers.cloudflare.com/cloudflare-one/" },
        ],
      },
      {
        cells: [
          { label: "Tailscale Private Mesh" },
          { label: "$0/mo" },
          { label: "None" },
          { label: "Download", url: "https://tailscale.com/download" },
        ],
      },
    ],
  },
  {
    type: "link_cards",
    title: "Key Reference Files",
    items: [
      {
        title: "Generation Lite Repository",
        url: "https://github.com/Skitzzy/generation-lite",
        description: "Fork, report issues, or inspect releases.",
      },
      {
        title: "Local Health Endpoint",
        url: "/api/health",
        description: "Live JSON health and workspace counts.",
      },
    ],
  },
  {
    type: "callout",
    tone: "info",
    title: "Single-SSOT Component Rule",
    body: "Import primitives and portable elements from src/ui-kit/index.ts so Light/Dark polarity and focus rings stay consistent.",
  },
  {
    type: "media_carousel",
    title: "Theme Polarity Specimens",
    items: [
      {
        kind: "image",
        src: "/specimen-daylight.svg",
        alt: "Daylight Precision light token preview",
        caption: "Daylight Precision — clean hairline elevation on #f6f7f9 canvas.",
      },
      {
        kind: "image",
        src: "/specimen-midnight.svg",
        alt: "Midnight Glass dark token preview",
        caption: "Midnight Glass — layered luminance contrast on #0c0f14 canvas.",
      },
    ],
  },
];

function TokensSpecimen({ theme }: { readonly theme: "light" | "dark" }): React.JSX.Element {
  return (
    <div className="gl-uikit-stack">
      <Card>
        <SectionHeader
          title="Color & Surface Tokens"
          subtitle={`Active polarity: ${theme === "dark" ? "Midnight Glass (Dark)" : "Daylight Precision (Light)"}`}
        />
        <div className="gl-uikit-swatches">
          {SWATCH_TOKENS.map((item) => (
            <div key={item.token} className="gl-uikit-swatch">
              <div className={`gl-uikit-swatch-chip ${item.swatchClass}`} />
              <span className="gl-uikit-swatch-name">{item.name}</span>
              <code className="gl-uikit-code">{item.token}</code>
            </div>
          ))}
        </div>
      </Card>

      <div className="gl-uikit-two-col">
        <Card>
          <SectionHeader title="Zero-Snap Motion" />
          <div className="gl-uikit-kv-list">
            <KeyValueRow label="Calm Easing" value="cubic-bezier(0.22, 1, 0.36, 1)" mono />
            <KeyValueRow label="Tap Detent" value="100ms · scale(0.975)" mono />
            <KeyValueRow label="Micro Transition" value="150ms" mono />
            <KeyValueRow label="Panel / Dialog" value="200ms" mono />
            <KeyValueRow label="Foldout Grid" value="240ms" mono />
          </div>
        </Card>

        <Card>
          <SectionHeader title="Concentric Geometry" />
          <div className="gl-uikit-kv-list">
            <KeyValueRow label="Card Radius" value="--gl-radius-xl (16px)" mono />
            <KeyValueRow label="Control Radius" value="--gl-radius-md (10px)" mono />
            <KeyValueRow label="Mobile Touch Floor" value="44px min-height" mono />
            <KeyValueRow label="Numeric Alignment" value="tabular-nums" mono />
            <KeyValueRow label="Registry File" value="src/ui-kit/REGISTRY.json" mono />
          </div>
        </Card>
      </div>
    </div>
  );
}

function PrimitivesSpecimen(): React.JSX.Element {
  const [inputValue, setInputValue] = React.useState("");
  const [searchValue, setSearchValue] = React.useState("");
  const [subTab, setSubTab] = React.useState("overview");
  const [density, setDensity] = React.useState("standard");
  const [showToast, setShowToast] = React.useState(true);
  const [dialogOpen, setDialogOpen] = React.useState(false);

  return (
    <div className="gl-uikit-two-col">
      <Card className="gl-uikit-card-stack">
        <SectionHeader title="Buttons & Badges" />
        <div className="gl-uikit-row">
          <Button variant="lit" onClick={() => setDialogOpen(true)}>
            Open Dialog
          </Button>
          <Button variant="tonal">Tonal</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
        </div>
        <div className="gl-uikit-row">
          <Badge>Neutral</Badge>
          <Badge tone="accent">Accent</Badge>
          <Badge tone="success">Ready</Badge>
          <Badge tone="warning">Review</Badge>
          <Badge tone="danger">Blocked</Badge>
        </div>
      </Card>

      <Card className="gl-uikit-card-stack">
        <SectionHeader title="Inputs & Search" />
        <Input
          label="Space Name"
          value={inputValue}
          onValueChange={setInputValue}
          placeholder="e.g. Reading List"
        />
        <SearchInput
          value={searchValue}
          onValueChange={setSearchValue}
          placeholder="Filter tokens or primitives..."
          ariaLabel="Specimen search"
        />
      </Card>

      <Card className="gl-uikit-card-stack">
        <SectionHeader title="Tabs & Segmented Control" />
        <Tabs
          value={subTab}
          onValueChange={setSubTab}
          ariaLabel="Specimen nested tabs"
          items={[
            { value: "overview", label: "Overview" },
            { value: "tokens", label: "Usage" },
          ]}
        >
          <TabPanel value="overview" className="gl-uikit-subpanel">
            <KeyValueRow label="Import Path" value="src/ui-kit/index.tsx" mono />
            <KeyValueRow label="Controls" value="React 19 + @ui-sdk/react" />
          </TabPanel>
          <TabPanel value="tokens" className="gl-uikit-subpanel">
            <KeyValueRow label="CSS Prefix" value="--gl-*" mono />
            <KeyValueRow label="External CDN" value="None (0 requests)" />
          </TabPanel>
        </Tabs>
        <SegmentedControl
          value={density}
          onValueChange={setDensity}
          ariaLabel="Specimen density"
          options={[
            { value: "compact", label: "Compact" },
            { value: "standard", label: "Standard" },
            { value: "roomy", label: "Roomy" },
          ]}
        />
      </Card>

      <Card className="gl-uikit-card-stack">
        <SectionHeader title="Feedback & Empty State" />
        {showToast ? (
          <ToastNotice
            tone="success"
            message="Base UI Kit primitives loaded locally."
            onDismiss={() => setShowToast(false)}
          />
        ) : (
          <Button variant="tonal" size="sm" onClick={() => setShowToast(true)}>
            Restore Toast
          </Button>
        )}
        <EmptyState
          title="Clean Empty State"
          body="Use EmptyState whenever a filter or new Space has zero entries."
        />
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Opaque Surface Dialog"
        subtitle="100% solid surface in both Light and Dark themes."
      >
        <p className="gl-card-body">
          Dialogs stay completely opaque for crisp text readability while the backdrop calmly dims the canvas.
        </p>
      </Dialog>
    </div>
  );
}

function PaletteSpecimen(): React.JSX.Element {
  const [lastPick, setLastPick] = React.useState<string | null>(null);

  return (
    <div className="gl-uikit-stack">
      {lastPick ? (
        <ToastNotice
          tone="info"
          message={`Quick reply emitted: ${lastPick}`}
          onDismiss={() => setLastPick(null)}
        />
      ) : null}
      <ChatPaletteRenderer
        blocks={PALETTE_DEMO_BLOCKS}
        onSelectQuickReply={(value, label) => setLastPick(`${label} (${value})`)}
      />
    </div>
  );
}

function PortableSpecimen(): React.JSX.Element {
  const [filterQuery, setFilterQuery] = React.useState("");
  const [filterKind, setFilterKind] = React.useState("all");
  const [draft, setDraft] = React.useState("");
  const [sentNote, setSentNote] = React.useState<string | null>(null);

  return (
    <div className="gl-uikit-stack">
      <SearchFilterBar
        query={filterQuery}
        onQueryChange={setFilterQuery}
        placeholder="Search portable elements..."
        searchAriaLabel="Search portable elements"
        filterValue={filterKind}
        onFilterChange={setFilterKind}
        defaultFilterValue="all"
        filterOptions={[
          { value: "all", label: "All" },
          { value: "cards", label: "Cards" },
          { value: "chat", label: "Chat" },
        ]}
      />

      <div className="gl-uikit-two-col">
        <TaskCard
          title="Reusable TaskCard"
          summary="Single-layer elevated card shared by Board, Spaces, Workflows, and custom user Spaces."
          statusLabel="Active"
          statusTone="active"
          categoryLabel="Portable"
          timestampLabel="Dec 30"
          primaryActionLabel="Inspect"
          onPrimaryAction={() => setSentNote("TaskCard primary action triggered.")}
        />

        <Card className="gl-uikit-card-stack">
          <ChatBubble
            sender="assistant"
            senderLabel="Orchestrator"
            timestampLabel="Now"
            content="Portable ChatBubble renders plain text and fenced gl-ui palette blocks seamlessly."
          />
          <ChatComposer
            value={draft}
            onValueChange={setDraft}
            onSubmit={(text) => {
              if (!text.trim()) return;
              setSentNote(`Composed: ${text.trim()}`);
              setDraft("");
            }}
            placeholder="Try portable ChatComposer..."
          />
          {sentNote ? (
            <ToastNotice tone="success" message={sentNote} onDismiss={() => setSentNote(null)} />
          ) : null}
        </Card>
      </div>

      <ArtifactFoldout title="ArtifactFoldout — REGISTRY.json Contract" badgeLabel="5 Elements" badgeTone="accent">
        <div className="gl-uikit-kv-list">
          <KeyValueRow label="TaskCard" value="src/ui-kit/portable-elements/task-card.tsx" mono />
          <KeyValueRow label="ChatComposer" value="src/ui-kit/portable-elements/chat-composer.tsx" mono />
          <KeyValueRow label="ChatBubble" value="src/ui-kit/portable-elements/chat-bubble.tsx" mono />
          <KeyValueRow label="ArtifactFoldout" value="src/ui-kit/portable-elements/artifact-foldout.tsx" mono />
          <KeyValueRow label="SearchFilterBar" value="src/ui-kit/portable-elements/search-filter-bar.tsx" mono />
        </div>
      </ArtifactFoldout>
    </div>
  );
}

export function UiKitView({ theme }: { readonly theme: "light" | "dark" }): React.JSX.Element {
  const [section, setSection] = React.useState<SpecimenSection>("tokens");

  return (
    <section className="gl-section" aria-label="Base UI Kit gallery">
      <div className="gl-toolbar">
        <SegmentedControl
          value={section}
          options={SECTION_OPTIONS}
          ariaLabel="UI Kit section"
          onValueChange={(next) => {
            if (next === "tokens" || next === "primitives" || next === "palette" || next === "portable") {
              setSection(next);
            }
          }}
        />
        <code className="gl-uikit-import-chip">src/ui-kit/index.tsx</code>
      </div>

      {section === "tokens" ? <TokensSpecimen theme={theme} /> : null}
      {section === "primitives" ? <PrimitivesSpecimen /> : null}
      {section === "palette" ? <PaletteSpecimen /> : null}
      {section === "portable" ? <PortableSpecimen /> : null}
    </section>
  );
}
