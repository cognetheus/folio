import { createClient } from "@supabase/supabase-js";
import type { Browser, Page } from "@playwright/test";
import {
  EMAILS,
  deleteOwnedDocuments,
  editorContent,
  escapeRegExp,
  expect,
  saveStatus,
  signIn,
  test,
  waitForSaved,
} from "./helpers";

/**
 * Roles and workspace UX: viewer/editor sharing, a live downgrade while the editor is open,
 * the in-app delete confirmation, duplicate-click protection and pending navigation feedback.
 * Every test creates its own "[e2e] …" document as Alice; afterAll deletes them.
 */

const runId = Date.now();
const createdTitles: string[] = [];

test.describe.configure({ mode: "serial" });

test.afterAll(async () => {
  await deleteOwnedDocuments("Alice", createdTitles);
});

async function newContextPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(`[console.error ${page.url()}] ${msg.text()}`);
  });
  page.on("requestfailed", (req) => console.log(`[requestfailed] ${req.method()} ${req.url()} ${req.failure()?.errorText}`));
  return page;
}

/** As Alice (already signed in on `page`): create a doc, give it a unique title, type a line. */
async function createTitledDoc(page: Page, label: string): Promise<{ title: string; url: string }> {
  const title = `[e2e] ${label} ${runId}`;
  createdTitles.push(title);
  await page.getByRole("button", { name: "New document" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
  const titleBox = page.getByRole("textbox", { name: "Document title" });
  await titleBox.fill(title);
  await titleBox.press("Enter");
  await expect(titleBox).toHaveValue(title);
  await editorContent(page).click();
  await page.keyboard.type(`Body of ${label}`);
  await waitForSaved(page);
  return { title, url: page.url() };
}

async function shareWith(page: Page, email: string, role: "Editor" | "Viewer") {
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share document" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Add people by email").fill(email);
  await dialog.getByRole("combobox", { name: "Role for new collaborator" }).click();
  await page.getByRole("option", { name: role }).click();
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByRole("combobox", { name: `Role for ${email}` })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: `Role for ${email}` })).toHaveText(role);
  return dialog;
}

async function expectReadOnlyView(page: Page) {
  await expect(page.getByText("View only", { exact: true })).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toHaveCount(0);
  await expect(editorContent(page)).toHaveAttribute("contenteditable", "false");
  await expect(saveStatus(page)).toHaveCount(0);
}

test("R19a: owner shares as Viewer; viewer sees badge and a read-only editor", async ({ browser, baseURL }) => {
  const alice = await newContextPage(browser, baseURL);
  const charlie = await newContextPage(browser, baseURL);
  try {
    await signIn(alice, "Alice");
    const { title, url } = await createTitledDoc(alice, "Viewer share");
    await shareWith(alice, EMAILS.Charlie, "Viewer");

    await signIn(charlie, "Charlie");
    await charlie.goto("/?view=shared");
    const row = charlie.getByRole("listitem").filter({ hasText: title });
    await expect(row).toBeVisible();
    // The badge is ", your role: " (sr-only) + "Viewer".
    await expect(row.getByText(/^, your role: Viewer$/)).toBeVisible();
    await expect(row.getByText(/^, your role: Viewer$/)).toHaveCSS("display", /inline|block|flex/);
    await row.getByRole("link", { name: new RegExp(escapeRegExp(title)) }).click();
    await expect(charlie).toHaveURL(url);
    await expect(editorContent(charlie)).toContainText("Body of Viewer share");
    await expectReadOnlyView(charlie);
  } finally {
    await alice.context().close();
    await charlie.context().close();
  }
});

