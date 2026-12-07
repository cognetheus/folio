#!/usr/bin/env node
/**
 * Records the narrated Folio product walkthrough.
 *
 *   npm run demo:record                  # narration -> recording -> merge
 *   npm run demo:record -- --stage=tts   # only one stage: tts | record | merge
 *
 * 1. Narration: each `##` chapter of docs/DEMO_NARRATION.md is synthesized to WAV with Kokoro
 *    (KOKORO_PYTHON, voice KOKORO_VOICE) or, as a fallback, the macOS `say` command (SAY_VOICE).
 *    The voice is synthetic. Durations are measured with ffprobe.
 * 2. Recording: one Playwright page (1920x1080, native page video) walks through the production app
 *    (DEMO_BASE_URL, default https://folio.cognetheus.dev) as the demo users. Each chapter is held at
 *    least as long as its narration; chapter start offsets are written to media/build/chapters.json.
 * 3. Merge: FFmpeg places each chapter's narration at its offset and encodes
 *    media/folio-product-walkthrough.mp4 (H.264 + AAC).
 *
 * Documents created during the recording are deleted afterwards through Alice's own session.
 * Only the browser page is captured: no terminal, other tabs, or environment files.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(ROOT, ".env.local"), quiet: true });

const BASE_URL = (process.env.DEMO_BASE_URL ?? "https://folio.cognetheus.dev").replace(/\/$/, "");
const MEDIA = join(ROOT, "media");
const BUILD = join(MEDIA, "build");
const OUTPUT = join(MEDIA, "folio-product-walkthrough.mp4");
const STAGE = (process.argv.find((a) => a.startsWith("--stage=")) ?? "--stage=all").split("=")[1];
const KOKORO_PYTHON = process.env.KOKORO_PYTHON;
const KOKORO_VOICE = process.env.KOKORO_VOICE ?? "am_michael";
const SAY_VOICE = process.env.SAY_VOICE ?? "Daniel";
const WIDTH = 1920;
const HEIGHT = 1080;
const TAIL_MS = 900; // quiet gap after each chapter's narration

const USERS = {
  Alice: { email: "alice@folio.example", password: "FolioDemo-Alice-2026!" },
  Bob: { email: "bob@folio.example", password: "FolioDemo-Bob-2026!" },
  Charlie: { email: "charlie@folio.example", password: "FolioDemo-Charlie-2026!" },
};
const DOC_TITLE = "Folio — Product Planning Demo";
const IMPORT_FILE = "Team Meeting Notes.txt";
const BOB_LINE = "Reviewed by Bob — ready for the next iteration.";

mkdirSync(BUILD, { recursive: true });

// ---------------------------------------------------------------------------------------------
// Narration
// ---------------------------------------------------------------------------------------------

function readChapters() {
  const md = readFileSync(join(ROOT, "docs/DEMO_NARRATION.md"), "utf8");
  const chapters = [];
  for (const section of md.split(/^## /m).slice(1)) {
    const [heading, ...body] = section.split("\n");
    const text = body.join(" ").replace(/\s+/g, " ").trim();
    if (text) chapters.push({ id: heading.trim(), text });
  }
  return chapters;
}

function probeSeconds(file) {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number.parseFloat(out.toString().trim());
}

function synthesize() {
  const chapters = readChapters();
  const engine = KOKORO_PYTHON && existsSync(KOKORO_PYTHON) ? "kokoro" : "say";
  const durations = {};
  for (const { id, text } of chapters) {
    const textFile = join(BUILD, `${id}.txt`);
    const wav = join(BUILD, `${id}.wav`);
    writeFileSync(textFile, text);
    if (engine === "kokoro") {
      execFileSync(KOKORO_PYTHON, [join(ROOT, "scripts/demo/tts_kokoro.py"), KOKORO_VOICE, textFile, wav], {
        stdio: ["ignore", "ignore", "inherit"],
      });
    } else {
      const aiff = join(BUILD, `${id}.aiff`);
      execFileSync("say", ["-v", SAY_VOICE, "-r", "175", "-o", aiff, "-f", textFile]);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", aiff, "-ar", "24000", "-ac", "1", wav]);
      rmSync(aiff);
    }
    durations[id] = probeSeconds(wav);
    console.log(`narration ${id.padEnd(13)} ${durations[id].toFixed(1)} s`);
  }
  // One continuous narration track for reference (the merge places chapters at their offsets).
  const list = join(BUILD, "concat.txt");
  writeFileSync(list, chapters.map(({ id }) => `file '${join(BUILD, `${id}.wav`)}'`).join("\n"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, join(MEDIA, "folio-narration.wav")]);
  const voice = engine === "kokoro" ? `Kokoro-82M (${KOKORO_VOICE})` : `macOS say (${SAY_VOICE})`;
  writeFileSync(join(BUILD, "narration.json"), JSON.stringify({ engine: voice, durations }, null, 2));
  const total = Object.values(durations).reduce((a, b) => a + b, 0);
  console.log(`narration total ${total.toFixed(1)} s with ${voice}`);
}

// ---------------------------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------------------------

const CURSOR_SCRIPT = `
  (() => {
    if (window.__folioCursor) return;
    window.__folioCursor = true;
    const add = () => {
      const dot = document.createElement('div');
      dot.id = '__demo_cursor';
      Object.assign(dot.style, {
        position: 'fixed', left: '0px', top: '0px', width: '22px', height: '22px', marginLeft: '-11px',
        marginTop: '-11px', borderRadius: '50%', background: 'rgba(79,70,229,0.28)',
        border: '2px solid rgba(79,70,229,0.9)', pointerEvents: 'none', zIndex: '2147483647',
        transition: 'transform 120ms ease', transform: 'scale(1)',
      });
      const saved = sessionStorage.getItem('__demo_cursor');
      if (saved) { const [x, y] = saved.split(','); dot.style.left = x + 'px'; dot.style.top = y + 'px'; }
      document.documentElement.appendChild(dot);
      addEventListener('mousemove', (e) => {
        dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px';
        sessionStorage.setItem('__demo_cursor', e.clientX + ',' + e.clientY);
      }, true);
      addEventListener('mousedown', () => { dot.style.transform = 'scale(0.7)'; }, true);
      addEventListener('mouseup', () => { dot.style.transform = 'scale(1)'; }, true);
    };
    if (document.documentElement) add(); else addEventListener('DOMContentLoaded', add);
  })();
`;

function card(inner) {
  const logo = readFileSync(join(ROOT, "public/brand/logo-horizontal-light.svg"));
  const logoUri = `data:image/svg+xml;base64,${logo.toString("base64")}`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%;background:#F8F8FB;color:#111337;
      font-family:"Hanken Grotesk",-apple-system,"Helvetica Neue",Arial,sans-serif}
    .wrap{height:100%;display:flex;flex-direction:column;justify-content:center;padding:0 160px;box-sizing:border-box}
    .logo{height:110px;align-self:flex-start;margin-bottom:36px}
    h1{font-size:64px;line-height:1.1;margin:0 0 20px;font-weight:700;letter-spacing:-0.01em}
    h2{font-size:30px;font-weight:600;margin:0 0 14px;color:#4F46E5}
    p,li{font-size:30px;line-height:1.5;color:#525B72;margin:0}
    ul{margin:0;padding-left:34px} li{margin:6px 0}
    .muted{color:#525B72} .small{font-size:22px}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:28px}
    .box{background:#fff;border:2px solid #E3E4EE;border-radius:14px;padding:26px 30px}
    .box.accent{border-color:#4F46E5;background:#EEF2FF}
    .flow{display:flex;align-items:stretch;gap:22px;margin-top:20px}
    .flow .box{flex:1}
    .arrow{align-self:center;font-size:44px;color:#7C3AED}
    .box h3{margin:0 0 10px;font-size:28px;color:#111337}
    .box p{font-size:23px;line-height:1.45}
  </style></head><body><div class="wrap"><img class="logo" src="${logoUri}" alt="Folio">${inner}</div></body></html>`;
}

const CARDS = {
  intro: card(`
    <h1>Write. Share. Collaborate.</h1>
    <p>A product walkthrough of Folio, recorded on the live deployment at <strong>folio.cognetheus.dev</strong>.</p>
    <p style="margin-top:28px">Built by Hassan Ali · Cognetheus, for the Ajaia Full Stack Product Engineer assignment.</p>
    <p class="small" style="margin-top:40px">The narration in this video is AI-generated with a synthetic voice.</p>`),
  architecture: card(`
    <h1>Architecture</h1>
    <div class="flow">
      <div class="box"><h3>Browser</h3><p>Tiptap editor and React UI. No database URL or key is sent to the browser. HTTP-only session cookie.</p></div>
      <div class="arrow">→</div>
      <div class="box accent"><h3>Next.js 16 server</h3><p>Server Components for reads, Server Actions for writes, proxy.ts refreshes the session. Zod and editor-schema validation.</p></div>
      <div class="arrow">→</div>
      <div class="box"><h3>Supabase</h3><p>Auth sessions. Postgres row level security for reads; SECURITY DEFINER functions for every write; optimistic versioning.</p></div>
    </div>
    <div class="grid">
      <div class="box"><h3>Production</h3><p>Netlify (folio.cognetheus.dev, HTTPS) with hosted Supabase.</p></div>
      <div class="box"><h3>Local</h3><p>docker compose up: Postgres, GoTrue, PostgREST, gateway, migrations and demo data, app.</p></div>
    </div>`),
  workflow: card(`
    <h1>AI workflow and tradeoffs</h1>
    <div class="grid">
      <div class="box"><h3>How it was built</h3><ul>
        <li>Claude Code, timeboxed session</li><li>Parallel agents: editor, UI, Docker, tests</li>
        <li>Independent security review and code review</li><li>Rejected suggestions documented in AI_WORKFLOW.md</li></ul></div>
      <div class="box"><h3>Deliberate tradeoffs</h3><ul>
        <li>Asynchronous collaboration, not real time</li><li>Stale saves rejected, not merged</li>
        <li>One collaborator role</li><li>Plain-text .txt import only</li></ul></div>
    </div>`),
  closing: card(`
    <h1>Thanks for watching</h1>
    <p>Live: <strong>https://folio.cognetheus.dev</strong></p>
    <p>Source: <strong>https://github.com/cognetheus/folio</strong></p>
    <p style="margin-top:36px">Developed by Cognetheus · cognetheus.dev</p>`),
};

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function record() {
  const { durations } = JSON.parse(readFileSync(join(BUILD, "narration.json"), "utf8"));
  const rawDir = join(BUILD, "video");
  rmSync(rawDir, { recursive: true, force: true });
  const importPath = join(BUILD, IMPORT_FILE);
  writeFileSync(
    importPath,
    [
      "Team Meeting Notes",
      "",
      "Attendees: Alice, Bob, Charlie",
      "",
      "Decisions",
      "Ship asynchronous sharing first.",
      "Keep plain-text import for this release.",
      "",
      "Next steps",
      "Bob reviews the product planning document.",
      "Alice prepares the launch checklist.",
      "",
    ].join("\n"),
  );

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    recordVideo: { dir: rawDir, size: { width: WIDTH, height: HEIGHT } },
  });
  await context.addInitScript(CURSOR_SCRIPT);
  const page = await context.newPage();
  const t0 = Date.now();
  page.setDefaultTimeout(30_000);

  const offsets = [];
  const created = [];
  let docUrl = "";

  async function chapter(id, actions) {
    const start = Date.now() - t0;
    offsets.push({ id, startMs: start });
    await actions();
    const minMs = Math.round((durations[id] ?? 0) * 1000) + TAIL_MS;
    const elapsed = Date.now() - t0 - start;
    if (elapsed < minMs) await pause(minMs - elapsed);
    console.log(`recorded  ${id.padEnd(13)} ${(Math.max(elapsed, minMs) / 1000).toFixed(1)} s`);
  }

  async function moveTo(locator) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) return;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
    await pause(250);
  }
  async function click(locator) {
    await moveTo(locator);
    await locator.click();
    await pause(350);
  }
  const visible = (locator) => locator.filter({ visible: true }).first();
  const editor = () => page.getByRole("textbox", { name: "Document content" });
  const tool = (name) => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name, exact: true });
  const type = (text) => page.keyboard.type(text, { delay: 32 });

  async function waitForSaved() {
    const status = page.getByRole("status").filter({ hasText: /Saved|Saving|Unsaved changes|Failed to save|Not saved/ });
    await status.filter({ hasText: /^\s*Saved/ }).waitFor({ timeout: 20_000 });
  }
  async function signIn(user) {
    if (!page.url().endsWith("/login")) await page.goto(`${BASE_URL}/login`);
    await page.waitForLoadState("networkidle");
    await pause(900);
    await click(page.getByRole("button", { name: `Sign in as ${user}` }));
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    await visible(page.getByRole("button", { name: "New document" })).waitFor();
    await page.waitForLoadState("networkidle");
  }
  async function signOut() {
    if (!(await page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).count())) {
      await page.goto(BASE_URL);
    }
    await click(visible(page.getByRole("button", { name: "Sign out" })));
    await page.waitForURL(/\/login/);
  }
  async function showCard(id) {
    await page.setContent(CARDS[id], { waitUntil: "load" });
  }

  try {
    await chapter("intro", async () => {
      await showCard("intro");
    });

    await chapter("workspace", async () => {
      await page.goto(`${BASE_URL}/login`);
      await signIn("Alice");
      await pause(1200);
      await moveTo(visible(page.getByRole("link", { name: "Owned by me" })));
      await pause(900);
      await moveTo(visible(page.getByRole("link", { name: "Shared with me" })));
    });

    await chapter("editor", async () => {
      await click(visible(page.getByRole("button", { name: "New document" })));
      await page.waitForURL(/\/documents\/[0-9a-f-]{36}/);
      docUrl = page.url();
      created.push(docUrl.split("/").pop());
      const title = page.getByRole("textbox", { name: "Document title" });
      await click(title);
      await page.keyboard.press("ControlOrMeta+A");
      await type(DOC_TITLE);
      await page.keyboard.press("Enter");
      await click(editor());
      await type("Product planning");
      const h1 = page.getByRole("button", { name: "Heading 1", exact: true });
      if (await h1.count()) await click(h1.first());
      else await page.getByRole("combobox", { name: "Text style" }).selectOption({ label: "Heading 1" });
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await click(tool("Bold"));
      await type("Goal:");
      await click(tool("Bold"));
      await type(" ship ");
      await click(tool("Italic"));
      await type("asynchronous sharing");
      await click(tool("Italic"));
      await type(" with ");
      await click(tool("Underline"));
      await type("database-enforced access");
      await click(tool("Underline"));
      await page.keyboard.press("Enter");
      await click(tool("Bulleted list"));
      await type("Rich-text editor with autosave");
      await page.keyboard.press("Enter");
      await type("Plain-text import");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await click(tool("Numbered list"));
      await type("Share with Bob");
      await page.keyboard.press("Enter");
      await type("Collect feedback");
      await waitForSaved();
      await pause(1500);
      await page.reload();
      await editor().waitFor();
      await page.waitForLoadState("networkidle");
    });

    await chapter("import", async () => {
      await click(page.getByRole("link", { name: "Back to documents" }));
      await page.waitForURL((url) => url.pathname === "/");
      await page.waitForLoadState("networkidle");
      await pause(600);
      const button = visible(page.getByRole("button", { name: "Import .txt" }));
      await moveTo(button);
      const chooser = page.waitForEvent("filechooser");
      await button.click();
      await (await chooser).setFiles(importPath);
      await page.waitForURL(/\/documents\/[0-9a-f-]{36}/);
      created.push(page.url().split("/").pop());
      await editor().waitFor();
      await page.waitForLoadState("networkidle");
      await moveTo(editor());
    });

    await chapter("share", async () => {
      await page.goto(docUrl);
      await editor().waitFor();
      await page.waitForLoadState("networkidle");
      await pause(500);
      await click(page.getByRole("button", { name: "Share", exact: true }));
      const dialog = page.getByRole("dialog", { name: "Share document" });
      await dialog.waitFor();
      await click(dialog.getByRole("textbox"));
      await type(USERS.Bob.email);
      await click(dialog.getByRole("button", { name: "Share", exact: true }));
      await dialog.getByText(USERS.Bob.email).waitFor();
      await pause(1800);
      await click(dialog.getByRole("button", { name: "Close" }));
    });

    await chapter("collaborate", async () => {
      await signOut();
      await signIn("Bob");
      await click(visible(page.getByRole("link", { name: "Shared with me" })));
      await page.waitForURL(/view=shared/);
      await page.waitForLoadState("networkidle");
      await pause(800);
      await click(visible(page.getByRole("link", { name: new RegExp(DOC_TITLE) })));
      await page.waitForURL(docUrl);
      await editor().waitFor();
      await page.waitForLoadState("networkidle");
      await pause(800);
      await click(editor().locator("ol > li").last());
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await type(BOB_LINE);
      await waitForSaved();
    });

    await chapter("denied", async () => {
      await signOut();
      await signIn("Charlie");
      await page.goto(docUrl);
      await page.locator("main").getByText(/Document unavailable/i).first().waitFor();
      await moveTo(page.locator("main").getByText(/Document unavailable/i).first());
    });

    await chapter("architecture", () => showCard("architecture"));
    await chapter("workflow", () => showCard("workflow"));
    await chapter("closing", () => showCard("closing"));
    await pause(600);
  } finally {
    const video = page.video();
    await context.close();
    await browser.close();
    if (video) {
      const raw = await video.path();
      renameSync(raw, join(MEDIA, "folio-walkthrough-raw.webm"));
    }
    writeFileSync(join(BUILD, "chapters.json"), JSON.stringify(offsets, null, 2));
    await cleanup(created);
  }
}

/** Deletes only the documents this recording created, through Alice's own session. */
async function cleanup(ids) {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || ids.length === 0 || process.env.DEMO_KEEP_DOCUMENTS === "1") return;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword(USERS.Alice);
  if (error) return console.warn("cleanup skipped: could not sign in as Alice");
  for (const id of ids) {
    const { error: deleteError } = await client.rpc("delete_document", { p_document_id: id });
    console.log(deleteError ? `cleanup failed for ${id}` : `cleaned   ${id}`);
  }
  await client.auth.signOut({ scope: "local" });
}

