import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deleteOwnedDocuments, editorContent, expect, signIn, test, toolbarButton, waitForSaved } from "./helpers";

const runId = Date.now();
const createdTitles: string[] = [];

test.afterAll(async () => {
  await deleteOwnedDocuments("Alice", createdTitles);
});

function writeTemp(name: string, text: string): string {
  const dir = mkdtempSync(join(tmpdir(), "folio-files-"));
  const file = join(dir, name);
  writeFileSync(file, text, "utf8");
  return file;
}

test.describe("file import and export", () => {
  test("a file chosen immediately after page load is imported, not dropped", async ({ page }) => {
    const base = `e2e_early_${runId}`;
    createdTitles.push(base.replace(/_+/g, " "));
    const file = writeTemp(`${base}.md`, "# Early heading\n\nEarly body text\n");

    await signIn(page, "Alice");
    // Act as soon as the input exists in the server HTML, before hydration has finished.
    await page.goto("/", { waitUntil: "commit" });
    const input = page.locator('input[type="file"]').first();
    await input.waitFor({ state: "attached" });
    await input.setInputFiles(file);

    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
    await expect(editorContent(page).locator("h1")).toHaveText("Early heading");
    await expect(editorContent(page)).toContainText("Early body text");
  });

  test("the import button is keyboard reachable and enabled once ready", async ({ page }) => {
    await signIn(page, "Alice");
    const button = page.getByRole("button", { name: "Import file" }).filter({ visible: true }).first();
    await expect(button).toBeEnabled();
    await button.focus();
    await expect(button).toBeFocused();
  });

  test("a Markdown file becomes formatted content and raw HTML stays literal", async ({ page }) => {
    const base = `e2e_markdown_${runId}`;
    createdTitles.push(base.replace(/_+/g, " "));
    const file = writeTemp(
      `${base}.markdown`,
      "## Plan\n\nSome **bold** and *italic* text.\n\n- one\n- two\n\n3. three\n\n<script>alert(1)</script> <b>raw</b>\n",
    );

    await signIn(page, "Alice");
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);

    const editor = editorContent(page);
    await expect(editor.locator("h2")).toHaveText("Plan");
    await expect(editor.locator("strong")).toHaveText("bold");
    await expect(editor.locator("em")).toHaveText("italic");
    await expect(editor.locator("ul > li")).toHaveCount(2);
    await expect(editor.locator("ol")).toHaveAttribute("start", "3");
    await expect(editor).toContainText("<script>alert(1)</script> <b>raw</b>");
    await expect(editor.locator("script, b")).toHaveCount(0);
  });

  test("an unsupported file type is rejected with an error", async ({ page }) => {
    const file = writeTemp("page.html", "<p>hi</p>");
    await signIn(page, "Alice");
    const before = page.url();
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page.getByText("Only .txt, .md and .markdown files are supported.")).toBeVisible();
    expect(page.url()).toBe(before);
  });

  test("a document downloads as Markdown and as plain text", async ({ page }) => {
    const base = `e2e_export_${runId}`;
    const title = base.replace(/_+/g, " ");
    createdTitles.push(title);
    const file = writeTemp(`${base}.md`, "# Export me\n\nA **strong** point.\n");

    await signIn(page, "Alice");
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
    await expect(editorContent(page).locator("h1")).toHaveText("Export me");

    const exportButton = page.getByRole("button", { name: "Export" });
    await exportButton.click();
    const [markdown] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download as Markdown (.md)" }).click(),
    ]);
    expect(markdown.suggestedFilename()).toBe(`${title}.md`);
    expect(readFileSync(await markdown.path(), "utf8")).toBe("# Export me\n\nA **strong** point.\n");

    await exportButton.click();
    const [text] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download as plain text (.txt)" }).click(),
    ]);
    expect(text.suggestedFilename()).toBe(`${title}.txt`);
    expect(readFileSync(await text.path(), "utf8")).toBe("Export me\n\nA strong point.\n");
  });

  test("links are limited to safe addresses and persist", async ({ page }) => {
    const base = `e2e_links_${runId}`;
    createdTitles.push(base.replace(/_+/g, " "));
    const file = writeTemp(`${base}.md`, "Visit site\n");

    await signIn(page, "Alice");
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
    const editor = editorContent(page);
    await expect(editor).toContainText("Visit site");

    // Prompt answers are consumed in order; alerts are recorded and dismissed.
    const answers: string[] = [];
    const alerts: string[] = [];
    page.on("dialog", (dialog) => {
      if (dialog.type() === "prompt") void dialog.accept(answers.shift() ?? "");
      else {
        alerts.push(dialog.message());
        void dialog.accept();
      }
    });

    // An unsafe address is refused.
    await editor.getByText("Visit site").dblclick();
    answers.push("javascript:alert(1)");
    await toolbarButton(page, "Link").click();
    await expect.poll(() => alerts.length).toBe(1);
    await expect(editor.locator("a")).toHaveCount(0);

    // A safe address becomes a link that opens in a new tab without opener or referrer.
    await editor.getByText("Visit site").dblclick();
    answers.push("example.com");
    await toolbarButton(page, "Link").click();
    const link = editor.locator("a");
    await expect(link).toHaveAttribute("href", "https://example.com");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await waitForSaved(page);

    await page.reload();
    await expect(editorContent(page).locator("a")).toHaveAttribute("href", "https://example.com");
  });
});
