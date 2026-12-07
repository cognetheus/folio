/**
 * Formatting allowlists shared by the editor UI, the Tiptap schema and
 * server-side validation. The database validator mirrors these values, so any
 * change here needs a matching SQL migration.
 */

export interface LabelledValue<T extends string = string> {
  label: string;
  value: T;
}

/** System font stacks only; no web fonts are requested. `null` means default. */
export const FONT_FAMILIES = [
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: "'Times New Roman', Times, serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
] as const satisfies readonly LabelledValue[];

export const FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32] as const;

/** Text colours, each with at least 4.5:1 contrast on white. `null` means default (ink). */
export const TEXT_COLORS = [
  { label: "Gray", value: "#525b72" },
  { label: "Red", value: "#b91c1c" },
  { label: "Orange", value: "#c2410c" },
  { label: "Green", value: "#15803d" },
  { label: "Teal", value: "#0f766e" },
  { label: "Blue", value: "#1d4ed8" },
  { label: "Indigo", value: "#4f46e5" },
  { label: "Purple", value: "#7e22ce" },
] as const satisfies readonly LabelledValue[];

/** Light highlight colours that keep ink text readable. */
export const HIGHLIGHT_COLORS = [
  { label: "Yellow", value: "#fef08a" },
  { label: "Green", value: "#bbf7d0" },
  { label: "Blue", value: "#bfdbfe" },
  { label: "Pink", value: "#fbcfe8" },
  { label: "Orange", value: "#fed7aa" },
  { label: "Purple", value: "#e9d5ff" },
] as const satisfies readonly LabelledValue[];

export const TEXT_ALIGNS = [
  { label: "Align left", value: "left" },
  { label: "Align center", value: "center" },
  { label: "Align right", value: "right" },
  { label: "Justify", value: "justify" },
] as const satisfies readonly LabelledValue[];

export type TextAlign = (typeof TEXT_ALIGNS)[number]["value"];

export const FONT_FAMILY_VALUES: readonly string[] = FONT_FAMILIES.map((f) => f.value);
export const FONT_SIZE_VALUES: readonly string[] = FONT_SIZES.map((size) => `${size}px`);
export const TEXT_COLOR_VALUES: readonly string[] = TEXT_COLORS.map((c) => c.value);
export const HIGHLIGHT_COLOR_VALUES: readonly string[] = HIGHLIGHT_COLORS.map((c) => c.value);
export const TEXT_ALIGN_VALUES: readonly string[] = TEXT_ALIGNS.map((a) => a.value);

/** Node types that carry a `textAlign` attribute. */
export const TEXT_ALIGN_NODE_TYPES = ["paragraph", "heading"] as const;

export const LINK_PROTOCOLS = ["http", "https", "mailto"] as const;
/** Protocols autolinking may create while typing/pasting plain text. */
export const AUTOLINK_PROTOCOLS = ["http", "https"] as const;
export const LINK_REL = "noopener noreferrer nofollow";
export const LINK_TARGET = "_blank";
export const MAX_HREF_LENGTH = 2048;

/** Attributes each formatting mark may carry (all nullable). */
export const MARK_ATTRIBUTE_ALLOWLIST = {
  textStyle: ["fontFamily", "fontSize", "color"],
  highlight: ["color"],
  link: ["href", "target", "rel", "class", "title"],
} as const;
