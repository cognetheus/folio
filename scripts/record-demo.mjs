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
const KOKORO_VOICE = process.env.KOKORO_VOICE ?? "bm_george";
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
const IMPORT_FILE = "Team Meeting Notes.md";
const DOCX_FIXTURE = join(ROOT, "tests/fixtures/imports/sample.docx");
const DOCX_FILE = "Quarterly Review.docx";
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

/** Presentation-only helpers injected into the recorded page: a visible cursor and chapter captions. */
const PAGE_SCRIPT = `
  (() => {
    if (window.__folioDemo) return;
    window.__folioDemo = true;
    const ready = (fn) => (document.body ? fn() : addEventListener('DOMContentLoaded', fn));
    ready(() => {
      const dot = document.createElement('div');
      Object.assign(dot.style, {
        position: 'fixed', left: '-40px', top: '-40px', width: '22px', height: '22px', marginLeft: '-11px',
        marginTop: '-11px', borderRadius: '50%', background: 'rgba(79,70,229,0.25)',
        border: '2px solid rgba(79,70,229,0.9)', pointerEvents: 'none', zIndex: '2147483647',
        transition: 'transform 120ms ease',
      });
      const saved = sessionStorage.getItem('__demo_cursor');
      if (saved) { const [x, y] = saved.split(','); dot.style.left = x + 'px'; dot.style.top = y + 'px'; }
      document.body.appendChild(dot);
      addEventListener('mousemove', (e) => {
        dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px';
        sessionStorage.setItem('__demo_cursor', e.clientX + ',' + e.clientY);
      }, true);
      addEventListener('mousedown', () => { dot.style.transform = 'scale(0.7)'; }, true);
      addEventListener('mouseup', () => { dot.style.transform = 'scale(1)'; }, true);

      const caption = document.createElement('div');
      caption.id = '__demo_caption';
      Object.assign(caption.style, {
        position: 'fixed', right: '28px', bottom: '24px', padding: '10px 18px', borderRadius: '999px',
        background: 'rgba(17,19,55,0.86)', color: '#fff', font: '600 17px/1.2 -apple-system, "Helvetica Neue", Arial, sans-serif',
        letterSpacing: '0.01em', pointerEvents: 'none', zIndex: '2147483646', display: 'none',
      });
      document.body.appendChild(caption);
      window.__demoCaption = (text) => {
        sessionStorage.setItem('__demo_caption_text', text || '');
        caption.textContent = text || '';
        caption.style.display = text ? 'block' : 'none';
      };
      window.__demoCaption(sessionStorage.getItem('__demo_caption_text'));
    });
  })();
`;

const LOGO_URI = `data:image/svg+xml;base64,${readFileSync(join(ROOT, "public/brand/logo-horizontal-light.svg")).toString("base64")}`;

const OVERLAY_CSS = `
  #__demo_overlay{position:fixed;inset:0;z-index:2147483640;background:rgba(248,248,251,0.97);display:flex;
    flex-direction:column;justify-content:center;padding:0 160px;box-sizing:border-box;color:#111337;
    font-family:"Hanken Grotesk",-apple-system,"Helvetica Neue",Arial,sans-serif}
  #__demo_overlay .logo{height:96px;align-self:flex-start;margin-bottom:30px}
  #__demo_overlay h1{font-size:60px;line-height:1.1;margin:0 0 18px;font-weight:700;letter-spacing:-0.01em}
  #__demo_overlay p,#__demo_overlay li{font-size:28px;line-height:1.5;color:#525B72;margin:0}
  #__demo_overlay ul{margin:0;padding-left:30px} #__demo_overlay li{margin:6px 0}
  #__demo_overlay .grid{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:24px}
  #__demo_overlay .box{background:#fff;border:2px solid #E3E4EE;border-radius:14px;padding:24px 28px}
  #__demo_overlay .box.accent{border-color:#4F46E5;background:#EEF2FF}
  #__demo_overlay .flow{display:flex;align-items:stretch;gap:20px;margin-top:18px}
  #__demo_overlay .flow .box{flex:1}
  #__demo_overlay .arrow{align-self:center;font-size:42px;color:#7C3AED}
  #__demo_overlay .box h3{margin:0 0 10px;font-size:27px;color:#111337}
  #__demo_overlay .box p,#__demo_overlay .box li{font-size:22px;line-height:1.45}
  #__demo_overlay .links p{font-size:30px;color:#111337;margin:4px 0}
`;

