import { describe, expect, it } from "vitest";
import {
  FONT_FAMILY_VALUES,
  FONT_SIZE_VALUES,
  HIGHLIGHT_COLOR_VALUES,
  TEXT_ALIGN_VALUES,
  TEXT_COLOR_VALUES,
} from "@/features/editor/formatting/constants";
import {
  findFormattingViolation,
  isSafeHref,
  normalizeColorValue,
  normalizeFontFamily,
  normalizeFontSize,
  normalizeLinkInput,
  sanitizeFormatting,
} from "@/features/editor/formatting/validation";

describe("isSafeHref", () => {
  it.each(["https://example.com", "http://example.com/a?b=c#d", "mailto:a@example.com", "HTTPS://EXAMPLE.COM"])("accepts %s", (href) => {
    expect(isSafeHref(href)).toBe(true);
  });
  it.each([
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "file:///etc/passwd",
    "vbscript:msgbox(1)",
    "ftp://example.com",
    "/relative/path",
    "//evil.example.com",
    "example.com",
    "https://",
    "",
    "https://exa mple.com",
  ])("rejects %j", (href) => {
    expect(isSafeHref(href)).toBe(false);
  });
  it("rejects non-strings and overlong values", () => {
    expect(isSafeHref(null)).toBe(false);
    expect(isSafeHref(42)).toBe(false);
    expect(isSafeHref(`https://example.com/${"a".repeat(2100)}`)).toBe(false);
  });
});

describe("normalizeLinkInput", () => {
  it("keeps safe absolute URLs", () => {
    expect(normalizeLinkInput(" https://example.com/x ")).toEqual({ ok: true, href: "https://example.com/x" });
    expect(normalizeLinkInput("mailto:a@b.co")).toEqual({ ok: true, href: "mailto:a@b.co" });
  });
  it("prefixes https:// for domain-like input only", () => {
    expect(normalizeLinkInput("example.com")).toEqual({ ok: true, href: "https://example.com" });
    expect(normalizeLinkInput("www.example.co.uk/path?q=1")).toEqual({ ok: true, href: "https://www.example.co.uk/path?q=1" });
  });
  it.each(["", "   ", "javascript:alert(1)", "data:text/html,x", "/relative", "hello world", "notadomain", "file:///x", "//evil.com"])(
    "rejects %j",
    (input) => {
      expect(normalizeLinkInput(input).ok).toBe(false);
    },
  );
});

describe("value normalisers (used when parsing pasted HTML)", () => {
  it("maps font families to allowlisted stacks", () => {
    expect(normalizeFontFamily('"Times New Roman", serif')).toBe(FONT_FAMILY_VALUES.find((v) => v.includes("Times New Roman")));
    expect(normalizeFontFamily("georgia")).toBe(FONT_FAMILY_VALUES.find((v) => v.startsWith("Georgia")));
    expect(normalizeFontFamily("Comic Sans MS")).toBeNull();
    expect(normalizeFontFamily("url(x)")).toBeNull();
  });
  it("maps font sizes to allowlisted px values", () => {
    expect(normalizeFontSize("16px")).toBe("16px");
    expect(normalizeFontSize("12pt")).toBe("16px");
    expect(normalizeFontSize("13px")).toBeNull();
    expect(normalizeFontSize("2em")).toBeNull();
  });
  it("maps colours to palette hex values", () => {
    const [first] = TEXT_COLOR_VALUES;
    expect(normalizeColorValue(first.toUpperCase(), TEXT_COLOR_VALUES)).toBe(first);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(first.slice(i, i + 2), 16));
    expect(normalizeColorValue(`rgb(${r}, ${g}, ${b})`, TEXT_COLOR_VALUES)).toBe(first);
    expect(normalizeColorValue("#123456", TEXT_COLOR_VALUES)).toBeNull();
    expect(normalizeColorValue("red", TEXT_COLOR_VALUES)).toBeNull();
  });
});

const doc = (...content: unknown[]) => ({ type: "doc", content });
const p = (...content: unknown[]) => ({ type: "paragraph", content });
const t = (text: string, marks: unknown[]) => ({ type: "text", text, marks });

describe("findFormattingViolation", () => {
  it("accepts every allowlisted value", () => {
    const content = doc(
      ...TEXT_ALIGN_VALUES.map((textAlign) => ({ type: "paragraph", attrs: { textAlign }, content: [{ type: "text", text: "a" }] })),
      { type: "heading", attrs: { level: 1, textAlign: "center" }, content: [{ type: "text", text: "h" }] },
      p(
        ...FONT_FAMILY_VALUES.map((fontFamily) => t("f", [{ type: "textStyle", attrs: { fontFamily, fontSize: null, color: null } }])),
        ...FONT_SIZE_VALUES.map((fontSize) => t("s", [{ type: "textStyle", attrs: { fontSize } }])),
        ...TEXT_COLOR_VALUES.map((color) => t("c", [{ type: "textStyle", attrs: { color } }])),
        ...HIGHLIGHT_COLOR_VALUES.map((color) => t("h", [{ type: "highlight", attrs: { color } }])),
        t("plain highlight", [{ type: "highlight", attrs: { color: null } }]),
        t("l", [{ type: "link", attrs: { href: "https://example.com", target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null } }]),
        t("m", [{ type: "link", attrs: { href: "mailto:a@example.com" } }]),
        t("s", [{ type: "strike" }]),
      ),
    );
    expect(findFormattingViolation(content)).toBeNull();
  });

  it.each([
    ["javascript: link", p(t("x", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]))],
    ["data: link", p(t("x", [{ type: "link", attrs: { href: "data:text/html,<script>" } }]))],
    ["link without href", p(t("x", [{ type: "link", attrs: {} }]))],
    ["unknown font", p(t("x", [{ type: "textStyle", attrs: { fontFamily: "Comic Sans MS" } }]))],
    ["css injection font", p(t("x", [{ type: "textStyle", attrs: { fontFamily: "Arial; background:url(x)" } }]))],
    ["unknown size", p(t("x", [{ type: "textStyle", attrs: { fontSize: "13px" } }]))],
    ["numeric size", p(t("x", [{ type: "textStyle", attrs: { fontSize: 16 } }]))],
    ["off-palette colour", p(t("x", [{ type: "textStyle", attrs: { color: "#123456" } }]))],
    ["named colour", p(t("x", [{ type: "textStyle", attrs: { color: "red" } }]))],
    ["background colour attr", p(t("x", [{ type: "textStyle", attrs: { backgroundColor: "#fef08a" } }]))],
    ["off-palette highlight", p(t("x", [{ type: "highlight", attrs: { color: "#000000" } }]))],
    ["bad alignment", { type: "paragraph", attrs: { textAlign: "start" }, content: [{ type: "text", text: "a" }] }],
    ["alignment injection", { type: "heading", attrs: { level: 2, textAlign: "left; color:red" } }],
  ])("rejects %s", (_name, node) => {
    expect(findFormattingViolation(doc(node))).not.toBeNull();
  });
});