// ---------------------------------------------------------------------------------------------
// Merge
// ---------------------------------------------------------------------------------------------

function merge() {
  const offsets = JSON.parse(readFileSync(join(BUILD, "chapters.json"), "utf8"));
  const raw = join(MEDIA, "folio-walkthrough-raw.webm");
  const { durations } = JSON.parse(readFileSync(join(BUILD, "narration.json"), "utf8"));
  const last = offsets[offsets.length - 1];
  // Playwright can leave a frozen tail after the last frame; end 2 s after the closing narration.
  const narrationEnd = (last.startMs + 250) / 1000 + (durations[last.id] ?? 0) + 2;
  const videoSeconds = Math.min(probeSeconds(raw), narrationEnd);
  const inputs = ["-i", raw];
  const filters = [];
  offsets.forEach(({ id, startMs }, i) => {
    inputs.push("-i", join(BUILD, `${id}.wav`));
    const delay = Math.max(0, Math.round(startMs + 250));
    filters.push(`[${i + 1}:a]aresample=48000,adelay=${delay}:all=1[a${i}]`);
  });
  const mixInputs = offsets.map((_, i) => `[a${i}]`).join("");
  filters.push(`${mixInputs}amix=inputs=${offsets.length}:normalize=0:dropout_transition=0,apad[aout]`);
  execFileSync(
    "ffmpeg",
    [
      "-y", "-loglevel", "error", ...inputs,
      "-filter_complex", filters.join(";"),
      "-map", "0:v", "-map", "[aout]",
      "-t", videoSeconds.toFixed(2),
      "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "25",
      "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
      "-movflags", "+faststart",
      OUTPUT,
    ],
    { stdio: "inherit" },
  );
  console.log(`wrote ${OUTPUT} (${probeSeconds(OUTPUT).toFixed(1)} s)`);
}

if (STAGE === "all" || STAGE === "tts") synthesize();
if (STAGE === "all" || STAGE === "record") await record();
if (STAGE === "all" || STAGE === "merge") merge();
