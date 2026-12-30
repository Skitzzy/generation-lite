import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Input } from "@ui-sdk/react/input";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import type { SkillDetailItem, SkillItem } from "./types.ts";

interface WorkflowsViewProps {
  readonly skills: readonly SkillItem[];
  readonly onLoadSkill: (name: string) => Promise<SkillDetailItem | null>;
}

const SPECIAL_WORDS: Readonly<Record<string, string>> = {
  ab: "A/B",
  ai: "AI",
  api: "API",
  cd: "CD",
  ci: "CI",
  cli: "CLI",
  e2e: "E2E",
  evm: "EVM",
  qa: "QA",
  sql: "SQL",
  svg: "SVG",
  ui: "UI",
  ux: "UX",
  "3d": "3D",
};

export function formatWorkflowTitle(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => {
      const special = SPECIAL_WORDS[word.toLowerCase()];
      if (special) return special;
      return word[0].toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function WorkflowsView({ skills, onLoadSkill }: WorkflowsViewProps): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const [category, setCategory] = React.useState("All");
  const [selected, setSelected] = React.useState<SkillDetailItem | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const categories = React.useMemo(() => {
    const unique = Array.from(new Set(skills.map((s) => s.category))).sort((a, b) => a.localeCompare(b));
    return ["All", ...unique];
  }, [skills]);

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return skills.filter((s) => {
      if (category !== "All" && s.category !== category) return false;
      if (!needle) return true;
      return (
        s.name.toLowerCase().includes(needle) ||
        formatWorkflowTitle(s.name).toLowerCase().includes(needle) ||
        s.description.toLowerCase().includes(needle) ||
        s.category.toLowerCase().includes(needle)
      );
    });
  }, [skills, query, category]);

  async function inspectSkill(name: string): Promise<void> {
    const detail = await onLoadSkill(name);
    if (!detail) return;
    setSelected(detail);
    setDialogOpen(true);
  }

  return (
    <section className="gl-section" aria-label="Bundled workflows">
      <div className="gl-card gl-workflows-bar">
        <Input
          className="gl-input gl-grow"
          value={query}
          onValueChange={(value) => setQuery(value)}
          placeholder={`Search ${skills.length} local workflows...`}
          aria-label="Search workflows"
        />
        <SegmentedControl
          className="gl-segmented"
          value={category}
          onValueChange={(val) => {
            if (val) setCategory(val);
          }}
          aria-label="Filter workflow category"
        >
          <SegmentedControlIndicator className="gl-segmented-indicator" />
          {categories.map((cat) => (
            <SegmentedControlItem key={cat} className="gl-segmented-item" value={cat}>
              {cat}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </div>

      <div className="gl-grid">
        {filtered.map((skill) => (
          <article key={skill.name} className="gl-card gl-ticket-card">
            <div className="gl-card-meta">
              <span className="gl-meta-text">{skill.category}</span>
            </div>
            <h2 className="gl-card-title">{formatWorkflowTitle(skill.name)}</h2>
            <p className="gl-card-body">{skill.description}</p>
            <div className="gl-card-actions">
              <Button className="gl-btn gl-btn-tonal" onClick={() => void inspectSkill(skill.name)}>
                Open
              </Button>
            </div>
          </article>
        ))}
        {filtered.length === 0 ? (
          <div className="gl-card gl-empty">
            <p className="gl-card-body">No bundled workflows match your search.</p>
          </div>
        ) : null}
      </div>

      <Dialog open={dialogOpen} onOpenChange={(next) => setDialogOpen(next)}>
        <DialogBackdrop className="gl-dialog-backdrop" />
        <DialogContent className="gl-dialog-content">
          <div className="gl-dialog-header">
            <DialogTitle className="gl-dialog-title">
              {selected ? formatWorkflowTitle(selected.name) : "Workflow"}
            </DialogTitle>
            <DialogClose className="gl-btn gl-btn-tonal">Close</DialogClose>
          </div>
          <pre className="gl-skill-pre">{selected?.content ?? ""}</pre>
        </DialogContent>
      </Dialog>
    </section>
  );
}
