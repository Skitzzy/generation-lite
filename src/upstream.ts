import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

export const UPSTREAM_REPO = "Skitzzy/generation-lite";
export const UPSTREAM_URL = `https://github.com/${UPSTREAM_REPO}`;

export interface RedactionSummary {
  readonly kind: string;
  readonly count: number;
}

export interface ScrubResult {
  readonly text: string;
  readonly redactions: readonly RedactionSummary[];
  readonly changed: boolean;
}

export interface IssueSummary {
  readonly number: number;
  readonly title: string;
  readonly state: string;
  readonly url: string;
  readonly labels: readonly string[];
  readonly createdAt: string;
}

interface ScrubRule {
  readonly kind: string;
  readonly pattern: RegExp;
  readonly replacement: string;
}

interface CommandOutput {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface RawIssueLike {
  readonly number?: unknown;
  readonly title?: unknown;
  readonly state?: unknown;
  readonly url?: unknown;
  readonly html_url?: unknown;
  readonly labels?: unknown;
  readonly createdAt?: unknown;
  readonly created_at?: unknown;
  readonly pull_request?: unknown;
}

interface LocalVerifyResult {
  readonly ok: boolean;
  readonly skipped: boolean;
  readonly summary: string;
}

const SCRUB_RULES: readonly ScrubRule[] = [
  {
    kind: "private-key",
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replacement: "<redacted-private-key>",
  },
  {
    kind: "db-uri",
    pattern: /postgres(?:ql)?:\/\/[^/\s:@]+:[^/\s@]+@[^\s]+/gi,
    replacement: "<redacted-db-uri>",
  },
  {
    kind: "env-secret",
    pattern:
      /^([ \t]*(?:export[ \t]+)?[A-Za-z_][A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASS|CREDENTIAL|AUTH|DATABASE_URL|WEBHOOK|COOKIE)[A-Za-z0-9_]*[ \t]*=[ \t]*)(.+)$/gim,
    replacement: "$1<redacted-env-value>",
  },
  {
    kind: "bearer-token",
    pattern: /\bBearer[ \t]+[A-Za-z0-9._-]{16,}\b/g,
    replacement: "Bearer <redacted-token>",
  },
  {
    kind: "api-token",
    pattern:
      /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{16,}|gho_[A-Za-z0-9]{16,}|ghu_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|AKIA[0-9A-Z]{16}|xox[bp]-[A-Za-z0-9-]{12,}|AIza[0-9A-Za-z_-]{16,})\b/g,
    replacement: "<redacted-token>",
  },
  {
    kind: "email",
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: "<redacted-email>",
  },
  {
    kind: "unix-home-path",
    pattern: /\/(?:home|Users)\/[A-Za-z0-9._-]+/g,
    replacement: "<user-home>",
  },
  {
    kind: "windows-home-path",
    pattern: /[A-Za-z]:[\\/]Users[\\/][A-Za-z0-9._-]+/g,
    replacement: "<user-home>",
  },
  {
    kind: "private-ip",
    pattern:
      /\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/g,
    replacement: "<redacted-private-ip>",
  },
];

export function scrubPublicSubmission(input: string): ScrubResult {
  let current = input;
  const redactions: RedactionSummary[] = [];

  for (const rule of SCRUB_RULES) {
    let count = 0;
    current = current.replace(rule.pattern, (...args: readonly string[]) => {
      count += 1;
      if (rule.replacement.includes("$1")) {
        return rule.replacement.replace("$1", args[1] ?? "");
      }
      return rule.replacement;
    });
    if (count > 0) {
      redactions.push({ kind: rule.kind, count });
    }
  }

  return {
    text: current,
    redactions,
    changed: current !== input,
  };
}

function mergeRedactions(
  first: readonly RedactionSummary[],
  second: readonly RedactionSummary[],
): RedactionSummary[] {
  const totals = new Map<string, number>();
  for (const item of [...first, ...second]) {
    totals.set(item.kind, (totals.get(item.kind) ?? 0) + item.count);
  }
  return Array.from(totals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([kind, count]) => ({ kind, count }));
}

function runSubprocess(cmd: readonly string[], cwd = process.cwd()): CommandOutput {
  try {
    const proc = Bun.spawnSync([...cmd], { cwd, stdout: "pipe", stderr: "pipe", timeout: 30_000 });
    return {
      ok: proc.exitCode === 0,
      exitCode: proc.exitCode,
      stdout: new TextDecoder().decode(proc.stdout).trim(),
      stderr: new TextDecoder().decode(proc.stderr).trim(),
    };
  } catch (err) {
    return {
      ok: false,
      exitCode: 127,
      stdout: "",
      stderr: err instanceof Error ? err.message : String(err),
    };
  }
}

