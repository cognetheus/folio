import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { toDocx } from "@/features/exports/docx";
import { DEFAULT_PAGE_SETTINGS } from "@/features/documents/page-settings";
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
    { type: "heading", attrs: { level: 1 }, content: [t("Quarterly report")] },
    { type: "paragraph", attrs: { textAlign: "center" }, content: [t("bold", ["bold"]), t(" it", ["italic"]), t(" un", ["underline"]), t(" st", ["strike"])] },
    p(t("styled", [{ type: "textStyle", attrs: { fontFamily: "Georgia, serif", fontSize: "20px", color: "#b91c1c" } }, { type: "highlight", attrs: { color: "#fef08a" } }])),
    p(t("one"), { type: "hardBreak" }, t("two")),
    p(t("site", [{ type: "link", attrs: { href: "https://example.com/x" } }])),
    { type: "bulletList", content: [{ type: "listItem", content: [p(t("outer")), { type: "bulletList", content: [{ type: "listItem", content: [p(t("inner"))] }] }] }] },
    { type: "orderedList", attrs: { start: 1 }, content: [{ type: "listItem", content: [p(t("first"))] }] },
    { type: "blockquote", content: [p(t("quoted"))] },
    { type: "codeBlock", content: [t("let a = 1;")] },
    { type: "horizontalRule" },
  ],
};

async function documentXml(blob: Blob) {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  return {
    xml: (await zip.file("word/document.xml")?.async("string")) ?? "",
    rels: (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "",
    numbering: (await zip.file("word/numbering.xml")?.async("string")) ?? "",
  };
}

describe("toDocx", () => {
  it("writes text, marks, links, lists and styles into word/document.xml", async () => {
    const { xml, rels, numbering } = await documentXml(await toDocx(doc, { title: "Report", pageSettings: DEFAULT_PAGE_SETTINGS }));
    for (const text of ["Quarterly report", "bold", "styled", "one", "two", "outer", "inner", "first", "quoted", "let a = 1;"]) {
      expect(xml).toContain(text);
    }
    expect(xml).toContain("<w:b/>");
    expect(xml).toContain("<w:i/>");
    expect(xml).toContain("<w:u ");
    expect(xml).toContain("<w:strike/>");
    expect(xml).toContain('w:val="Heading1"');
    expect(xml).toContain('w:val="center"');
    expect(xml).toContain('w:ascii="Georgia"');
    expect(xml).toContain('<w:sz w:val="30"/>');
    expect(xml.toLowerCase()).toContain('<w:color w:val="b91c1c"/>');
    expect(xml.toLowerCase()).toContain('w:fill="fef08a"');
    expect(xml).toContain("<w:hyperlink");
    expect(rels).toContain('Target="https://example.com/x"');
    expect(rels).toContain('TargetMode="External"');
    expect(xml).toContain("<w:numPr>");
    expect(xml).toContain('<w:ilvl w:val="1"/>');
    expect(numbering).toContain("bullet");
    expect(numbering).toContain("decimal");
    expect(xml).toContain('w:ascii="Courier New"');
    expect(xml).toContain("<w:br/>");
  });

  it("sets A4 portrait page size and margins in twips", async () => {
    const { xml } = await documentXml(await toDocx(doc, { title: "R", pageSettings: DEFAULT_PAGE_SETTINGS }));
    expect(xml).toMatch(/<w:pgSz w:w="11906" w:h="16838"/);
    expect(xml).toMatch(/w:top="1440"/);
  });

  it("swaps the page size for landscape", async () => {
    const { xml } = await documentXml(
      await toDocx(doc, { title: "R", pageSettings: { ...DEFAULT_PAGE_SETTINGS, orientation: "landscape" } }),
    );
    expect(xml).toMatch(/<w:pgSz w:w="16838" w:h="11906"/);
    expect(xml).toContain('w:orient="landscape"');
  });

  it("swaps Letter for landscape with explicit dimensions and orient", async () => {
    const { xml } = await documentXml(
      await toDocx(doc, { title: "R", pageSettings: { ...DEFAULT_PAGE_SETTINGS, size: "Letter", orientation: "landscape" } }),
    );
    expect(xml).toMatch(/<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/);
  });

  it("adds page borders only when a border style is set", async () => {
    const none = await documentXml(await toDocx(doc, { title: "R", pageSettings: DEFAULT_PAGE_SETTINGS }));
    expect(none.xml).not.toContain("<w:pgBorders");
    const solid = await documentXml(
      await toDocx(doc, { title: "R", pageSettings: { ...DEFAULT_PAGE_SETTINGS, border: { style: "dashed", width: 1, color: "#4f46e5", inset: 10 } } }),
    );
    expect(solid.xml).toContain("<w:pgBorders");
    expect(solid.xml).toContain('w:val="dashed"');
  });
});
