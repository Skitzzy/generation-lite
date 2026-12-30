import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { startGenerationServer } from "./server.ts";

function assertCondition(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`Verification failed: ${message}`);
  }
}

async function run(): Promise<void> {
  const baseDir = resolve(process.cwd());
  const testDataDir = join(baseDir, "data", ".verify-local-run");
  rmSync(testDataDir, { recursive: true, force: true });
  const dbPath = join(testDataDir, "generation.db");
  const { server, store, updater } = startGenerationServer({
    baseDir,
    port: 0,
    host: "127.0.0.1",
    dbPath,
  });

  try {
    const origin = `http://127.0.0.1:${server.port}`;

    const rootRes = await fetch(`${origin}/`);
    assertCondition(rootRes.status === 200, "GET / must return HTTP 200");

    const health = (await (await fetch(`${origin}/api/health`)).json()) as {
      ok: boolean;
      skillCount: number;
    };
    assertCondition(health.ok === true, "GET /api/health must return ok=true");
    assertCondition(health.skillCount === 19, `Expected 19 bundled skills, got ${health.skillCount}`);

    const skillsRes = (await (await fetch(`${origin}/api/skills`)).json()) as {
      count: number;
      skills: readonly { readonly name: string }[];
    };
    const skillNames = new Set(skillsRes.skills.map((s) => s.name));
    assertCondition(skillsRes.count === 19, `Expected 19 skills from /api/skills, got ${skillsRes.count}`);
    assertCondition(skillNames.has("contribute-upstream"), "Missing contribute-upstream bundled skill");
    assertCondition(skillNames.has("remote-phone-access"), "Missing remote-phone-access bundled skill");
    assertCondition(skillNames.has("local-voice-stt"), "Missing local-voice-stt bundled skill");

    const created = (await (
      await fetch(`${origin}/api/tickets`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Local smoke ticket", space: "brain", priority: 1 }),
      })
    ).json()) as { ticket: { id: string; status: string } };
    assertCondition(Boolean(created.ticket?.id), "POST /api/tickets must create a ticket");

    const patched = (await (
      await fetch(`${origin}/api/tickets/${created.ticket.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "done" }),
      })
    ).json()) as { ticket: { status: string } };
    assertCondition(patched.ticket?.status === "done", "PATCH /api/tickets/:id must update status");

    const noteRes = (await (
      await fetch(`${origin}/api/spaces/brain/notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Smoke note", body: "Stored locally." }),
      })
    ).json()) as { note: { id: string } };
    assertCondition(Boolean(noteRes.note?.id), "POST /api/spaces/brain/notes must save note");

    const chatRes = (await (
      await fetch(`${origin}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "/status" }),
      })
    ).json()) as { assistantMessage: { content: string } };
    assertCondition(
      chatRes.assistantMessage?.content.includes("Local workspace status") &&
        chatRes.assistantMessage?.content.includes("```gl-ui"),
      "POST /api/chat /status must reply with workspace summary and gl-ui palette block",
    );

    const registryPath = join(baseDir, "src", "ui-kit", "REGISTRY.json");
    assertCondition(existsSync(registryPath), "Missing src/ui-kit/REGISTRY.json");
    // boundary-ok: standalone zero-dependency local smoke verifier validates parsed REGISTRY.json fields explicitly
    const parsedRegistry: unknown = JSON.parse(readFileSync(registryPath, "utf8"));
    const registryMap =
      typeof parsedRegistry === "object" && parsedRegistry !== null && !Array.isArray(parsedRegistry)
        ? new Map<string, unknown>(Object.entries(parsedRegistry))
        : new Map<string, unknown>();
    const elements = registryMap.get("elements");
    const chatPaletteBlocks = registryMap.get("chatPaletteBlocks");
    assertCondition(
      Array.isArray(elements) && elements.length >= 5,
      "src/ui-kit/REGISTRY.json must declare at least 5 portable elements",
    );
    assertCondition(
      Array.isArray(chatPaletteBlocks) && chatPaletteBlocks.length === 8,
      "src/ui-kit/REGISTRY.json must declare all 8 chat palette blocks",
    );

    const searchRes = (await (await fetch(`${origin}/api/search?q=Local`)).json()) as {
      tickets: readonly unknown[];
      notes: readonly unknown[];
      messages: readonly unknown[];
    };
    assertCondition(
      searchRes.tickets.length > 0 || searchRes.notes.length > 0 || searchRes.messages.length > 0,
      "GET /api/search?q=Local must return matching records",
    );

    const form = new FormData();
    form.append("file", new File(["hello local upload"], "note.txt", { type: "text/plain" }));
    const uploadRes = await fetch(`${origin}/api/uploads`, { method: "POST", body: form });
    assertCondition(uploadRes.status === 201, `POST /api/uploads expected 201, got ${uploadRes.status}`);
    const uploadJson = (await uploadRes.json()) as { file: { url: string } };
    const fetchUploaded = await fetch(`${origin}${uploadJson.file.url}`);
    assertCondition(fetchUploaded.status === 200, "GET /api/uploads/:name must serve uploaded file");
    assertCondition((await fetchUploaded.text()) === "hello local upload", "Uploaded file body mismatch");

    console.log(`verify-local PASS (port=${server.port}, skills=${health.skillCount})`);
  } finally {
    updater.stop();
    server.stop(true);
    store.close();
    rmSync(testDataDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