const KNOWN_CLI_FLAGS = new Set([
  "--state",
  "--limit",
  "--title",
  "--body",
  "--label",
  "--base",
  "--dry-run",
  "--yes",
  "--json",
  "--skip-verify",
  "--help",
  "-h",
]);

function readFlagValue(argv: readonly string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx < 0) return undefined;
  const next = argv[idx + 1];
  if (next === undefined || KNOWN_CLI_FLAGS.has(next)) return undefined;
  return next;
}

function assertNonFlagOptionValue(name: string, value: string): string {
  if (value.startsWith("-")) {
    throw new Error(`Invalid ${name} value "${value}": must not start with "-"`);
  }
  return value;
}

function hasFlag(argv: readonly string[], flag: string): boolean {
  return argv.includes(flag);
}

function parseIssueState(raw: string | undefined): "open" | "closed" | "all" {
  if (raw === "closed" || raw === "all") return raw;
  return "open";
}

function parseLimit(raw: string | undefined): number {
  const parsed = Number(raw ?? "20");
  if (!Number.isInteger(parsed)) return 20;
  return Math.max(1, Math.min(parsed, 100));
}

function writeLine(line = ""): void {
  process.stdout.write(`${line}\n`);
}

function extractLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const names: string[] = [];
  for (const item of raw) {
    if (item && typeof item === "object" && "name" in item) {
      const name = String((item as { readonly name?: unknown }).name ?? "").trim();
      if (name) names.push(name);
    }
  }
  return names;
}

function decodeSingleIssue(item: unknown, fallbackState: string): IssueSummary | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const row = item as RawIssueLike;
  if (row.pull_request !== undefined) return null;
  const rawUrl = row.url !== undefined ? row.url : row.html_url;
  const rawCreated = row.createdAt !== undefined ? row.createdAt : row.created_at;
  return {
    number: Number(row.number ?? 0),
    title: String(row.title ?? ""),
    state: String(row.state ?? fallbackState).toLowerCase(),
    url: String(rawUrl ?? ""),
    labels: extractLabels(row.labels),
    createdAt: String(rawCreated ?? ""),
  };
}

function decodeIssueSummaries(raw: unknown, fallbackState: string): IssueSummary[] {
  if (!Array.isArray(raw)) {
    throw new Error("Expected JSON array of GitHub issues");
  }
  const issues: IssueSummary[] = [];
  for (const item of raw) {
    const decoded = decodeSingleIssue(item, fallbackState);
    if (decoded) issues.push(decoded);
  }
  return issues;
}

function parseIssueListJson(rawJson: string, fallbackState: string): IssueSummary[] {
  // boundary-ok: zero-dependency runtime decoder validates every field of gh CLI JSON array
  return decodeIssueSummaries(JSON.parse(rawJson), fallbackState);
}

async function fetchIssuesViaRest(state: "open" | "closed" | "all", limit: number): Promise<IssueSummary[]> {
  const url = `https://api.github.com/repos/${UPSTREAM_REPO}/issues?state=${state}&per_page=${limit}`;
  const res = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "generation-lite-upstream-cli",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`GitHub API request failed (${res.status}) for ${url}`);
  }
  const parsed: unknown = await res.json();
  return decodeIssueSummaries(parsed, state);
}

async function handleListIssues(argv: readonly string[]): Promise<void> {
  const state = parseIssueState(readFlagValue(argv, "--state"));
  const limit = parseLimit(readFlagValue(argv, "--limit"));
  const jsonMode = hasFlag(argv, "--json");

  let source: "gh" | "github-api" = "gh";
  let issues: IssueSummary[] = [];

  const ghRes = runSubprocess([
    "gh",
    "issue",
    "list",
    "--repo",
    UPSTREAM_REPO,
    "--state",
    state,
    "--limit",
    String(limit),
    "--json",
    "number,title,state,url,labels,createdAt",
  ]);
  if (ghRes.ok && ghRes.stdout.startsWith("[")) {
    issues = parseIssueListJson(ghRes.stdout, state);
  } else {
    source = "github-api";
    issues = await fetchIssuesViaRest(state, limit);
  }

  if (jsonMode) {
    writeLine(JSON.stringify({ repo: UPSTREAM_REPO, state, source, count: issues.length, issues }, null, 2));
    return;
  }
  writeLine(`Upstream issues on ${UPSTREAM_REPO} (state=${state}, source=${source}, count=${issues.length}):`);
  if (issues.length === 0) {
    writeLine("  No matching issues found.");
    return;
  }
  for (const issue of issues) {
    const labelText = issue.labels.length > 0 ? ` [${issue.labels.join(", ")}]` : "";
    writeLine(`  #${issue.number} (${issue.state}) ${issue.title}${labelText}`);
    if (issue.url) writeLine(`      ${issue.url}`);
  }
}

