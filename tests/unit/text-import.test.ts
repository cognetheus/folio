import { describe, expect, it } from "vitest";
import { IMPORT_MAX_BYTES, parseTextImport } from "@/features/imports/text-import";
import type { JSONContent } from "@/features/documents/types";

const enc = (s: string) => new TextEncoder().encode(s);

function expectOk(result: ReturnType<typeof parseTextImport>) {
  if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
  return result;
}

function collectTypes(node: JSONContent, out: Set<string> = new Set()): Set<string> {
  if (node.type) out.add(node.type);
  for (const child of node.content ?? []) collectTypes(child, out);
  return out;
}

describe("parseTextImport", () => {
  it("converts blank-line separated blocks to paragraphs and single newlines to hard breaks", () => {
    const result = expectOk(parseTextImport("notes.txt", enc("Line one\nLine two\n\nSecond paragraph")));
    expect(result.content).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Line one" },
            { type: "hardBreak" },
            { type: "text", text: "Line two" },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "Second paragraph" }] },
      ],
    });
    expect(result.paragraphs).toBe(2);
  });

  it("derives the title from the file name, replacing underscores and dropping the extension", () => {
    expect(expectOk(parseTextImport("meeting_notes_q3.TXT", enc("hi"))).title).toBe("meeting notes q3");
  });

  it("falls back to a default title when the base name is empty", () => {
    expect(expectOk(parseTextImport(".txt", enc("hi"))).title).toBe("Imported document");
  });

  it("caps the title at 200 characters", () => {
    const long = "a".repeat(300) + ".txt";
    expect(expectOk(parseTextImport(long, enc("hi"))).title).toHaveLength(200);
  });

  it("normalizes CRLF and CR line endings", () => {
    const crlf = expectOk(parseTextImport("a.txt", enc("one\r\ntwo\r\n\r\nthree")));
    const lf = expectOk(parseTextImport("a.txt", enc("one\ntwo\n\nthree")));
    expect(crlf.content).toEqual(lf.content);
    const cr = expectOk(parseTextImport("a.txt", enc("one\rtwo")));
    expect(cr.content.content?.[0].content).toEqual([
      { type: "text", text: "one" },
      { type: "hardBreak" },
      { type: "text", text: "two" },
    ]);
  });

  it("strips a UTF-8 byte order mark", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...enc("Hello")]);
    const result = expectOk(parseTextImport("bom.txt", bytes));
    expect(result.content.content?.[0].content).toEqual([{ type: "text", text: "Hello" }]);
  });

  it("keeps non-ASCII UTF-8 text intact", () => {
    const result = expectOk(parseTextImport("u.txt", enc("Café — 日本語 🎉")));
    expect(result.content.content?.[0].content?.[0].text).toBe("Café — 日本語 🎉");
  });

  it("treats HTML-looking input as literal text and never produces HTML/mark nodes", () => {
    const html = '<script>alert(1)</script>\n<b>bold</b> <img src=x onerror="alert(2)">';
    const result = expectOk(parseTextImport("x.txt", enc(html)));
    const types = collectTypes(result.content);
    expect([...types].sort()).toEqual(["doc", "hardBreak", "paragraph", "text"]);
    const texts = result.content.content?.[0].content?.filter((n) => n.type === "text").map((n) => n.text);
    expect(texts).toEqual(["<script>alert(1)</script>", '<b>bold</b> <img src=x onerror="alert(2)">']);
    expect(JSON.stringify(result.content)).not.toContain('"marks"');
  });

  it("removes control characters other than tab and newline", () => {
    const result = expectOk(parseTextImport("c.txt", enc("a\u0000b\u0007c\td")));
    expect(result.content.content?.[0].content).toEqual([{ type: "text", text: "abc\td" }]);
  });

  it.each(["notes.md", "report.docx", "page.html", "txt", "notes.txt.exe"])("rejects %s", (name) => {
    const result = parseTextImport(name, enc("hello"));
    expect(result).toEqual({ ok: false, error: "Only .txt files are supported." });
  });

  it("rejects an empty file", () => {
    expect(parseTextImport("e.txt", new Uint8Array())).toEqual({ ok: false, error: "The file is empty." });
  });

  it("rejects a whitespace-only file", () => {
    expect(parseTextImport("w.txt", enc("  \n\r\n\t  \n"))).toEqual({
      ok: false,
      error: "The file contains no text.",
    });
  });

  it("rejects a BOM-only file as containing no text", () => {
    expect(parseTextImport("b.txt", new Uint8Array([0xef, 0xbb, 0xbf]))).toMatchObject({ ok: false });
  });

  it("accepts a file of exactly 512 KB", () => {
    expect(parseTextImport("max.txt", new Uint8Array(IMPORT_MAX_BYTES).fill(0x61)).ok).toBe(true);
  });

  it("rejects a file larger than 512 KB", () => {
    expect(IMPORT_MAX_BYTES).toBe(512 * 1024);
    expect(parseTextImport("big.txt", new Uint8Array(IMPORT_MAX_BYTES + 1).fill(0x61))).toEqual({
      ok: false,
      error: "The file is larger than the 512 KB import limit.",
    });
  });

  it("rejects invalid UTF-8 bytes", () => {
    expect(parseTextImport("bin.txt", new Uint8Array([0xff, 0xfe, 0xfd]))).toEqual({
      ok: false,
      error: "The file is not valid UTF-8 text.",
    });
  });

  it("rejects text with an invalid UTF-8 sequence in the middle", () => {
    const bytes = new Uint8Array([...enc("hello "), 0xc3, 0x28, ...enc(" world")]);
    expect(parseTextImport("mid.txt", bytes)).toMatchObject({ ok: false });
  });

  it("rejects a file under 512 KB whose document JSON would exceed the content limit", () => {
    const text = "a\n\n".repeat(Math.floor(IMPORT_MAX_BYTES / 3));
    expect(enc(text).byteLength).toBeLessThanOrEqual(IMPORT_MAX_BYTES);
    expect(parseTextImport("lines.txt", enc(text))).toEqual({
      ok: false,
      error: "The file has too many lines to import. Split it into smaller files.",
    });
  });

  it("never splits a surrogate pair when capping the title", () => {
    const name = `${"x".repeat(199)}😀😀.txt`;
    const { title } = expectOk(parseTextImport(name, enc("hi")));
    expect(Array.from(title)).toHaveLength(200);
    expect(title.endsWith("😀")).toBe(true);
    expect(title).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});
