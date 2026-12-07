import { describe, expect, it } from "vitest";
import {
  BORDER_COLORS,
  DEFAULT_PAGE_SETTINGS,
  MARGIN_PRESETS,
  PAGE_BACKGROUNDS,
  PAGE_SIZE_KEYS,
  normalizePageSettings,
  pageDimensions,
  pageSettingsSchema,
  type PageSettings,
} from "@/features/documents/page-settings";
import { borderStyle, pageStyle } from "@/features/editor/page-setup/page-canvas";
import { validatePageSettings } from "@/features/editor/page-setup/page-setup-dialog";

const ok = (s: unknown) => pageSettingsSchema.safeParse(s).success;

describe("pageSettingsSchema", () => {
  it("accepts the defaults", () => {
    expect(ok(DEFAULT_PAGE_SETTINGS)).toBe(true);
  });

  it.each(Object.keys(MARGIN_PRESETS))("accepts margin preset %s on every size and orientation", (key) => {
    const { top, right, bottom, left } = MARGIN_PRESETS[key as keyof typeof MARGIN_PRESETS];
    const margins = { top, right, bottom, left };
    for (const size of PAGE_SIZE_KEYS) {
      for (const orientation of ["portrait", "landscape"] as const) {
        expect(ok({ ...DEFAULT_PAGE_SETTINGS, size, orientation, margins })).toBe(true);
      }
    }
  });

  it("accepts every listed border colour and background", () => {
    for (const color of BORDER_COLORS) {
      expect(ok({ ...DEFAULT_PAGE_SETTINGS, border: { style: "solid", width: 2, color, inset: 5 } })).toBe(true);
    }
    for (const backgroundColor of PAGE_BACKGROUNDS) expect(ok({ ...DEFAULT_PAGE_SETTINGS, backgroundColor })).toBe(true);
  });

  it("landscape A4 is 297 x 210 mm and passes the schema", () => {
    const landscape: PageSettings = { ...DEFAULT_PAGE_SETTINGS, orientation: "landscape" };
    expect(pageDimensions(landscape)).toEqual({ width: 297, height: 210 });
    expect(pageDimensions(DEFAULT_PAGE_SETTINGS)).toEqual({ width: 210, height: 297 });
    expect(ok(landscape)).toBe(true);
    expect(pageStyle(landscape)).toMatchObject({ width: "297mm", minHeight: "210mm" });
  });

  it("rejects margins outside 5..80 mm", () => {
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, margins: { top: 81, right: 20, bottom: 20, left: 20 } })).toBe(false);
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, margins: { top: 4, right: 20, bottom: 20, left: 20 } })).toBe(false);
  });

  it("rejects margins that leave too little room for content", () => {
    const settings = { ...DEFAULT_PAGE_SETTINGS, size: "A5", margins: { top: 20, right: 60, bottom: 20, left: 60 } };
    expect(ok(settings)).toBe(false);
    expect(validatePageSettings(settings as PageSettings)?.form).toBe("Margins leave too little room for content.");
  });

  it("rejects unknown keys at every level", () => {
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, columns: 2 })).toBe(false);
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, margins: { ...DEFAULT_PAGE_SETTINGS.margins, gutter: 5 } })).toBe(false);
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, border: { ...DEFAULT_PAGE_SETTINGS.border, radius: 2 } })).toBe(false);
  });

  it("rejects unlisted colours, sizes and orientations", () => {
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, backgroundColor: "#000000" })).toBe(false);
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, border: { ...DEFAULT_PAGE_SETTINGS.border, color: "red" } })).toBe(false);
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, size: "B5" })).toBe(false);
    expect(ok({ ...DEFAULT_PAGE_SETTINGS, orientation: "sideways" })).toBe(false);
  });

  it("normalizes null and invalid stored values to A4 portrait defaults", () => {
    expect(normalizePageSettings(null)).toEqual(DEFAULT_PAGE_SETTINGS);
    expect(normalizePageSettings({ size: "A4" })).toEqual(DEFAULT_PAGE_SETTINGS);
    expect(DEFAULT_PAGE_SETTINGS).toMatchObject({ size: "A4", orientation: "portrait" });
  });
});

describe("page canvas styles", () => {
  it("uses margins as padding and has no border box when the style is none", () => {
    expect(pageStyle(DEFAULT_PAGE_SETTINGS).padding).toBe("25.4mm 25.4mm 25.4mm 25.4mm");
    expect(borderStyle(DEFAULT_PAGE_SETTINGS)).toBeNull();
  });

  it("insets the border box by the configured mm", () => {
    const style = borderStyle({ ...DEFAULT_PAGE_SETTINGS, border: { style: "dotted", width: 2, color: "#b91c1c", inset: 7 } });
    expect(style).toMatchObject({ position: "absolute", inset: "7mm", border: "2px dotted #b91c1c" });
  });
});

describe("Autosaver page settings", () => {
  it("a page-settings change marks the document dirty and is saved with the content", async () => {
    const { Autosaver } = await import("@/features/editor/autosave");
    const { vi } = await import("vitest");
    vi.useFakeTimers();
    const save = vi.fn().mockResolvedValue({ ok: true, data: { version: 2, updatedAt: new Date().toISOString() } });
    const content = { type: "doc", content: [] };
    const saver = new Autosaver({ documentId: "d", version: 1, save, pageSettings: DEFAULT_PAGE_SETTINGS, debounceMs: 10 });
    saver.attach(() => content);
    const landscape: PageSettings = { ...DEFAULT_PAGE_SETTINGS, orientation: "landscape" };
    saver.setPageSettings(landscape);
    expect(saver.getSnapshot().kind).toBe("dirty");
    await vi.advanceTimersByTimeAsync(20);
    expect(save).toHaveBeenCalledWith("d", content, 1, landscape);
    // Content-only edits afterwards keep the 3-argument call (stored settings are kept).
    content.content = [{ type: "paragraph" }] as never;
    saver.markDirty();
    await vi.advanceTimersByTimeAsync(20);
    expect(save).toHaveBeenLastCalledWith("d", content, 2);
    vi.useRealTimers();
  });
});
