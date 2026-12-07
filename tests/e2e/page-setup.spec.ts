import { deleteOwnedDocuments, editorContent, expect, signIn, test, waitForSaved } from "./helpers";

// Requires the lead's integration of PageSetupButton + PageCanvas in document-editor.tsx.
const title = `[e2e] Page setup ${Date.now()}`;
test.afterAll(async () => {
  await deleteOwnedDocuments("Alice", [title]);
});

test("page setup: landscape persists across reload without touching content", async ({ page }) => {
  await signIn(page, "Alice");
  await page.getByRole("button", { name: "New document" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
  const titleBox = page.getByRole("textbox", { name: "Document title" });
  await titleBox.fill(title);
  await titleBox.press("Enter");
  const editor = editorContent(page);
  await editor.click();
  await page.keyboard.type("Page setup content");
  await waitForSaved(page);

  const canvas = page.getByTestId("page-canvas");
  const portrait = await canvas.boundingBox();
  expect(portrait!.height).toBeGreaterThan(portrait!.width);

  // Cancel changes nothing.
  await page.getByRole("button", { name: "Page setup" }).click();
  const dialog = page.getByRole("dialog", { name: "Page setup" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("radiogroup", { name: "Orientation" }).getByRole("radio", { name: "Landscape" }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(canvas).toHaveAttribute("data-orientation", "portrait");

  // Inline validation blocks Apply.
  await page.getByRole("button", { name: "Page setup" }).click();
  await dialog.getByRole("spinbutton", { name: "Top (mm)" }).fill("200");
  await expect(dialog.getByText("Use 5 to 80 mm.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Apply" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Reset to defaults" }).click();

  const landscape = dialog.getByRole("radio", { name: "Landscape" });
  await landscape.click();
  await expect(landscape).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  await expect(canvas).toHaveAttribute("data-orientation", "landscape");
  await waitForSaved(page);

  await page.reload();
  await expect(canvas).toHaveAttribute("data-orientation", "landscape");
  // The page can re-render once after load (stale-version check), so read the size when it is stable.
  await expect
    .poll(async () => {
      const box = await canvas.boundingBox();
      return box ? box.width > box.height : null;
    })
    .toBe(true);
  await expect(editorContent(page)).toContainText("Page setup content");
});
