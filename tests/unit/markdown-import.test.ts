import { describe, expect, it } from "vitest";
import { markdownToDoc } from "@/features/imports/markdown-import";
import { parseImportFile } from "@/features/imports/parse-import";
import { normalizeContent } from "@/features/documents/content-schema";
import type { JSONContent } from "@/features/documents/types";

const enc = (s: string) => new TextEncoder().encode(s);
const t = (text: string, marks?: string[]) => ({ type: "text", text, ...(marks ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content: JSONContent[]) => ({ type: "paragraph", content });

describe("markdownToDoc", () => {
  it("converts headings, clamping deeper levels to 3", () => {
    expect(markdownToDoc("# One\n## Two\n### Three\n#### Four").content).toEqual([
      { type: "heading", attrs: { level: 1 }, content: [t("One")] },
      { type: "heading", attrs: { level: 2 }, content: [t("Two")] },
      { type: "heading", attrs: { level: 3 }, content: [t("Three")] },
      { type: "heading", attrs: { level: 3 }, content: [t("Four")] },
    ]);
  });

  it("converts bold, italic and inline code", () => {
    expect(markdownToDoc("a **b** __c__ *d* _e_ `f`").content).toEqual([
      p(t("a "), t("b", ["bold"]), t(" "), t("c", ["bold"]), t(" "), t("d", ["italic"]), t(" "), t("e", ["italic"]), t(" "), t("f", ["code"])),
    ]);
  });

  it("keeps snake_case words literal", () => {
    expect(markdownToDoc("my_var_name").content).toEqual([p(t("my_var_name"))]);
  });

  it("joins paragraph lines with hard breaks and splits paragraphs on blank lines", () => {
    expect(markdownToDoc("one\ntwo\n\nthree").content).toEqual([
      p(t("one"), { type: "hardBreak" }, t("two")),
      p(t("three")),
    ]);
  });

  it("converts bullet lists with any marker and one nesting level", () => {
    expect(markdownToDoc("- a\n* b\n  + c").content).toEqual([
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [p(t("a"))] },
          {
            type: "listItem",
            content: [p(t("b")), { type: "bulletList", content: [{ type: "listItem", content: [p(t("c"))] }] }],
          },
        ],
      },
    ]);
  });

  it("converts numbered lists and keeps the start number", () => {
    expect(markdownToDoc("3. x\n4. y").content).toEqual([
      {
        type: "orderedList",
        attrs: { start: 3 },
        content: [
          { type: "listItem", content: [p(t("x"))] },
          { type: "listItem", content: [p(t("y"))] },
        ],
      },
    ]);
  });

  it("converts blockquotes, fenced code and horizontal rules", () => {
    expect(markdownToDoc("> quoted\n\n```js\nconst a = 1;\n\n**not bold**\n```\n\n---").content).toEqual([
      { type: "blockquote", content: [p(t("quoted"))] },
      { type: "codeBlock", attrs: { language: "js" }, content: [t("const a = 1;\n\n**not bold**")] },
      { type: "horizontalRule" },
    ]);
  });

  it("keeps raw HTML as literal text", () => {
    const html = '<script>alert(1)</script><img src=x onerror="alert(2)">';
    expect(markdownToDoc(html).content).toEqual([p(t(html))]);
  });

  it("keeps an unclosed fence as code to the end and never parses its contents", () => {
    expect(markdownToDoc("```\n# x").content).toEqual([
      { type: "codeBlock", attrs: { language: null }, content: [t("# x")] },
    ]);
  });

  it("leaves unmatched delimiters literal", () => {
    expect(markdownToDoc("2 * 3 and **open").content).toEqual([p(t("2 * 3 and **open"))]);
  });

  it("honors backslash escapes", () => {
    expect(markdownToDoc("\\*not italic\\*").content).toEqual([p(t("*not italic*"))]);
    expect(markdownToDoc("\\# not heading").content).toEqual([p(t("# not heading"))]);
  });

  it("keeps link syntax as literal text", () => {
    expect(markdownToDoc("[x](javascript:alert(1))").content).toEqual([p(t("[x](javascript:alert(1))"))]);
  });

  it("converts ~~strikethrough~~", () => {
    expect(markdownToDoc("a ~~gone~~ b").content).toEqual([p(t("a "), t("gone", ["strike"]), t(" b"))]);
    expect(markdownToDoc("~~open and ~ single").content).toEqual([p(t("~~open and ~ single"))]);
  });

  it("converts safe [text](url) links with nested marks", () => {
    const link = (href: string) => ({ type: "link", attrs: { href } });
    expect(markdownToDoc("see [the **site**](https://example.com/a?b=1) now").content).toEqual([
      p(
        t("see "),
        { type: "text", text: "the ", marks: [link("https://example.com/a?b=1")] },
        { type: "text", text: "site", marks: [link("https://example.com/a?b=1"), { type: "bold" }] },
        t(" now"),
      ),
    ]);
    expect(markdownToDoc("[mail](mailto:a@example.com)").content).toEqual([
      p({ type: "text", text: "mail", marks: [link("mailto:a@example.com")] }),
    ]);
  });

  it.each(["[x](javascript:alert(1))", "[x](data:text/html,hi)", "[x](/relative)", "[x](ftp://example.com)", "![img](https://example.com/a.png)"])(
    "keeps unsafe or unsupported link %s literal",
    (md) => {
      expect(JSON.stringify(markdownToDoc(md))).not.toContain('"link"');
      expect(markdownToDoc(md).content).toEqual([p(t(md))]);
    },
  );

  it("keeps pipe tables as literal text lines", () => {
    const md = "| a | b |\n|---|---|\n| 1 | 2 |";
    expect(markdownToDoc(md).content).toEqual([
      p(t("| a | b |"), { type: "hardBreak" }, t("|---|---|"), { type: "hardBreak" }, t("| 1 | 2 |")),
    ]);
  });

  it("produces schema-valid content with links and strike", () => {
    expect(normalizeContent(markdownToDoc("~~s~~ [l](https://example.com) **[b](http://x.org)**")).ok).toBe(true);
  });

  it("produces content accepted by the server schema", () => {
    const md = "# T\n\nHello **b** *i* `c`\nnext\n\n- a\n  - b\n\n2. n\n\n> q\n\n```\ncode\n```\n\n***\n";
    expect(normalizeContent(markdownToDoc(md)).ok).toBe(true);
  });

  it("returns a single empty paragraph for empty input", () => {
    expect(markdownToDoc("").content).toEqual([{ type: "paragraph" }]);
  });
});

