import { describe, expect, it } from "vitest";
import { exportFileName, toMarkdown, toPlainText } from "@/features/exports/serialize";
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