describe("sanitizeFormatting", () => {
  it("keeps allowed values untouched", () => {
    const input = doc(
      { type: "paragraph", attrs: { textAlign: "center" }, content: [
        t("a", [{ type: "textStyle", attrs: { fontFamily: "Georgia, serif", fontSize: "18px", color: "#b91c1c" } }]),
        t("b", [{ type: "highlight", attrs: { color: "#fef08a" } }, { type: "link", attrs: { href: "https://example.com", target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null } }]),
      ] },
    );
    expect(sanitizeFormatting(input)).toEqual(input);
  });

  it("strips unsafe links but keeps the text", () => {
    for (const href of ["javascript:alert(1)", "data:text/html,x", "file:///x", "/relative", 42]) {
      const out = sanitizeFormatting(doc(p(t("x", [{ type: "link", attrs: { href } }, { type: "bold" }])))) as ReturnType<typeof doc>;
      expect(out).toEqual(doc(p(t("x", [{ type: "bold" }]))));
    }
  });

  it("forces link target/rel to the allowed values and drops class", () => {
    const out = sanitizeFormatting(doc(p(t("x", [{ type: "link", attrs: { href: "https://e.com", target: "_self", rel: "opener", class: "x" } }]))));
    expect(out).toEqual(doc(p(t("x", [{ type: "link", attrs: { href: "https://e.com", target: "_blank", rel: "noopener noreferrer nofollow", class: null } }]))));
  });

  it("nulls off-list text style values and drops empty text style marks", () => {
    const out = sanitizeFormatting(doc(p(
      t("a", [{ type: "textStyle", attrs: { fontFamily: "Comic Sans MS", fontSize: "13px", color: "#123456", backgroundColor: "#fff" } }]),
      t("b", [{ type: "textStyle", attrs: { fontFamily: "'Courier New'", fontSize: "12pt", color: "RGB(185, 28, 28)" } }]),
    )));
    expect(out).toEqual(doc(p(
      { type: "text", text: "a" },
      t("b", [{ type: "textStyle", attrs: { fontFamily: "'Courier New', Courier, monospace", fontSize: "16px", color: "#b91c1c" } }]),
    )));
  });

  it("nulls off-palette highlight colours and bad alignment", () => {
    const out = sanitizeFormatting(doc(
      { type: "paragraph", attrs: { textAlign: "start" }, content: [t("x", [{ type: "highlight", attrs: { color: "#000000" } }])] },
      { type: "heading", attrs: { level: 1, textAlign: "CENTER; color:red" } },
    ));
    expect(out).toEqual(doc(
      { type: "paragraph", attrs: { textAlign: null }, content: [t("x", [{ type: "highlight", attrs: { color: null } }])] },
      { type: "heading", attrs: { level: 1, textAlign: null } },
    ));
    expect(findFormattingViolation(out)).toBeNull();
  });

  it("does not mutate its input", () => {
    const input = doc(p(t("x", [{ type: "link", attrs: { href: "javascript:x" } }])));
    const copy = JSON.parse(JSON.stringify(input));
    sanitizeFormatting(input);
    expect(input).toEqual(copy);
  });
});

describe("review fixes: database parity", () => {
  it("rejects C1 control characters in links, matching Postgres [[:cntrl:]]", () => {
    expect(isSafeHref("https://a.com/\u0085x")).toBe(false);
    expect(isSafeHref("https://a.com/\u009fx")).toBe(false);
    expect(isSafeHref("https://a.com/ok")).toBe(true);
  });

  it("normalises pasted ordered-list and code-block attributes the database would reject", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "orderedList", attrs: { start: 2026000000, type: "disc" }, content: [] },
        { type: "orderedList", attrs: { start: 3, type: "a" }, content: [] },
        { type: "codeBlock", attrs: { language: "bad lang!" }, content: [] },
      ],
    };
    const out = sanitizeFormatting(doc) as { content: { attrs: Record<string, unknown> }[] };
    expect(out.content[0].attrs).toEqual({ start: 1, type: null });
    expect(out.content[1].attrs).toEqual({ start: 3, type: "a" });
    expect(out.content[2].attrs).toEqual({ language: null });
  });
});
