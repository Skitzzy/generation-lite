import * as React from "react";
import {
  Dialog,
  EmptyState,
  SearchFilterBar,
  TaskCard,
  type SegmentedOption,
} from "../ui-kit/index.tsx";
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

  const categoryOptions = React.useMemo<readonly SegmentedOption[]>(() => {
    const unique = Array.from(new Set(skills.map((s) => s.category))).sort((a, b) => a.localeCompare(b));
    return ["All", ...unique].map((cat) => ({ value: cat, label: cat }));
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
      <SearchFilterBar
        className="gl-workflows-bar"
        query={query}
        onQueryChange={setQuery}
        placeholder={`Search ${skills.length} local workflows...`}
        searchAriaLabel="Search workflows"
        filterValue={category}
        onFilterChange={setCategory}
        filterOptions={categoryOptions}
        filterAriaLabel="Filter workflow category"
        defaultFilterValue="All"
      />

      <div className="gl-grid">
        {filtered.map((skill) => (
          <TaskCard
            key={skill.name}
            className="gl-ticket-card"
            title={formatWorkflowTitle(skill.name)}
            summary={skill.description}
            statusLabel="Local"
            statusTone="done"
            categoryLabel={skill.category}
            primaryActionLabel="Open"
            onPrimaryAction={() => void inspectSkill(skill.name)}
          />
        ))}
        {filtered.length === 0 ? (
          <EmptyState className="gl-grid-full" title="No bundled workflows match your search." />
        ) : null}
      </div>

      <Dialog
        open={dialogOpen}
        onOpenChange={(next) => setDialogOpen(next)}
        title={selected ? formatWorkflowTitle(selected.name) : "Workflow"}
      >
        <pre className="gl-skill-pre">{selected?.content ?? ""}</pre>
      </Dialog>
    </section>
  );
}
