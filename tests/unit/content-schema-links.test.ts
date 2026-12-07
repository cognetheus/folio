import { describe, expect, it } from "vitest";
import { normalizeContent } from "@/features/documents/content-schema";
import { isSafeLinkHref } from "@/features/editor/extensions";

const linkDoc = (href: unknown) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href } }] }] }],
});

describe("links", () => {
  it.each(["https://example.com", "http://example.com/a?b=c", "mailto:a@example.com", "HTTPS://EXAMPLE.COM"])(
    "accepts %s",
    (href) => {
      expect(isSafeLinkHref(href)).toBe(true);
      const result = normalizeContent(linkDoc(href));
      if (!result.ok) throw new Error("rejected safe link");
      const mark = result.content.content?.[0].content?.[0].marks?.[0];
      expect(mark?.type).toBe("link");
      expect(mark?.attrs?.href).toBe(href);
    },
  );

  it.each([
    "javascript:alert(1)",
    " javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "/relative",
    "https://exa mple.com",
    "https://example.com/\u0000",
    "",
    `https://${"a".repeat(2050)}.com`,
  ])("rejects %j", (href) => {
    expect(isSafeLinkHref(href)).toBe(false);
    // Unsafe links are stripped (text kept) so pasted content can't block autosave.
    const result = normalizeContent(linkDoc(href));
    if (!result.ok) throw new Error("expected sanitised content");
    expect(result.content.content?.[0].content?.[0]).toEqual({ type: "text", text: "x" });
  });

  it("strips a non-string href", () => {
    const result = normalizeContent(linkDoc(42));
    if (!result.ok) throw new Error("expected sanitised content");
    expect(result.content.content?.[0].content?.[0]).toEqual({ type: "text", text: "x" });
  });
});
