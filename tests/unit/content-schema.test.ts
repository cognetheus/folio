import { describe, expect, it } from "vitest";
import { normalizeContent } from "@/features/documents/content-schema";

const text = (t: string, marks?: { type: string }[]) => ({ type: "text", text: t, ...(marks ? { marks } : {}) });
const p = (...content: unknown[]) => ({ type: "paragraph", content });

describe("normalizeContent (editor schema)", () => {
  it.each([
    ["empty paragraph", { type: "doc", content: [{ type: "paragraph" }] }],
    ["marks", { type: "doc", content: [p(text("b", [{ type: "bold" }]), text("iu", [{ type: "italic" }, { type: "underline" }]))] }],
    ["headings", { type: "doc", content: [1, 2, 3].map((level) => ({ type: "heading", attrs: { level }, content: [text("H")] })) }],
    ["lists", { type: "doc", content: [
      { type: "bulletList", content: [{ type: "listItem", content: [p(text("a"))] }] },
      { type: "orderedList", attrs: { start: 1, type: null }, content: [{ type: "listItem", content: [p(text("b"))] }] },
    ] }],
    ["hard break", { type: "doc", content: [p(text("a"), { type: "hardBreak" }, text("b"))] }],
  ])("accepts %s", (_name, doc) => {
    const result = normalizeContent(doc);
    if (!result.ok) throw new Error("rejected valid content");
    expect(result.content.type).toBe("doc");
    // Must be plain objects so React can pass the content to Client Components.
    const proto = (o: unknown): unknown => Object.getPrototypeOf(o);
    JSON.stringify(result.content, (_k, v) => {
      if (v && typeof v === "object" && !Array.isArray(v)) expect(proto(v)).toBe(Object.prototype);
      return v;
    });
  });

  it("rejects unknown node types", () => {
    expect(normalizeContent({ type: "doc", content: [{ type: "iframe" }] }).ok).toBe(false);
  });

  it("rejects link marks (links are disabled)", () => {
    const doc = { type: "doc", content: [p({ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] })] };
    expect(normalizeContent(doc).ok).toBe(false);
  });

  it("rejects non-doc roots and junk", () => {
    expect(normalizeContent({ type: "paragraph" }).ok).toBe(false);
    expect(normalizeContent({ type: "doc", content: [1, "x", null] }).ok).toBe(false);
  });
});
