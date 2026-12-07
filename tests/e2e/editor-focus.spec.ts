import { deleteOwnedDocuments, editorContent, expect, signIn, test, waitForSaved } from "./helpers";

const title = `[e2e] Editor focus ${Date.now()}`;
test.afterAll(async () => { await deleteOwnedDocuments("Alice", [title]); });

test("editor is focused on open and toolbar selects keep the selection", async ({ page }) => {
  await signIn(page, "Alice");
  await page.getByRole("button", { name: "New document" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
  const editor = editorContent(page);
  await expect(editor).toBeFocused();

  // Type without clicking the editor.
  await page.keyboard.type("Typed straight away");
  await expect(editor).toContainText("Typed straight away");
  await waitForSaved(page);

  // Pick a font from the custom select; the selection survives and focus returns to the editor.
  await page.keyboard.press("ControlOrMeta+a");
  const tb = page.getByRole("toolbar", { name: "Formatting" });
  await tb.getByRole("combobox", { name: "Font", exact: true }).click();
  await page.getByRole("option", { name: "Georgia" }).click();
  await expect(editor).toBeFocused();
  await expect(editor.locator('span[style*="Georgia"]')).toHaveText("Typed straight away");
  // The whole text is still selected; collapse to its end and keep writing.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type(" and more");
  await expect(editor).toContainText("Typed straight away and more");
  await waitForSaved(page);

  const titleBox = page.getByRole("textbox", { name: "Document title" });
  await titleBox.fill(title); await titleBox.press("Enter");
  await waitForSaved(page);

  await page.reload();
  await expect(editorContent(page)).toContainText("Typed straight away and more");
});