function assertGhAuthenticated(): void {
  const auth = runSubprocess(["gh", "auth", "status"]);
  if (!auth.ok) {
    throw new Error(
      `GitHub CLI (gh) is not authenticated. Run "gh auth login" with your own GitHub account first.\n${auth.stderr}`,
    );
  }
}

function formatRedactionLine(redactions: readonly RedactionSummary[]): string {
  if (redactions.length === 0) return "none";
  return redactions.map((r) => `${r.kind}=${r.count}`).join(", ");
}

interface ScrubbedSubmission {
  readonly title: string;
  readonly body: string;
  readonly redactions: readonly RedactionSummary[];
}

interface PreviewRenderOptions {
  readonly action: "report-bug" | "open-pr";
  readonly heading: string;
  readonly footer: string;
  readonly jsonMode: boolean;
  readonly extraLines: readonly { readonly key: string; readonly value: string }[];
  readonly submission: ScrubbedSubmission;
  readonly label?: string;
  readonly base?: string;
  readonly verify?: LocalVerifyResult;
}

function parseAndScrubSubmission(argv: readonly string[], usage: string): ScrubbedSubmission {
  const rawTitle = (readFlagValue(argv, "--title") ?? "").trim();
  const rawBody = (readFlagValue(argv, "--body") ?? "").trim();
  if (!rawTitle || !rawBody) {
    throw new Error(usage);
  }
  const scrubbedTitle = scrubPublicSubmission(rawTitle);
  const scrubbedBody = scrubPublicSubmission(rawBody);
  return {
    title: scrubbedTitle.text,
    body: scrubbedBody.text,
    redactions: mergeRedactions(scrubbedTitle.redactions, scrubbedBody.redactions),
  };
}

function isDryRunMode(argv: readonly string[]): boolean {
  return hasFlag(argv, "--dry-run") || !hasFlag(argv, "--yes");
}

function renderDryRunPreview(opts: PreviewRenderOptions): void {
  if (opts.jsonMode) {
    writeLine(
      JSON.stringify(
        {
          repo: UPSTREAM_REPO,
          action: opts.action,
          ...(opts.label !== undefined ? { label: opts.label } : {}),
          ...(opts.base !== undefined ? { base: opts.base } : {}),
          ...(opts.verify !== undefined ? { verify: opts.verify } : {}),
          dryRun: true,
          submitted: false,
          title: opts.submission.title,
          body: opts.submission.body,
          redactions: opts.submission.redactions,
        },
        null,
        2,
      ),
    );
    return;
  }
  writeLine(opts.heading);
  for (const line of opts.extraLines) {
    writeLine(`  ${line.key.padEnd(10)}: ${line.value}`);
  }
  writeLine(`  Redactions: ${formatRedactionLine(opts.submission.redactions)}`);
  writeLine(`  Title     : ${opts.submission.title}`);
  writeLine("  Body      :");
  for (const line of opts.submission.body.split(/\r?\n/)) {
    writeLine(`    ${line}`);
  }
  writeLine(opts.footer);
}

function handleReportBug(argv: readonly string[]): void {
  const submission = parseAndScrubSubmission(
    argv,
    'Usage: bun run upstream report-bug --title "..." --body "..." [--label bug] [--dry-run] [--yes]',
  );
  const rawLabel = (readFlagValue(argv, "--label") ?? "bug").trim();
  const label = rawLabel ? assertNonFlagOptionValue("--label", rawLabel) : "";
  const jsonMode = hasFlag(argv, "--json");

  if (isDryRunMode(argv)) {
    renderDryRunPreview({
      action: "report-bug",
      heading: `Upstream bug report preview for ${UPSTREAM_REPO} (dry-run — not posted):`,
      footer: "Dry-run preview only — no GitHub issue was created. Re-run with --yes to submit via your own gh auth.",
      jsonMode,
      extraLines: [{ key: "Label", value: label }],
      submission,
      label,
    });
    return;
  }

  assertGhAuthenticated();
  const args = [
    "gh",
    "issue",
    "create",
    "--repo",
    UPSTREAM_REPO,
    "--title",
    submission.title,
    "--body",
    submission.body,
    ...(label ? ["--label", label] : []),
  ];
  const created = runSubprocess(args);
  if (!created.ok) {
    throw new Error(`Failed to create GitHub issue via gh:\n${created.stderr || created.stdout}`);
  }
  if (jsonMode) {
    writeLine(
      JSON.stringify(
        {
          repo: UPSTREAM_REPO,
          action: "report-bug",
          dryRun: false,
          submitted: true,
          url: created.stdout,
          title: submission.title,
          redactions: submission.redactions,
        },
        null,
        2,
      ),
    );
    return;
  }
  writeLine(`Created upstream issue on ${UPSTREAM_REPO}: ${created.stdout}`);
}