describe("parseImportFile", () => {
  it.each(["notes.md", "notes.markdown", "NOTES.MD"])("accepts %s as Markdown", (name) => {
    const r = parseImportFile(name, enc("# Hi"));
    if (!r.ok) throw new Error(r.error);
    expect(r.content.content?.[0].type).toBe("heading");
    expect(r.title).toBe(name.replace(/\.(md|markdown)$/i, ""));
  });

  it("imports .txt without interpreting Markdown", () => {
    const r = parseImportFile("a.txt", enc("# not a heading"));
    if (!r.ok) throw new Error(r.error);
    expect(r.content.content).toEqual([p(t("# not a heading"))]);
  });

  it.each(["report.docx", "page.html", "md", "notes.md.exe"])("rejects %s", (name) => {
    expect(parseImportFile(name, enc("hello"))).toEqual({
      ok: false,
      error: "Only .txt, .md, .markdown and .docx files are supported.",
    });
  });

  it("rejects invalid UTF-8 and empty Markdown files", () => {
    expect(parseImportFile("a.md", new Uint8Array([0xff, 0xfe]))).toMatchObject({ ok: false });
    expect(parseImportFile("a.md", new Uint8Array())).toMatchObject({ ok: false });
    expect(parseImportFile("a.md", enc(" \n\n"))).toMatchObject({ ok: false });
  });

  it("strips BOM and normalizes CRLF in Markdown", () => {
    const r = parseImportFile("a.md", new Uint8Array([0xef, 0xbb, 0xbf, ...enc("# H\r\n\r\ntext")]));
    if (!r.ok) throw new Error(r.error);
    expect(r.content.content).toEqual([
      { type: "heading", attrs: { level: 1 }, content: [t("H")] },
      p(t("text")),
    ]);
  });

  it("rejects Markdown larger than 512 KB", () => {
    expect(parseImportFile("big.md", new Uint8Array(512 * 1024 + 1).fill(0x61))).toMatchObject({ ok: false });
  });
});

describe("markdownToDoc performance and limits", () => {
  it.each([
    ["unmatched asterisks", "*a ".repeat(170_000)],
    ["unmatched underscores", "_a ".repeat(170_000)],
    ["alternating delimiters", "*_".repeat(100_000) + "x" + "_*".repeat(100_000)],
    ["many backticks", "`a ".repeat(170_000)],
  ])("parses 512 KB of %s quickly", (_name, input) => {
    const started = performance.now();
    markdownToDoc(input);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("rejects Markdown whose document would exceed the content limit", () => {
    expect(parseImportFile("list.md", enc("- a\n".repeat(120_000)))).toEqual({
      ok: false,
      error: "The file has too many lines to import. Split it into smaller files.",
    });
  });
});

describe("markdown links on adversarial input", () => {
  it("stays fast with many unmatched brackets on one line", () => {
    const started = performance.now();
    markdownToDoc("[".repeat(200_000) + "](" + "x".repeat(10) + "]".repeat(1000));
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
