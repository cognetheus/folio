import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deleteOwnedDocuments, editorContent, expect, signIn, signOut, test } from "./helpers";

/**
 * README screenshots of the real application. Opt-in only:
 *   E2E_SCREENSHOTS=1 E2E_BASE_URL=https://folio.cognetheus.dev npx playwright test --grep @screenshots
 * Writes PNGs into ./screenshots. Uses the seeded demo data; the imported
 * document it creates is deleted afterwards.
 */
const OUT = "screenshots";
const importTitle = "Team meeting notes";

test.afterAll(async () => {
  await deleteOwnedDocuments("Alice", [importTitle]);
});

test("capture README screenshots", { tag: "@screenshots" }, async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in as Alice" })).toBeVisible();
  await page.screenshot({ path: `${OUT}/login.png` });

  await signIn(page, "Alice");
  await page.screenshot({ path: `${OUT}/workspace.png` });

  // Rich-text editor on the seeded, formatted document.
  await page.getByRole("link", { name: "Q3 Launch Plan (shared with Bob)" }).click();
  await expect(editorContent(page).locator("h1")).toBeVisible();
  await page.screenshot({ path: `${OUT}/editor.png` });

  // Sharing dialog showing the owner and Bob as collaborator.
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share document" });
  await expect(dialog.getByText("bob@folio.example")).toBeVisible();
  await page.screenshot({ path: `${OUT}/share-dialog.png` });
  await dialog.getByRole("button", { name: "Close" }).click();

  // File import: a real .txt becomes a new document.
  const dir = mkdtempSync(join(tmpdir(), "folio-shot-"));
  const file = join(dir, `${importTitle}.txt`);
  writeFileSync(
    file,
    "Agenda\n\nReview the Q3 launch timeline.\nConfirm owners for each milestone.\n\nDecisions\n\nShip the beta to ten design partners.\n",
    "utf8",
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New document" }).filter({ visible: true }).first()).toBeVisible();
  await page.waitForLoadState("networkidle"); // let React hydrate the file input
  await page.locator('input[type="file"]').first().setInputFiles(file);
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
  await expect(editorContent(page)).toContainText("Review the Q3 launch timeline.");
  await page.screenshot({ path: `${OUT}/import.png` });

  // Bob's "Shared with me" view.
  await signOut(page);
  await signIn(page, "Bob");
  await page.getByRole("link", { name: "Shared with me" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/view=shared/);
  await expect(page.getByRole("heading", { level: 1, name: "Shared with me" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Q3 Launch Plan (shared with Bob)" })).toBeVisible();
  await page.screenshot({ path: `${OUT}/shared-with-me.png` });
  await signOut(page);
});
