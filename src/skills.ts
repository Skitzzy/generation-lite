import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export interface SkillSummary {
  readonly name: string;
  readonly description: string;
  readonly category: string;
}

export interface SkillDetail extends SkillSummary {
  readonly content: string;
}

const SAFE_SKILL_NAME_RE = /^[a-z0-9][a-z0-9-_]{0,80}$/;

function parseFrontmatter(markdown: string): string {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return match ? match[1] : "";
}

function parseCategory(name: string, markdown: string): string {
  const frontmatter = parseFrontmatter(markdown);
  const explicit = frontmatter.match(/^category:\s*(.+)$/m);
  if (explicit) {
    return explicit[1].trim().replace(/^["']|["']$/g, "");
  }
  if (/^(ui-|style-|user-flow-)/.test(name)) return "Design";
  if (/^second-brain-/.test(name)) return "Brain";
  if (/(writing|research)/.test(name)) return "Writing";
  return "Engineering";
}

function extractBlockDescription(frontmatter: string): string {
  const block = frontmatter.match(/^description:\s*>-\r?\n((?:\s+.+\r?\n?)+)/m);
  if (!block) return "";
  return block[1]
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
}

function parseDescription(markdown: string): string {
  const frontmatter = parseFrontmatter(markdown);
  if (!frontmatter) return "Portable local Generation workflow.";
  const singleLine = frontmatter.match(/^description:\s*(?!>-)(.+)$/m);
  const raw = singleLine
    ? singleLine[1].trim().replace(/^["']|["']$/g, "")
    : extractBlockDescription(frontmatter);
  if (!raw) return "Portable local Generation workflow.";
  const firstSentence = raw.split(/(?<=[.!?])\s+/)[0] ?? raw;
  return firstSentence.length <= 140 ? firstSentence : `${firstSentence.slice(0, 134).replace(/\s+\S*$/, "")}.`;
}

export function resolveSkillsDir(baseDir = process.cwd()): string {
  return resolve(baseDir, "skills");
}

export function listBundledSkills(baseDir = process.cwd(), query = ""): SkillSummary[] {
  const skillsDir = resolveSkillsDir(baseDir);
  if (!existsSync(skillsDir)) return [];
  const entries = readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && SAFE_SKILL_NAME_RE.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  const needle = query.trim().toLowerCase();
  const list: SkillSummary[] = [];
  for (const entry of entries) {
    const filePath = join(skillsDir, entry.name, "SKILL.md");
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath, "utf8");
    const description = parseDescription(raw);
    const category = parseCategory(entry.name, raw);
    if (needle && !matchesNeedle(entry.name, description, category, needle)) continue;
    list.push({ name: entry.name, description, category });
  }
  return list;
}

export function readBundledSkill(baseDir: string, skillName: string): SkillDetail | null {
  if (!SAFE_SKILL_NAME_RE.test(skillName)) return null;
  const filePath = join(resolveSkillsDir(baseDir), skillName, "SKILL.md");
  if (!existsSync(filePath)) return null;
  const content = readFileSync(filePath, "utf8");
  return {
    name: skillName,
    description: parseDescription(content),
    category: parseCategory(skillName, content),
    content,
  };
}

function matchesNeedle(name: string, description: string, category: string, needle: string): boolean {
  return (
    name.toLowerCase().includes(needle) ||
    description.toLowerCase().includes(needle) ||
    category.toLowerCase().includes(needle)
  );
}
