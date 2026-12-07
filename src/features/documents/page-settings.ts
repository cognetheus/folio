import { z } from "zod";

/**
 * Document page configuration. Stored per document (documents.page_settings, jsonb) and saved with the
 * content through save_document, so it shares the document's version and authorization rules.
 * Every length is in millimetres.
 */

export const PAGE_SIZES = {
  A4: { label: "A4", width: 210, height: 297, description: "210 × 297 mm" },
  A3: { label: "A3", width: 297, height: 420, description: "297 × 420 mm" },
  A5: { label: "A5", width: 148, height: 210, description: "148 × 210 mm" },
  Letter: { label: "Letter", width: 215.9, height: 279.4, description: "8.5 × 11 in" },
  Legal: { label: "Legal", width: 215.9, height: 355.6, description: "8.5 × 14 in" },
} as const;

export type PageSize = keyof typeof PAGE_SIZES;
export const PAGE_SIZE_KEYS = Object.keys(PAGE_SIZES) as PageSize[];

export const MARGIN_PRESETS = {
  normal: { label: "Normal", top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  narrow: { label: "Narrow", top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
  moderate: { label: "Moderate", top: 25.4, right: 19.1, bottom: 25.4, left: 19.1 },
  wide: { label: "Wide", top: 25.4, right: 50.8, bottom: 25.4, left: 50.8 },
} as const;

export const BORDER_STYLES = ["none", "solid", "dashed", "dotted"] as const;
export const BORDER_COLORS = ["#111337", "#525b72", "#4f46e5", "#7e22ce", "#b91c1c", "#15803d"] as const;
export const PAGE_BACKGROUNDS = ["#ffffff", "#fffbeb", "#f0f9ff", "#f0fdf4", "#faf5ff"] as const;

const margin = z.number().min(5).max(80);

export const pageSettingsSchema = z
  .object({
    size: z.enum(PAGE_SIZE_KEYS as [PageSize, ...PageSize[]]),
    orientation: z.enum(["portrait", "landscape"]),
    margins: z.object({ top: margin, right: margin, bottom: margin, left: margin }).strict(),
    border: z
      .object({
        style: z.enum(BORDER_STYLES),
        width: z.number().min(0.5).max(6),
        color: z.enum(BORDER_COLORS),
        inset: z.number().min(0).max(30),
      })
      .strict(),
    backgroundColor: z.enum(PAGE_BACKGROUNDS),
  })
  .strict()
  .refine((s) => {
    const { width, height } = pageDimensions(s);
    return s.margins.left + s.margins.right <= width - 40 && s.margins.top + s.margins.bottom <= height - 40;
  }, "Margins leave too little room for content.");

export type PageSettings = {
  size: PageSize;
  orientation: "portrait" | "landscape";
  margins: { top: number; right: number; bottom: number; left: number };
  border: { style: (typeof BORDER_STYLES)[number]; width: number; color: (typeof BORDER_COLORS)[number]; inset: number };
  backgroundColor: (typeof PAGE_BACKGROUNDS)[number];
};

export const DEFAULT_PAGE_SETTINGS: PageSettings = {
  size: "A4",
  orientation: "portrait",
  margins: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  border: { style: "none", width: 1, color: "#111337", inset: 10 },
  backgroundColor: "#ffffff",
};

/** Page width and height in millimetres after applying the orientation. */
export function pageDimensions(s: Pick<PageSettings, "size" | "orientation">): { width: number; height: number } {
  const base = PAGE_SIZES[s.size];
  return s.orientation === "landscape" ? { width: base.height, height: base.width } : { width: base.width, height: base.height };
}

/** Returns valid settings for any stored value; unknown or invalid values fall back to the defaults. */
export function normalizePageSettings(value: unknown): PageSettings {
  const parsed = pageSettingsSchema.safeParse(value);
  return parsed.success ? (parsed.data as PageSettings) : DEFAULT_PAGE_SETTINGS;
}
