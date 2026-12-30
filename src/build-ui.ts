import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const CSS_LAYERS: readonly string[] = [
  "src/ui-kit/tokens.css",
  "src/ui-kit/primitives.css",
  "src/ui-kit/chat-palette.css",
  "src/ui-kit/portable-elements/portable-elements.css",
  "src/ui/styles.css",
];

function bundleCss(baseDir: string, outFile: string): void {
  const chunks = CSS_LAYERS.map((relPath) => readFileSync(join(baseDir, relPath), "utf8").trim());
  writeFileSync(outFile, `${chunks.join("\n\n")}\n`, "utf8");
}

async function buildUi(): Promise<void> {
  const baseDir = resolve(process.cwd());
  const outDir = join(baseDir, "public");
  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true });
  }
  const result = await Bun.build({
    entrypoints: [join(baseDir, "src", "ui", "main.tsx")],
    outdir: outDir,
    naming: "app.js",
    target: "browser",
    format: "esm",
    minify: true,
    define: {
      "process.env.NODE_ENV": '"production"',
    },
  });
  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }
    process.exit(1);
  }
  bundleCss(baseDir, join(outDir, "app.css"));
  copyFileSync(join(baseDir, "src", "ui", "index.html"), join(outDir, "index.html"));
  console.log("Built public/app.js, public/app.css, and public/index.html");
}

buildUi().catch((err) => {
  console.error(err);
  process.exit(1);
});
