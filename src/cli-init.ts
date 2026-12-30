import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { GenerationStore, resolveDataDir, resolveDbPath } from "./db.ts";
import { listBundledSkills } from "./skills.ts";

function ensureDirectory(dirPath: string): void {
  if (!existsSync(dirPath)) {
    mkdirSync(dirPath, { recursive: true });
  }
}

function main(): void {
  const baseDir = resolve(process.cwd());
  const dataDir = resolveDataDir(baseDir);
  const brainDir = process.env.GENERATION_BRAIN_DIR?.trim()
    ? resolve(process.env.GENERATION_BRAIN_DIR.trim())
    : join(dataDir, "brain");
  const dbPath = resolveDbPath(baseDir);

  ensureDirectory(dataDir);
  ensureDirectory(brainDir);

  const welcomeNotePath = join(brainDir, "README.md");
  if (!existsSync(welcomeNotePath)) {
    writeFileSync(
      welcomeNotePath,
      "# Local Brain Folder\n\nStore markdown notes here. Everything stays on your machine.\n",
      "utf8",
    );
  }

  const store = new GenerationStore(dbPath);
  const seeded = store.seedIfEmpty();
  const stats = store.getStats();
  const skillCount = listBundledSkills(baseDir).length;
  store.close();

  console.log("Generation Lite initialized.");
  console.log(`  Database : ${dbPath}`);
  console.log(`  Brain    : ${brainDir}`);
  console.log(`  Workflows: ${skillCount} bundled skills`);
  console.log(`  Seeded   : ${seeded ? "starter workspace created" : "existing database preserved"}`);
  console.log(`  Totals   : ${stats.tickets} tickets, ${stats.notes} notes, ${stats.messages} messages`);
  console.log("  Skills   : Copy skills/* into .agents/skills/ or ~/.gemini/antigravity/skills/ for Antigravity.");
  console.log("  Phone tip: Read AI-SETUP-GUIDE.md to set up free own-Cloudflare Tunnel + Access phone access.");
  console.log('  Upstream : Run "bun run upstream list-issues" or "bun run upstream report-bug --title ... --body ...".');
}

main();
