import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  EMAILS,
  applyHeading1,
  deleteOwnedDocuments,
  editorContent,
  escapeRegExp,
  expect,
  signIn,
  signOut,
  test,
  toolbarButton,
  waitForSaved,
} from "./helpers";

const runId = Date.now();
const createdTitles: string[] = [];

test.afterAll(async () => {
  await deleteOwnedDocuments("Alice", createdTitles);
});

test("reviewer journey: create, format, persist, share, collaborate, deny outsider", async ({ page }) => {
  const title = `[e2e] Journey ${runId}`;
  createdTitles.push(title);

  // --- Alice creates and formats a document -------------------------------
  await signIn(page, "Alice");
  await page.getByRole("button", { name: "New document" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
  const docUrl = page.url();

  const titleBox = page.getByRole("textbox", { name: "Document title" });
  await titleBox.fill(title);
  await titleBox.press("Enter");
  await expect(titleBox).toHaveValue(title);

  const editor = editorContent(page);
  await editor.click();

  await page.keyboard.type("Launch heading");
  await applyHeading1(page);
  await editor.press("End");
  await page.keyboard.press("Enter");

  await toolbarButton(page, "Bold").click();
  await page.keyboard.type("bold words");
  await toolbarButton(page, "Bold").click();
  await page.keyboard.type(" ");
  await toolbarButton(page, "Italic").click();
  await page.keyboard.type("italic words");
  await toolbarButton(page, "Italic").click();
  await page.keyboard.type(" ");
  await toolbarButton(page, "Underline").click();
  await page.keyboard.type("underlined words");
  await toolbarButton(page, "Underline").click();
  await page.keyboard.press("Enter");

  await toolbarButton(page, "Bulleted list").click();
  await page.keyboard.type("First bullet");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // leave the list

  await toolbarButton(page, "Numbered list").click();
  await page.keyboard.type("First step");

  await waitForSaved(page);

  // --- Formatting persists across a reload --------------------------------
  await page.reload();
  await expect(titleBox).toHaveValue(title);
  await expect(editor.locator("h1")).toHaveText("Launch heading");
  await expect(editor.locator("strong")).toHaveText("bold words");
  await expect(editor.locator("em")).toHaveText("italic words");
  await expect(editor.locator("u")).toHaveText("underlined words");
  await expect(editor.locator("ul > li")).toHaveText("First bullet");
  await expect(editor.locator("ol > li")).toHaveText("First step");

  // --- Alice shares with Bob ----------------------------------------------
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share document" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox").fill(EMAILS.Bob);
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByText(EMAILS.Bob)).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  await signOut(page);

  // --- Bob finds it under "Shared with me" and edits ----------------------
  await signIn(page, "Bob");
  await page.getByRole("link", { name: "Shared with me" }).click();
  await expect(page).toHaveURL(/view=shared/);
  await page.getByRole("link", { name: new RegExp(escapeRegExp(title)) }).click();
  await expect(page).toHaveURL(docUrl);

  // Collaborators cannot rename.
  await expect(page.getByRole("textbox", { name: "Document title" })).toHaveCount(0);

  const bobLine = `Bob was here ${runId}`;
  await editor.locator("ol > li").last().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // leave the list
  await page.keyboard.type(bobLine);
  await waitForSaved(page);
  await page.reload();
  await expect(editor).toContainText(bobLine);
  await expect(editor.locator("strong")).toHaveText("bold words");

  await signOut(page);

  // --- Charlie has no access, even with the direct URL --------------------
  await signIn(page, "Charlie");
  await page.goto(docUrl);
  await expect(page.locator("main").getByText(/Document unavailable|not found|don.t have access/i).first()).toBeVisible();
  await expect(editorContent(page)).toHaveCount(0);
  await expect(page.getByText(bobLine)).toHaveCount(0);
  await signOut(page);
});

test.describe("import .txt", () => {
  test("valid .txt file opens a new document with its text", async ({ page }) => {
    const dir = mkdtempSync(join(tmpdir(), "folio-e2e-"));
    const base = `e2e_import_${runId}`;
    const file = join(dir, `${base}.txt`);
    writeFileSync(file, `Imported first line\nImported second line\n\nImported paragraph two <b>not bold</b>\n`, "utf8");
    createdTitles.push(base.replace(/_+/g, " "));

    await signIn(page, "Alice");
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);

    const editor = editorContent(page);
    await expect(editor).toContainText("Imported first line");
    await expect(editor).toContainText("Imported second line");
    await expect(editor).toContainText("Imported paragraph two <b>not bold</b>");
    await expect(editor.locator("b, strong")).toHaveCount(0);
  });

  test("an unsupported file type (.html) is rejected with an error", async ({ page }) => {
    const dir = mkdtempSync(join(tmpdir(), "folio-e2e-"));
    const file = join(dir, "notes.html");
    writeFileSync(file, "<h1>Not allowed</h1>\n", "utf8");

    await signIn(page, "Alice");
    const before = page.url();
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page.getByText("Only .txt, .md, .markdown and .docx files are supported.")).toBeVisible();
    expect(page.url()).toBe(before);
  });

  test("an empty .txt file is rejected with an error", async ({ page }) => {
    const dir = mkdtempSync(join(tmpdir(), "folio-e2e-"));
    const file = join(dir, "empty.txt");
    writeFileSync(file, "", "utf8");

    await signIn(page, "Alice");
    const before = page.url();
    await page.locator('input[type="file"]').first().setInputFiles(file);
    await expect(page.getByText("The file is empty.")).toBeVisible();
    expect(page.url()).toBe(before);
  });
});
