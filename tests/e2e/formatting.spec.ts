import { deleteOwnedDocuments, editorContent, expect, signIn, test, waitForSaved } from "./helpers";

const title = `[e2e] Formatting ${Date.now()}`;
test.afterAll(async () => { await deleteOwnedDocuments("Alice", [title]); });

test("formatting toolbar", async ({ page }) => {
  await signIn(page, "Alice");
  await page.getByRole("button", { name: "New document" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
  const titleBox = page.getByRole("textbox", { name: "Document title" });
  await titleBox.fill(title); await titleBox.press("Enter");
  const editor = editorContent(page);
  await editor.click();
  await page.keyboard.type("Hello formatted world");
  await page.keyboard.press("ControlOrMeta+a");
  const tb = page.getByRole("toolbar", { name: "Formatting" });
  await tb.getByRole("combobox", { name: "Font", exact: true }).selectOption({ label: "Georgia" });
  await tb.getByRole("combobox", { name: "Font size" }).selectOption({ label: "24" });
  await tb.getByRole("button", { name: "Text color" }).click();
  await page.getByRole("button", { name: "Blue" }).click();
  await tb.getByRole("button", { name: "Highlight color" }).click();
  await page.getByRole("button", { name: "Yellow" }).click();
  await tb.getByRole("button", { name: "Align center" }).click();
  await tb.getByRole("button", { name: "Strikethrough" }).click();
  await expect(tb.getByRole("combobox", { name: "Font", exact: true })).toHaveValue("Georgia, serif");
  await expect(tb.getByRole("combobox", { name: "Font size" })).toHaveValue("24px");
  await expect(tb.getByRole("button", { name: "Align center" })).toHaveAttribute("aria-pressed", "true");
  // Link with Ctrl+K on selection
  await editor.click(); await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog", { name: "Insert link" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Link", { exact: true }).fill("javascript:alert(1)");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog.getByRole("alert")).toContainText("http");
  await dialog.getByLabel("Link", { exact: true }).fill("example.com");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  await expect(editor.locator("a")).toHaveAttribute("href", "https://example.com");
  // Escape returns focus to editor
  await tb.getByRole("button", { name: "Link" }).click();
  const edit = page.getByRole("dialog", { name: "Edit link" });
  await expect(edit.getByRole("link", { name: "Open link" })).toHaveAttribute("rel", "noopener noreferrer");
  await page.keyboard.press("Escape");
  await expect(edit).toBeHidden();
  await expect(editor).toBeFocused();
  // Empty-selection insert
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
  await page.keyboard.press("Enter");
  await tb.getByRole("button", { name: "Link" }).click();
  const ins = page.getByRole("dialog", { name: "Insert link" });
  await ins.getByLabel("Text to display").fill("Docs");
  await ins.getByLabel("Link", { exact: true }).fill("https://docs.example.com");
  await ins.getByRole("button", { name: "Apply" }).click();
  await expect(editor.getByRole("link", { name: "Docs" })).toHaveAttribute("href", "https://docs.example.com");
  await waitForSaved(page);
  await page.reload();
  await expect(editorContent(page).locator("mark[data-color='#fef08a']")).toBeVisible();
  await expect(editorContent(page).locator("span[style*='Georgia']").first()).toBeVisible();
  await expect(editorContent(page).locator("p[style*='text-align: center']").first()).toBeVisible();
  await expect(editorContent(page).locator("s").first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  const overflow = await page.getByRole("toolbar", { name: "Formatting" }).evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: test.info().outputPath("toolbar-mobile.png") });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: test.info().outputPath("toolbar-desktop.png") });
});
