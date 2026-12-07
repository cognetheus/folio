import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import type { Page } from "@playwright/test";
import { deleteOwnedDocuments, editorContent, expect, signIn, test } from "./helpers";

const runId = Date.now();
const createdTitles: string[] = [];
const fixtures = join(__dirname, "..", "fixtures", "imports");

test.afterAll(async () => {
  await deleteOwnedDocuments("Alice", createdTitles);
});

async function importSample(page: Page): Promise<string> {
  const base = `e2e_export_${runId}`;
  const title = base.replace(/_+/g, " ");
  createdTitles.push(title);
  const file = join(mkdtempSync(join(tmpdir(), "folio-export-")), `${base}.md`);
  copyFileSync(join(fixtures, "sample.md"), file);
  await signIn(page, "Alice");
  await page.locator('input[type="file"]').first().setInputFiles(file);
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/, { timeout: 20_000 });
  await expect(editorContent(page).locator("h1")).toHaveText("Markdown sample");
  return title;
}

async function exportAs(page: Page, item: string) {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByText("Download as")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await menu.getByRole("menuitem", { name: item }).click();
  return downloadPromise;
}

test.describe("Export formats", () => {
  test("menu lists every format and closes with Escape", async ({ page }) => {
    await importSample(page);
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const items = page.getByRole("menu").getByRole("menuitem");
    await expect(items).toHaveText(["Plain text (.txt)", "Markdown (.md)", "Microsoft Word (.docx)", "PDF (print / save as PDF)"]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(page.getByRole("button", { name: "Export", exact: true })).toBeFocused();
  });

  test("downloads .txt, .md and .docx with the document content", async ({ page }) => {
    const title = await importSample(page);

    const txt = await exportAs(page, "Plain text (.txt)");
    expect(txt.suggestedFilename()).toBe(`${title}.txt`);
    const txtBody = readFileSync(await txt.path(), "utf8");
    expect(txtBody).toContain("Markdown sample");
    expect(txtBody).not.toContain("**");
    await expect(page.getByText(`Exported ${title}.txt`).first()).toBeVisible();

    const md = await exportAs(page, "Markdown (.md)");
    expect(md.suggestedFilename()).toBe(`${title}.md`);
    const mdBody = readFileSync(await md.path(), "utf8");
    expect(mdBody).toContain("# Markdown sample");
    expect(mdBody).toContain("**bold**");
    expect(mdBody).toContain("[safe link](https://example.com)");

    const docx = await exportAs(page, "Microsoft Word (.docx)");
    expect(docx.suggestedFilename()).toBe(`${title}.docx`);
    const zip = await JSZip.loadAsync(readFileSync(await docx.path()));
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("Markdown sample");
    expect(xml).toContain('w:val="Heading1"');
    expect(xml).toContain("<w:b/>");
    expect(xml).toMatch(/<w:pgSz w:w="11906" w:h="16838"/);
  });

  test("PDF writes only the document into a print iframe and calls print()", async ({ page }) => {
    // Stub print() on the print iframe's window synchronously when it is attached, recording the HTML it
    // would print, so no real print dialog opens.
    await page.addInitScript(() => {
      const store: string[] = [];
      (window as unknown as { __printed: string[] }).__printed = store;
      const append = Node.prototype.appendChild;
      Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
        const result = append.call(this, node) as T;
        if (node instanceof HTMLIFrameElement && "folioPrint" in node.dataset && node.contentWindow) {
          const win = node.contentWindow;
          win.print = () => store.push(win.document.documentElement.outerHTML);
        }
        return result;
      };
    });
    await importSample(page);

    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "PDF (print / save as PDF)" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: string[] }).__printed.length)).toBe(1);
    const html = await page.evaluate(() => (window as unknown as { __printed: string[] }).__printed[0]);
    expect(html).toContain("Markdown sample");
    expect(html).toContain("size: 210mm 297mm");
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/Sign out|New document/);
  });
});