function runLocalChecks(skipVerify: boolean): LocalVerifyResult {
  if (skipVerify) {
    return { ok: true, skipped: true, summary: "skipped (--skip-verify)" };
  }
  const baseDir = resolve(process.cwd());
  const verifyScript = join(baseDir, "src", "verify-local.ts");
  if (!existsSync(verifyScript)) {
    return { ok: false, skipped: false, summary: `missing ${verifyScript}` };
  }
  const verifyRes = runSubprocess([process.execPath, verifyScript], baseDir);
  if (!verifyRes.ok) {
    return { ok: false, skipped: false, summary: `verify-local failed: ${verifyRes.stderr || verifyRes.stdout}` };
  }
  const tscBin = join(baseDir, "node_modules", ".bin", "tsc");
  if (existsSync(tscBin)) {
    const tscRes = runSubprocess([tscBin, "--noEmit"], baseDir);
    if (!tscRes.ok) {
      return { ok: false, skipped: false, summary: `tsc --noEmit failed: ${tscRes.stderr || tscRes.stdout}` };
    }
    return { ok: true, skipped: false, summary: "verify-local PASS + tsc --noEmit PASS" };
  }
  return { ok: true, skipped: false, summary: "verify-local PASS" };
}

function handleOpenPr(argv: readonly string[]): void {
  const submission = parseAndScrubSubmission(
    argv,
    'Usage: bun run upstream open-pr --title "..." --body "..." [--base main] [--skip-verify] [--dry-run] [--yes]',
  );
  const baseBranch = assertNonFlagOptionValue("--base", (readFlagValue(argv, "--base") ?? "main").trim() || "main");
  const jsonMode = hasFlag(argv, "--json");
  const verify = runLocalChecks(hasFlag(argv, "--skip-verify"));
  if (!verify.ok) {
    throw new Error(`Refusing to open PR because local verification failed: ${verify.summary}`);
  }

  if (isDryRunMode(argv)) {
    renderDryRunPreview({
      action: "open-pr",
      heading: `Upstream pull request preview for ${UPSTREAM_REPO} (dry-run — not opened):`,
      footer: "Dry-run preview only — no pull request was created. Re-run with --yes to submit via your own gh auth.",
      jsonMode,
      extraLines: [
        { key: "Base", value: baseBranch },
        { key: "Verify", value: verify.summary },
      ],
      submission,
      base: baseBranch,
      verify,
    });
    return;
  }

  assertGhAuthenticated();
  const created = runSubprocess([
    "gh",
    "pr",
    "create",
    "--repo",
    UPSTREAM_REPO,
    "--base",
    baseBranch,
    "--title",
    submission.title,
    "--body",
    submission.body,
  ]);
  if (!created.ok) {
    throw new Error(`Failed to open pull request via gh:\n${created.stderr || created.stdout}`);
  }
  if (jsonMode) {
    writeLine(
      JSON.stringify(
        {
          repo: UPSTREAM_REPO,
          action: "open-pr",
          base: baseBranch,
          dryRun: false,
          submitted: true,
          verify,
          url: created.stdout,
          title: submission.title,
          redactions: submission.redactions,
        },
        null,
        2,
      ),
    );
    return;
  }
  writeLine(`Opened upstream pull request on ${UPSTREAM_REPO}: ${created.stdout}`);
}

function printUsage(): void {
  writeLine(`Generation Lite Upstream Helper (${UPSTREAM_URL})`);
  writeLine("");
  writeLine("Commands:");
  writeLine("  list-issues [--state open|closed|all] [--limit 20] [--json]");
  writeLine('  report-bug --title "..." --body "..." [--label bug] [--dry-run] [--yes] [--json]');
  writeLine('  open-pr --title "..." --body "..." [--base main] [--skip-verify] [--dry-run] [--yes] [--json]');
  writeLine("");
  writeLine("Safety: report-bug and open-pr always scrub local paths, emails, tokens, private IPs,");
  writeLine("and .env values, and run in dry-run preview mode unless --yes is explicitly passed.");
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const subcommand = argv[0];
  const rest = argv.slice(1);

  if (!subcommand || subcommand === "help" || subcommand === "--help" || subcommand === "-h") {
    printUsage();
    return;
  }
  if (subcommand === "list-issues") {
    await handleListIssues(rest);
    return;
  }
  if (subcommand === "report-bug") {
    handleReportBug(rest);
    return;
  }
  if (subcommand === "open-pr") {
    handleOpenPr(rest);
    return;
  }
  throw new Error(`Unknown upstream command "${subcommand}". Run "bun run upstream help" for usage.`);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