const OVERLAYS = {
  architecture: `
    <h1>Architecture</h1>
    <div class="flow">
      <div class="box"><h3>Browser</h3><p>Tiptap editor and React UI. No database URL or key in the browser; HTTP-only session cookie.</p></div>
      <div class="arrow">→</div>
      <div class="box accent"><h3>Next.js server</h3><p>Server Components read, Server Actions write. Zod and editor-schema validation before every write.</p></div>
      <div class="arrow">→</div>
      <div class="box"><h3>Supabase Postgres</h3><p>Row level security for reads. SECURITY DEFINER functions check owner / editor / viewer on every write. Nested content validated in SQL. Versioned saves.</p></div>
    </div>
    <div class="grid">
      <div class="box"><h3>Production</h3><p>Netlify at folio.cognetheus.dev (HTTPS) with hosted Supabase Auth and Postgres.</p></div>
      <div class="box"><h3>Local</h3><p>docker compose up --build: Postgres, GoTrue, PostgREST, gateway, migrations, demo data and the app.</p></div>
    </div>`,
  workflow: `
    <h1>AI-assisted engineering</h1>
    <div class="grid">
      <div class="box"><h3>How it was built</h3><ul>
        <li>ChatGPT for discovery and scoping</li><li>Claude Code: two timeboxed passes</li>
        <li>Parallel agents with file ownership</li><li>Independent security and code reviews</li>
        <li>Rejected suggestions recorded in AI_WORKFLOW.md</li></ul></div>
      <div class="box"><h3>Deliberate tradeoffs</h3><ul>
        <li>Asynchronous collaboration, not real time</li><li>Stale saves rejected, never merged</li>
        <li>Owner, editor and viewer roles only</li><li>.txt and .md files; no DOCX</li></ul></div>
    </div>`,
  closing: `
    <h1>Folio</h1>
    <p style="font-size:34px;color:#4F46E5;font-weight:600;margin-bottom:30px">Write. Share. Collaborate.</p>
    <p style="font-size:30px;color:#111337">Developed by Hassan Ali · Cognetheus</p>
    <div class="links" style="margin-top:28px">
      <p>folio.cognetheus.dev</p><p>github.com/cognetheus/folio</p><p>cognetheus.dev</p>
    </div>`,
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
      "# Team Meeting Notes",
      "",
      "**Attendees:** Alice, Bob and Charlie",
      "",
      "## Decisions",
      "",
      "- Ship *asynchronous* sharing with viewer and editor roles",
      "- Keep imports to plain text and Markdown",
      "",
      "## Next steps",
      "",
      "1. Bob reviews the product planning document",
      "2. Alice prepares the launch checklist",
      "",
      "Raw HTML such as <b>this</b> stays literal text.",
      "",
    ].join("\n"),
  );

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    acceptDownloads: true,
    recordVideo: { dir: rawDir, size: { width: WIDTH, height: HEIGHT } },
  });
  await context.addInitScript(PAGE_SCRIPT);
  const page = await context.newPage();
  const t0 = Date.now();
  page.setDefaultTimeout(30_000);

  const offsets = [];
  const created = [];
  let planUrl = "";
  let notesUrl = "";

  async function caption(text) {
    await page.evaluate((t) => window.__demoCaption?.(t), text).catch(() => {});
  }
  async function chapter(id, label, actions) {
    const start = Date.now() - t0;
    offsets.push({ id, startMs: start });
    await caption(label);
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
  const type = (text) => page.keyboard.type(text, { delay: 30 });
  const expectVisible = async (locator, what) => {
    try {
      await locator.waitFor({ state: "visible" });
    } catch {
      throw new Error(`walkthrough assertion failed: ${what}`);
    }
  };

  async function waitForSaved() {
    const status = page.getByRole("status").filter({ hasText: /^\s*Saved/ });
    await expectVisible(status.first(), "document saved");
  }
  async function waitForApp() {
    await page.waitForLoadState("networkidle");
    await caption(await page.evaluate(() => sessionStorage.getItem("__demo_caption_text")));
  }
  async function signIn(user) {
    if (!page.url().endsWith("/login")) await page.goto(`${BASE_URL}/login`);
    await waitForApp();
    await pause(700);
    await click(page.getByRole("button", { name: `Sign in as ${user}` }));
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    await expectVisible(visible(page.getByRole("button", { name: "New document" })), `${user} signed in`);
    await waitForApp();
  }
  async function signOut() {
    if (!(await page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).count())) {
      await page.goto(BASE_URL);
      await waitForApp();
    }
    await click(visible(page.getByRole("button", { name: "Sign out" })));
    await page.waitForURL(/\/login/);
    await waitForApp();
  }
  async function showOverlay(id) {
    await page.evaluate(
      ({ html, css, logo }) => {
        document.getElementById("__demo_overlay")?.remove();
        const style = document.getElementById("__demo_overlay_css") ?? document.createElement("style");
        style.id = "__demo_overlay_css";
        style.textContent = css;
        document.head.appendChild(style);
        const el = document.createElement("div");
        el.id = "__demo_overlay";
        el.innerHTML = `<img class="logo" src="${logo}" alt="Folio">${html}`;
        document.body.appendChild(el);
      },
      { html: OVERLAYS[id], css: OVERLAY_CSS, logo: LOGO_URI },
    );
  }
  async function openFromWorkspace(view, title) {
    await click(visible(page.getByRole("link", { name: view })));
    await waitForApp();
    await pause(500);
    await click(visible(page.getByRole("link", { name: new RegExp(title) })));
    await page.waitForURL(/\/documents\/[0-9a-f-]{36}/);
    await editor().waitFor();
    await waitForApp();
  }
  async function share(email, role) {
    await click(page.getByRole("button", { name: "Share", exact: true }));
    const dialog = page.getByRole("dialog", { name: "Share document" });
    await dialog.waitFor();
    await click(dialog.getByRole("textbox"));
    await type(email);
    const roleSelect = dialog.getByRole("combobox", { name: /new collaborator/i });
    if (await roleSelect.count()) {
      await moveTo(roleSelect);
      await click(roleSelect);
      await click(page.getByRole("option", { name: new RegExp(`^${role}`, "i") }).first());
      await pause(500);
    }
    await click(dialog.getByRole("button", { name: "Share", exact: true }));
    await expectVisible(dialog.getByText(email).first(), `shared with ${email}`);
    await pause(1500);
    await click(dialog.getByRole("button", { name: "Close" }));
  }

  try {
    await chapter("intro", "Folio", async () => {
      await page.goto(`${BASE_URL}/login`);
      await waitForApp();
      await pause(1500);
      await moveTo(page.getByRole("button", { name: "Sign in as Alice" }));
    });

    await chapter("workspace", "Sign in and workspace", async () => {
      await signIn("Alice");
      await pause(1000);
      await moveTo(visible(page.getByRole("link", { name: "Owned by me" })));
      await pause(800);
      await moveTo(visible(page.getByRole("link", { name: "Shared with me" })));
    });

    await chapter("editor", "Rich-text editing and autosave", async () => {
      await click(visible(page.getByRole("button", { name: "New document" })));
      await page.waitForURL(/\/documents\/[0-9a-f-]{36}/);
      planUrl = page.url();
      created.push(planUrl.split("/").pop());
      const title = page.getByRole("textbox", { name: "Document title" });
      await click(title);
      await page.keyboard.press("ControlOrMeta+A");
      await type(DOC_TITLE);
      await page.keyboard.press("Enter");
      await click(editor());
      await type("Product planning");
      const h1 = page.getByRole("button", { name: "Heading 1", exact: true });
      if (await h1.count()) await click(h1.first());
      else {
        await click(page.getByRole("combobox", { name: "Text style" }));
        await click(page.getByRole("option", { name: "Heading 1" }));
      }
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await click(tool("Bold"));
      await type("Goal:");
      await click(tool("Bold"));
      await type(" ship ");
      await click(tool("Italic"));
      await type("role-based sharing");
      await click(tool("Italic"));
      await type(" with ");
      await click(tool("Underline"));
      await type("database-enforced access");
      await click(tool("Underline"));
      await page.keyboard.press("Enter");
      await click(tool("Bulleted list"));
      await type("Owner, editor and viewer roles");
      await page.keyboard.press("Enter");
      await type("Markdown import and export");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await click(tool("Numbered list"));
      await type("Share with Bob");
      await page.keyboard.press("Enter");
      await type("Collect feedback");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      // Text colour, then a safe link inserted through the in-app link dialog.
      const colorButton = page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Text color" });
      if (await colorButton.count()) {
        await click(colorButton);
        await click(page.getByRole("button", { name: "Indigo" }));
        await click(editor());
        await type("Launch review on Friday. ");
      }
      const linkButton = page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Link" });
      if (await linkButton.count()) {
        await click(linkButton);
        const dialog = page.getByRole("dialog", { name: "Insert link" });
        await dialog.waitFor();
        await click(dialog.getByLabel("Text to display"));
        await type("Release checklist");
        await click(dialog.getByLabel("Link", { exact: true }));
        await type("folio.cognetheus.dev");
        await click(dialog.getByRole("button", { name: "Apply" }));
        await expectVisible(editor().getByRole("link", { name: "Release checklist" }), "link inserted");
      }
      // Page setup: landscape changes the real page dimensions and saves with the document.
      {
        await click(page.getByRole("button", { name: "Page setup" }));
        const setup = page.getByRole("dialog", { name: "Page setup" });
        await setup.waitFor();
        await pause(600);
        await click(setup.getByRole("radio", { name: "Landscape" }));
        await pause(900);
        await click(setup.getByRole("button", { name: "Apply" }));
        await expectVisible(page.locator("[data-testid='page-canvas'][data-orientation='landscape']"), "landscape applied");
        await pause(800);
      }
      await waitForSaved();
      await pause(1200);
      await page.reload();
      await editor().waitFor();
      await waitForApp();
      await expectVisible(editor().locator("h1"), "formatting persisted after reload");
    });

    await chapter("files", "Import and export", async () => {
      await click(page.getByRole("link", { name: "Back to documents" }));
      await page.waitForURL((url) => url.pathname === "/");
      await waitForApp();
      await pause(500);
      const button = visible(page.getByRole("button", { name: /^Import/ }));
      await moveTo(button);
      const chooser = page.waitForEvent("filechooser");
      await button.click();
      await (await chooser).setFiles(importPath);
      await page.waitForURL(/\/documents\/[0-9a-f-]{36}/);
      notesUrl = page.url();
      created.push(notesUrl.split("/").pop());
      await editor().waitFor();
      await waitForApp();
      await expectVisible(editor().locator("h1, h2").first(), "imported Markdown headings");
      await moveTo(editor().locator("ul").first());
      await pause(1200);
      if (existsSync(DOCX_FIXTURE)) {
        const docxPath = join(BUILD, DOCX_FILE);
        writeFileSync(docxPath, readFileSync(DOCX_FIXTURE));
        await click(page.getByRole("link", { name: "Back to documents" }));
        await page.waitForURL((url) => url.pathname === "/");
        await waitForApp();
        const importButton = visible(page.getByRole("button", { name: /^Import/ }));
        await moveTo(importButton);
        const docxChooser = page.waitForEvent("filechooser");
        await importButton.click();
        await (await docxChooser).setFiles(docxPath);
        await page.waitForURL((url) => /\/documents\/[0-9a-f-]{36}/.test(url.pathname) && url.href !== notesUrl);
        created.push(page.url().split("/").pop());
        await editor().waitFor();
        await waitForApp();
        await expectVisible(editor().locator("h1, h2, h3").first(), "imported Word headings");
        await moveTo(editor().locator("h1, h2, h3").first());
        await pause(1000);
      }
      const exportButton = visible(page.getByRole("button", { name: /export|download/i }));
      if (await exportButton.count()) {
        await click(exportButton);
        await pause(2600);
        await page.keyboard.press("Escape");
      }
    });

    await chapter("sharing", "Role-based sharing", async () => {
      if (!page.url().startsWith(notesUrl)) {
        await page.goto(notesUrl);
        await editor().waitFor();
        await waitForApp();
      }
      await share("charlie@folio.example", "viewer");
      await page.goto(planUrl);
      await editor().waitFor();
      await waitForApp();
      await share("bob@folio.example", "editor");
    });

    await chapter("editor-role", "Editor access", async () => {
      await signOut();
      await signIn("Bob");
      await openFromWorkspace("Shared with me", DOC_TITLE);
      await pause(600);
      await click(editor().locator("ol > li").last());
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await type(BOB_LINE);
      await waitForSaved();
    });

    await chapter("viewer-role", "Viewer access (read only)", async () => {
      await signOut();
      await signIn("Charlie");
      await openFromWorkspace("Shared with me", "Team Meeting Notes");
      await expectVisible(page.getByText(/view only/i).first(), "view-only indicator");
      await moveTo(page.getByText(/view only/i).first());
      await pause(1200);
      await moveTo(editor());
    });

    await chapter("denied", "No access", async () => {
      await page.goto(planUrl);
      await waitForApp();
      const denied = page.locator("main").getByText(/Document unavailable/i).first();
      await expectVisible(denied, "unauthorized user denied");
      await moveTo(denied);
    });

    await chapter("architecture", "Architecture", async () => {
      await signOut();
      await showOverlay("architecture");
    });
    await chapter("workflow", "AI-assisted engineering", () => showOverlay("workflow"));
    await chapter("closing", "", () => showOverlay("closing"));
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
      "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30",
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
