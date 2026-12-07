import { describe, expect, it } from "vitest";
import { EXPORT_MIME_TYPES, exportFileName, toMarkdown, toPlainText } from "@/features/exports/serialize";
import type { JSONContent } from "@/features/documents/types";

const t = (text: string, marks?: (string | { type: string; attrs?: Record<string, unknown> })[]) => ({
  type: "text",
  text,
  ...(marks ? { marks: marks.map((m) => (typeof m === "string" ? { type: m } : m)) } : {}),
});
const p = (...content: JSONContent[]) => ({ type: "paragraph", content });

const doc: JSONContent = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [t("Title")] },
    p(t("a "), t("b", ["bold"]), t(" "), t("i", ["italic"]), t(" "), t("u", ["underline"]), t(" "), t("c", ["code"])),
    p(t("one"), { type: "hardBreak" }, t("two")),
    { type: "bulletList", content: [{ type: "listItem", content: [p(t("x")), { type: "bulletList", content: [{ type: "listItem", content: [p(t("y"))] }] }] }] },
    { type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [p(t("n"))] }, { type: "listItem", content: [p(t("m"))] }] },
    { type: "blockquote", content: [p(t("q"))] },
    { type: "codeBlock", attrs: { language: "js" }, content: [t("let a;\nlet b;")] },
    { type: "horizontalRule" },
    p(t("site", [{ type: "link", attrs: { href: "https://example.com" } }])),
  ],
};

describe("toMarkdown", () => {
  it("serializes every supported node and mark", () => {
    expect(toMarkdown(doc)).toBe(
      [
        "## Title",
        "a **b** *i* u `c`",
        "one  \ntwo",
        "- x\n  - y",
        "3. n\n4. m",
        "> q",
        "```js\nlet a;\nlet b;\n```",
        "---",
        "[site](https://example.com)",
      ].join("\n\n") + "\n",
    );
  });

  it("escapes Markdown control characters in text", () => {
    expect(toMarkdown({ type: "doc", content: [p(t("*not* # bold"))] })).toBe("\\*not\\* # bold\n");
    expect(toMarkdown({ type: "doc", content: [p(t("# hash"))] })).toBe("\\# hash\n");
  });

  it("handles an empty document", () => {
    expect(toMarkdown({ type: "doc", content: [{ type: "paragraph" }] })).toBe("\n");
  });
});

describe("toPlainText", () => {
  it("drops formatting but keeps structure", () => {
    expect(toPlainText(doc)).toBe(
      ["Title", "a b i u c", "one\ntwo", "- x\n  - y", "3. n\n4. m", "> q", "let a;\nlet b;", "---", "site (https://example.com)"].join("\n\n") + "\n",
    );
  });
});

describe("exportFileName", () => {
  it("sanitizes the title", () => {
    expect(exportFileName('Q3: plan/"draft"?', "md")).toBe("Q3 plan draft.md");
    expect(exportFileName("   ", "txt")).toBe("Untitled.txt");
    expect(exportFileName("..", "txt")).toBe("Untitled.txt");
    expect(exportFileName("日本語 🎉", "md")).toBe("日本語 🎉.md");
  });
});

describe("export formats", () => {
  it("names .docx files and maps each format to its MIME type", () => {
    expect(exportFileName("Report", "docx")).toBe("Report.docx");
    expect(EXPORT_MIME_TYPES).toEqual({
      txt: "text/plain",
      md: "text/markdown",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  });

  it("drops fonts, colours, highlight and alignment in Markdown but keeps the text", () => {
    const styled: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [t("red", [{ type: "textStyle", attrs: { color: "#b91c1c", fontFamily: "Georgia" } }, { type: "highlight", attrs: { color: "#fef08a" } }])],
        },
      ],
    };
    expect(toMarkdown(styled)).toBe("red\n");
  });
});
