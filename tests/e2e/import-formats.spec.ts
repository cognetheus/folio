import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deleteOwnedDocuments, editorContent, expect, signIn, test, waitForSaved } from "./helpers";

const runId = Date.now();
const createdTitles: string[] = [];
const fixtures = join(__dirname, "..", "fixtures", "imports");

test.afterAll(async () => {
  await deleteOwnedDocuments("Alice", createdTitles);
});

/** Copies a fixture under a unique name so the created document can be found and cleaned up. */
function fixtureAs(fixture: string, name: string): string {
  const file = join(mkdtempSync(join(tmpdir(), "folio-import-")), name);
  copyFileSync(join(fixtures, fixture), file);
  return file;
}

test.describe("Word and Markdown import", () => {
  test("a .docx file imports with formatting and stays editable", async ({ page }) => {
    const base = `e2e_docx_${runId}`;
    createdTitles.push(base.replace(/_+/g, " "));
    await signIn(page, "Alice");
    await expect(page.getByText("TXT, Markdown or Word (.docx)").first()).toBeVisible();
    await page.locator('input[type="file"]').first().setInputFiles(fixtureAs("sample.docx", `${base}.docx`));

    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/, { timeout: 20_000 });
    const editor = editorContent(page);
    await expect(editor.locator("h1")).toHaveText("Quarterly report");
    await expect(editor.locator("strong")).toHaveText("bold");
    await expect(editor.locator("em")).toHaveText("italic");
    await expect(editor.locator("u")).toHaveText("underlined");
    await expect(editor.locator("ul > li")).toHaveCount(2);
    await expect(editor.locator('a[href="https://example.com/"]')).toHaveText("the site");
    await expect(editor).toContainText("Name | Score");
    await expect(page.getByText(/Tables were converted to text/).first()).toBeVisible();

    await editor.locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Typed after import");
    await waitForSaved(page);
    await page.reload();
    await expect(editorContent(page)).toContainText("Typed after import");
    await expect(editorContent(page).locator("h1")).toHaveText("Quarterly report");
  });

  test("a corrupted .docx shows an in-app error and creates nothing", async ({ page }) => {
    await signIn(page, "Alice");
    const before = page.url();
    await page.locator('input[type="file"]').first().setInputFiles(fixtureAs("corrupted.docx", `e2e_corrupt_${runId}.docx`));
    await expect(page.getByText("This Word file is password-protected or corrupted.").first()).toBeVisible({ timeout: 20_000 });
    expect(page.url()).toBe(before);
  });

  test("a Markdown file keeps strikethrough and safe links", async ({ page }) => {
    const base = `e2e_mdfmt_${runId}`;
    createdTitles.push(base.replace(/_+/g, " "));
    await signIn(page, "Alice");
    await page.locator('input[type="file"]').first().setInputFiles(fixtureAs("sample.md", `${base}.md`));
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
    const editor = editorContent(page);
    await expect(editor.locator("s")).toHaveText("struck");
    await expect(editor.locator('a[href="https://example.com"]')).toHaveText("safe link");
  });
});
