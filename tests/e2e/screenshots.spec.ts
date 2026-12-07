import { mkdirSync } from "node:fs";
import { deleteOwnedDocuments, editorContent, expect, signIn, test, waitForSaved } from "./helpers";

/**
 * README screenshots. Opt-in only:
 *   E2E_SCREENSHOTS=1 npx playwright test --grep @screenshots
 * Writes full-page PNGs into ./screenshots.
 */
const OUT = "screenshots";
const title = `[e2e] Screenshot ${Date.now()}`;

test.afterAll(async () => {
  await deleteOwnedDocuments("Alice", [title]);
});

test("capture README screenshots", { tag: "@screenshots" }, async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in as Alice" })).toBeVisible();
  await page.screenshot({ path: `${OUT}/login.png`, fullPage: true });

  await signIn(page, "Alice");
  await page.screenshot({ path: `${OUT}/workspace.png`, fullPage: true });

  await page.getByRole("button", { name: "New document" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/documents\//);
  const titleBox = page.getByRole("textbox", { name: "Document title" });
  await titleBox.fill(title);
  await titleBox.press("Enter");
  await editorContent(page).click();
  await page.keyboard.type("Folio keeps your team's documents in one calm place.");
  await waitForSaved(page);
  await page.screenshot({ path: `${OUT}/editor.png`, fullPage: true });

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Share document" })).toBeVisible();
  await page.screenshot({ path: `${OUT}/share-dialog.png`, fullPage: true });
});
