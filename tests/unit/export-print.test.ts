import { describe, expect, it } from "vitest";
import { buildPrintHtml } from "@/features/exports/print";
import { DEFAULT_PAGE_SETTINGS } from "@/features/documents/page-settings";

describe("buildPrintHtml", () => {
  it("sets @page size and margins for A4 portrait", () => {
    const html = buildPrintHtml("<p>Hi</p>", { title: "Doc", pageSettings: DEFAULT_PAGE_SETTINGS });
    expect(html).toContain("size: 210mm 297mm");
    expect(html).toContain("margin: 25.4mm 25.4mm 25.4mm 25.4mm");
    expect(html).toContain("<p>Hi</p>");
  });

  it("uses Letter dimensions and swaps for landscape", () => {
    const html = buildPrintHtml("", { title: "Doc", pageSettings: { ...DEFAULT_PAGE_SETTINGS, size: "Letter", orientation: "landscape" } });
    expect(html).toContain("size: 279.4mm 215.9mm");
  });

  it("uses pageDimensions for A3 landscape without CSS rotation", () => {
    const html = buildPrintHtml("", { title: "Doc", pageSettings: { ...DEFAULT_PAGE_SETTINGS, size: "A3", orientation: "landscape" } });
    expect(html).toContain("size: 420mm 297mm;");
    expect(html).not.toMatch(/rotate|landscape/);
  });

  it("uses Letter portrait dimensions", () => {
    const html = buildPrintHtml("", { title: "Doc", pageSettings: { ...DEFAULT_PAGE_SETTINGS, size: "Letter" } });
    expect(html).toContain("size: 215.9mm 279.4mm;");
  });

  it("emits border and background CSS", () => {
    const html = buildPrintHtml("", {
      title: "Doc",
      pageSettings: { ...DEFAULT_PAGE_SETTINGS, backgroundColor: "#fffbeb", border: { style: "dotted", width: 2, color: "#b91c1c", inset: 10 } },
    });
    expect(html).toContain("2mm dotted #b91c1c");
    expect(html).toContain("#fffbeb");
    expect(buildPrintHtml("", { title: "Doc", pageSettings: DEFAULT_PAGE_SETTINGS })).not.toContain("dotted");
  });

  it("escapes the title and strips scripts and event handlers from the body", () => {
    const html = buildPrintHtml('<p onclick="x()">ok</p><script>alert(1)</script><img src=x onerror=alert(1)>', {
      title: "</title><script>bad()</script>",
      pageSettings: DEFAULT_PAGE_SETTINGS,
    });
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/onclick|onerror/i);
    expect(html).toContain("&lt;/title&gt;");
  });
});
