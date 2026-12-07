import { createClient } from "@supabase/supabase-js";
import { expect, test as base, type Locator, type Page } from "@playwright/test";

export type DemoUser = "Alice" | "Bob" | "Charlie";

export const EMAILS: Record<DemoUser, string> = {
  Alice: "alice@folio.example",
  Bob: "bob@folio.example",
  Charlie: "charlie@folio.example",
};

const PASSWORDS: Record<DemoUser, string> = {
  Alice: "FolioDemo-Alice-2026!",
  Bob: "FolioDemo-Bob-2026!",
  Charlie: "FolioDemo-Charlie-2026!",
};

const HYDRATION = /Hydration failed|did not match|hydration mismatch|server rendered HTML didn't match/i;

/**
 * Test fixture that records console errors and uncaught page errors, and fails
 * the test on any React hydration error.
 */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
      page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
      await use(errors);
      const hydration = errors.filter((e) => HYDRATION.test(e));
      expect(hydration, `hydration errors:\n${hydration.join("\n")}`).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function signIn(page: Page, user: DemoUser) {
  await page.goto("/login");
  await page.getByRole("button", { name: `Sign in as ${user}` }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "New document" }).filter({ visible: true }).first()).toBeVisible();
}

export async function signOut(page: Page) {
  if (!(await page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).count())) {
    await page.goto("/");
  }
  await page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/login/);
}

export function editorContent(page: Page): Locator {
  return page.getByRole("textbox", { name: "Document content" });
}

/** The autosave indicator (role=status) — not other status regions like loaders. */
export function saveStatus(page: Page): Locator {
  return page.getByRole("status").filter({ hasText: /Saved|Saving|Unsaved changes|Failed to save|Not saved/ });
}

export async function waitForSaved(page: Page) {
  const status = saveStatus(page);
  // Best effort: observe the dirty/saving state first so we do not accept a stale "Saved".
  await expect(status)
    .toHaveText(/Unsaved changes|Saving/, { timeout: 3_000 })
    .catch(() => undefined);
  await expect(status).toHaveText(/^\s*Saved/, { timeout: 20_000 });
}

export function toolbarButton(page: Page, name: string): Locator {
  return page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name, exact: true });
}

/** Heading 1 may be a toggle button or an option in the "Text style" select. */
export async function applyHeading1(page: Page) {
  const button = page.getByRole("button", { name: "Heading 1", exact: true });
  if (await button.count()) {
    await button.first().click();
  } else {
    await page.getByRole("combobox", { name: "Text style" }).click();
    await page.getByRole("option", { name: "Heading 1" }).click();
  }
}

/** Best-effort cleanup of documents a test created, via Alice's session and the publishable key. */
export async function deleteOwnedDocuments(user: DemoUser, titles: string[]) {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || titles.length === 0) return;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email: EMAILS[user], password: PASSWORDS[user] });
  if (error) return;
  const { data } = await client.from("documents").select("id").in("title", titles);
  for (const doc of data ?? []) {
    await client.rpc("delete_document", { p_document_id: doc.id });
  }
  await client.auth.signOut({ scope: "local" });
}
