import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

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
  copyFileSync(join(baseDir, "src", "ui", "styles.css"), join(outDir, "app.css"));
  copyFileSync(join(baseDir, "src", "ui", "index.html"), join(outDir, "index.html"));
  console.log("Built public/app.js, public/app.css, and public/index.html");
}

buildUi().catch((err) => {
  console.error(err);
  process.exit(1);
});