test("R19b: owner shares as Editor; editor edits and saves", async ({ browser, baseURL }) => {
  const alice = await newContextPage(browser, baseURL);
  const bob = await newContextPage(browser, baseURL);
  try {
    await signIn(alice, "Alice");
    const { url } = await createTitledDoc(alice, "Editor share");
    await shareWith(alice, EMAILS.Bob, "Editor");

    await signIn(bob, "Bob");
    await bob.goto(url);
    await expect(bob.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
    await expect(editorContent(bob)).toHaveAttribute("contenteditable", "true");
    await editorContent(bob).click();
    await bob.keyboard.press("ControlOrMeta+End");
    await bob.keyboard.type(" bob-edit");
    await waitForSaved(bob);
    await bob.reload();
    await expect(editorContent(bob)).toContainText("bob-edit");
  } finally {
    await alice.context().close();
    await bob.context().close();
  }
});

test("R19c: downgrade while open refuses the save and keeps the local text", async ({ browser, baseURL }) => {
  const alice = await newContextPage(browser, baseURL);
  const bob = await newContextPage(browser, baseURL);
  try {
    await signIn(alice, "Alice");
    const { url } = await createTitledDoc(alice, "Downgrade");
    const dialog = await shareWith(alice, EMAILS.Bob, "Editor");

    await signIn(bob, "Bob");
    await bob.goto(url);
    await expect(editorContent(bob)).toHaveAttribute("contenteditable", "true");

    // Alice downgrades Bob while his editor is open.
    await dialog.getByRole("combobox", { name: `Role for ${EMAILS.Bob}` }).click();
    await alice.getByRole("option", { name: "Viewer" }).click();
    await expect(dialog.getByText(/is now a viewer/)).toBeVisible();

    await editorContent(bob).click();
    await bob.keyboard.press("ControlOrMeta+End");
    await bob.keyboard.type(" unsaved-after-downgrade");
    const banner = bob.getByRole("alert").filter({ hasText: "Your access changed to view only" });
    await expect(banner).toBeVisible({ timeout: 20_000 });
    await expect(editorContent(bob)).toContainText("unsaved-after-downgrade");

    await bob.reload();
    await expectReadOnlyView(bob);
    await expect(editorContent(bob)).not.toContainText("unsaved-after-downgrade");
  } finally {
    await alice.context().close();
    await bob.context().close();
  }
});

test("UX-01/02: delete asks in an in-app dialog; Cancel and Escape keep the doc and restore focus", async ({
  page,
}) => {
  await signIn(page, "Alice");
  const { title } = await createTitledDoc(page, "Delete confirm");
  await page.goto("/?view=owned");
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row).toBeVisible();
  const trigger = row.getByRole("button", { name: `Delete “${title}”` });

  let nativeDialogs = 0;
  page.on("dialog", async (d) => {
    nativeDialogs++;
    await d.dismiss();
  });

  await trigger.click();
  const confirm = page.getByRole("dialog", { name: `Delete “${title}”?` });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  await expect(row).toBeVisible();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await expect(row).toBeVisible();
  await expect(trigger).toBeFocused();

  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toBeVisible();
  expect(nativeDialogs).toBe(0);
});

test("PERF-02: triple-clicking New document creates exactly one document", async ({ page }) => {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  test.skip(!url || !key, "needs the Supabase URL and publishable key to count documents");
  const client = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error } = await client.auth.signInWithPassword({
    email: EMAILS.Alice,
    password: "FolioDemo-Alice-2026!",
  });
  expect(error).toBeNull();
  const ownerId = auth.user!.id;
  const countUntitled = async () => {
    const { data, error: e } = await client
      .from("documents")
      .select("id")
      .eq("owner_id", ownerId)
      .eq("title", "Untitled document");
    expect(e).toBeNull();
    return (data ?? []).map((d) => d.id as string);
  };

  const before = await countUntitled();
  await signIn(page, "Alice");
  const button = page.getByRole("button", { name: "New document" }).filter({ visible: true }).first();
  await button.click({ clickCount: 3, delay: 20, force: true }).catch(() => undefined);
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
  const createdId = page.url().match(/\/documents\/([0-9a-f-]{36})/)![1];
  // Let any extra in-flight Server Actions land before counting.
  await page.waitForTimeout(3_000);
  const after = await countUntitled();
  const newIds = after.filter((id) => !before.includes(id));
  try {
    expect(newIds, `new Untitled documents: ${newIds.join(", ")}`).toEqual([createdId]);
  } finally {
    for (const id of newIds) await client.rpc("delete_document", { p_document_id: id });
    await client.auth.signOut({ scope: "local" });
  }
});

test("PERF-01: clicking a workspace document link gives feedback quickly", async ({ page }) => {
  await signIn(page, "Alice");
  const { title } = await createTitledDoc(page, "Pending link");
  await page.goto("/?view=owned");
  const link = page.getByRole("listitem").filter({ hasText: title }).getByRole("link").first();
  await expect(link).toBeVisible();
  const startUrl = page.url();

  // Measure in the page: from the click event to the pending marker appearing or the URL changing.
  await page.evaluate((start) => {
    const w = window as unknown as { __perf?: { ms: number; signal: string } };
    document.addEventListener(
      "click",
      () => {
        const t0 = performance.now();
        const tick = () => {
          const ms = performance.now() - t0;
          if (document.querySelector("[data-link-pending]")) w.__perf = { ms, signal: "data-link-pending" };
          else if (location.href !== start) w.__perf = { ms, signal: "url-change" };
          else if (ms > 5_000) w.__perf = { ms, signal: "none" };
          else requestAnimationFrame(tick);
        };
        tick();
      },
      { capture: true, once: true },
    );
  }, startUrl);
  await link.click();
  const timing = page
    .waitForFunction(() => (window as unknown as { __perf?: unknown }).__perf, undefined, { timeout: 10_000 })
    .then((h) => h.jsonValue() as Promise<{ ms: number; signal: string }>);
  const result = await timing;
  console.log(`PERF-01 feedback after ${Math.round(result.ms)} ms via ${result.signal}`);
  test.info().annotations.push({ type: "perf-01", description: `${Math.round(result.ms)} ms via ${result.signal}` });
  expect(result.signal).not.toBe("none");
  expect(result.ms).toBeLessThan(1_000);
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
});
