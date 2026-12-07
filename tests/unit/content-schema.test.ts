import { describe, expect, it } from "vitest";
import { normalizeContent } from "@/features/documents/content-schema";

const text = (t: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) => ({ type: "text", text: t, ...(marks ? { marks } : {}) });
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

  it("never returns a javascript: link mark", () => {
    const doc = { type: "doc", content: [p({ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] })] };
    const result = normalizeContent(doc);
    expect(JSON.stringify(result)).not.toContain("javascript:");
  });

  it("accepts and round-trips rich formatting", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2, textAlign: "center" }, content: [text("Title")] },
        {
          type: "paragraph",
          attrs: { textAlign: "justify" },
          content: [
            { type: "text", text: "styled", marks: [{ type: "textStyle", attrs: { fontFamily: "Georgia, serif", fontSize: "18px", color: "#b91c1c" } }] },
            { type: "text", text: "marked", marks: [{ type: "highlight", attrs: { color: "#fef08a" } }, { type: "strike" }] },
            { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://example.com" } }] },
          ],
        },
      ],
    };
    const result = normalizeContent(doc);
    if (!result.ok) throw new Error("rejected valid formatting");
    const [heading, para] = result.content.content ?? [];
    // Mark order is fixed by the schema, not the input.
    expect(heading.attrs?.textAlign).toBe("center");
    expect(para.attrs?.textAlign).toBe("justify");
    expect(para.content?.[0].marks?.[0].attrs).toMatchObject({ fontFamily: "Georgia, serif", fontSize: "18px", color: "#b91c1c" });
    expect(para.content?.[1].marks?.map((m) => m.type).sort()).toEqual(["highlight", "strike"]);
    expect(para.content?.[2].marks?.[0].attrs).toMatchObject({ href: "https://example.com", rel: "noopener noreferrer nofollow", target: "_blank" });
    // Normalised output is stable.
    expect(normalizeContent(result.content)).toEqual(result);
  });

  const firstText = (doc: unknown) => {
    const result = normalizeContent(doc);
    if (!result.ok) throw new Error("expected sanitised content, got rejection");
    return { node: result.content.content?.[0].content?.[0], para: result.content.content?.[0] };
  };

  it.each([
    ["javascript: link", { type: "link", attrs: { href: "javascript:alert(1)" } }],
    ["data: link", { type: "link", attrs: { href: "data:text/html,<script>alert(1)</script>" } }],
    ["file: link", { type: "link", attrs: { href: "file:///etc/passwd" } }],
    ["relative link", { type: "link", attrs: { href: "/relative" } }],
  ])("strips an unsafe %s but keeps its text", (_name, mark) => {
    const { node } = firstText({ type: "doc", content: [p(text("x", [mark, { type: "bold" }]))] });
    expect(node?.text).toBe("x");
    expect(node?.marks).toEqual([{ type: "bold" }]);
  });

  it.each([
    ["font family", { fontFamily: "Comic Sans MS" }],
    ["font size", { fontSize: "99px" }],
    ["text colour", { color: "#123456" }],
    ["text colour injection", { color: "red; background: url(x)" }],
  ])("strips a disallowed %s (empty text style removed)", (_name, attrs) => {
    const { node } = firstText({ type: "doc", content: [p(text("x", [{ type: "textStyle", attrs }]))] });
    expect(node).toEqual({ type: "text", text: "x" });
  });

  it("keeps allowed text style values next to stripped ones", () => {
    const { node } = firstText({ type: "doc", content: [p(text("x", [{ type: "textStyle", attrs: { fontFamily: "Comic Sans MS", fontSize: "18px", color: "rgb(29, 78, 216)" } }]))] });
    expect(node?.marks).toEqual([{ type: "textStyle", attrs: { fontFamily: null, fontSize: "18px", color: "#1d4ed8" } }]);
  });

  it("strips off-palette highlight colours and forces safe link attributes", () => {
    const { node } = firstText({ type: "doc", content: [p(text("x", [
      { type: "highlight", attrs: { color: "#000000" } },
      { type: "link", attrs: { href: "https://example.com", target: "_self", rel: "opener", class: "x" } },
    ]))] });
    const byType = Object.fromEntries((node?.marks ?? []).map((m) => [m.type, m.attrs]));
    expect(byType.highlight).toEqual({ color: null });
    expect(byType.link).toMatchObject({ href: "https://example.com", target: "_blank", rel: "noopener noreferrer nofollow", class: null });
  });

  it("strips disallowed alignment", () => {
    const { para } = firstText({ type: "doc", content: [{ type: "paragraph", attrs: { textAlign: "start" } }] });
    expect(para?.attrs?.textAlign).toBeNull();
  });

  it("rejects non-doc roots and junk", () => {
    expect(normalizeContent({ type: "paragraph" }).ok).toBe(false);
    expect(normalizeContent({ type: "doc", content: [1, "x", null] }).ok).toBe(false);
  });
});
