import {
  FONT_FAMILIES,
  FONT_SIZE_VALUES,
  HIGHLIGHT_COLOR_VALUES,
  LINK_PROTOCOLS,
  LINK_REL,
  LINK_TARGET,
  MARK_ATTRIBUTE_ALLOWLIST,
  MAX_HREF_LENGTH,
  TEXT_ALIGN_VALUES,
  TEXT_COLOR_VALUES,
  FONT_FAMILY_VALUES,
} from "./constants";

const ORDERED_LIST_TYPES = ["1", "a", "A", "i", "I"];

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** True only for absolute http(s) URLs with a host, or mailto: with an address. */
export function isSafeHref(href: unknown): href is string {
  if (typeof href !== "string" || href.length === 0 || href.length > MAX_HREF_LENGTH) return false;
  // Whitespace and control characters (C0, DEL and C1, matching Postgres [[:cntrl:]]) can smuggle
  // schemes past naive checks.
  if (/[\s\u0000-\u001f\u007f-\u009f]/.test(href)) return false;
  const scheme = SCHEME.exec(href)?.[1]?.toLowerCase();
  if (!scheme || !(LINK_PROTOCOLS as readonly string[]).includes(scheme)) return false;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  if (url.protocol !== `${scheme}:`) return false;
  if (scheme === "mailto") return url.pathname.length > 0;
  return url.hostname.length > 0 && /^https?:\/\/[^/]/i.test(href);
}

const DOMAIN_LIKE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#]\S*)?$/i;
const EMAIL_LIKE = /^[^\s@/:]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/i;

export type LinkInputResult = { ok: true; href: string } | { ok: false; error: string };

/** Turns user-typed link text into a safe href, or explains why it can't. */
export function normalizeLinkInput(input: string): LinkInputResult {
  const value = input.trim();
  if (!value) return { ok: false, error: "Enter a link." };
  if (SCHEME.test(value) && !/^[a-z0-9-]+(\.[a-z0-9-]+)*:\d/i.test(value)) {
    return isSafeHref(value)
      ? { ok: true, href: value }
      : { ok: false, error: "Use a web address (http or https) or an email (mailto)." };
  }
  if (EMAIL_LIKE.test(value)) return { ok: true, href: `mailto:${value}` };
  if (DOMAIN_LIKE.test(value)) {
    const href = `https://${value}`;
    if (isSafeHref(href)) return { ok: true, href };
  }
  return { ok: false, error: "Enter a full web address, like https://example.com." };
}

function stripQuotes(value: string): string {
  return value.trim().replace(/^['"]|['"]$/g, "").trim();
}

/** Maps a CSS font-family list to an allowlisted stack (by its first family). */
export function normalizeFontFamily(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (FONT_FAMILY_VALUES.includes(value)) return value;
  const first = stripQuotes(value.split(",")[0] ?? "").toLowerCase();
  return FONT_FAMILIES.find((f) => f.label.toLowerCase() === first)?.value ?? null;
}

/** Maps a CSS font-size (px or pt) to an allowlisted px value. */
export function normalizeFontSize(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(px|pt)\s*$/i.exec(value);
  if (!match) return null;
  const px = match[2].toLowerCase() === "pt" ? (Number(match[1]) * 4) / 3 : Number(match[1]);
  const rounded = Math.round(px * 100) / 100;
  const candidate = `${rounded}px`;
  return FONT_SIZE_VALUES.includes(candidate) ? candidate : null;
}

/** Maps a hex or rgb() colour to a palette value, or null when not in the palette. */
export function normalizeColorValue(value: unknown, palette: readonly string[]): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  let hex: string | null = null;
  if (/^#[0-9a-f]{6}$/.test(v)) hex = v;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*1(?:\.0+)?\s*)?\)$/.exec(v);
  if (rgb) hex = `#${rgb.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
  return hex && palette.includes(hex) ? hex : null;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function allowedOrNull(value: unknown, allowed: readonly string[]): boolean {
  return value === null || value === undefined || (typeof value === "string" && allowed.includes(value));
}

function checkMark(mark: unknown): string | null {
  if (!isObject(mark)) return null; // structural problems are the schema's job
  const attrs = mark.attrs === undefined || mark.attrs === null ? {} : mark.attrs;
  if (!isObject(attrs)) return `${String(mark.type)}: attrs must be an object`;
  const allow = MARK_ATTRIBUTE_ALLOWLIST[mark.type as keyof typeof MARK_ATTRIBUTE_ALLOWLIST] as readonly string[] | undefined;
  if (!allow) return null;
  const extra = Object.keys(attrs).find((key) => !allow.includes(key));
  if (extra) return `${mark.type}: unknown attribute ${extra}`;
  switch (mark.type) {
    case "textStyle":
      if (!allowedOrNull(attrs.fontFamily, FONT_FAMILY_VALUES)) return "textStyle: fontFamily not allowed";
      if (!allowedOrNull(attrs.fontSize, FONT_SIZE_VALUES)) return "textStyle: fontSize not allowed";
      if (!allowedOrNull(attrs.color, TEXT_COLOR_VALUES)) return "textStyle: color not allowed";
      return null;
    case "highlight":
      return allowedOrNull(attrs.color, HIGHLIGHT_COLOR_VALUES) ? null : "highlight: color not allowed";
    case "link":
      if (!isSafeHref(attrs.href)) return "link: href not allowed";
      if (!allowedOrNull(attrs.target, [LINK_TARGET])) return "link: target not allowed";
      if (!allowedOrNull(attrs.rel, [LINK_REL])) return "link: rel not allowed";
      if (attrs.class !== null && attrs.class !== undefined) return "link: class not allowed";
      if (attrs.title !== null && attrs.title !== undefined && (typeof attrs.title !== "string" || attrs.title.length > 500)) {
        return "link: title not allowed";
      }
      return null;
    default:
      return null;
  }
}

/**
 * Walks ProseMirror JSON and returns a description of the first formatting
 * value outside the allowlists, or null when everything is allowed.
 */
export function findFormattingViolation(content: unknown): string | null {
  const stack: unknown[] = [content];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!isObject(node)) continue;
    if (isObject(node.attrs) && "textAlign" in node.attrs && !allowedOrNull(node.attrs.textAlign, TEXT_ALIGN_VALUES)) {
      return `${String(node.type)}: textAlign not allowed`;
    }
    if (Array.isArray(node.marks)) {
      for (const mark of node.marks) {
        const problem = checkMark(mark);
        if (problem) return problem;
      }
    }
    if (Array.isArray(node.content)) stack.push(...node.content);
  }
  return null;
}

function sanitizeMark(mark: unknown): unknown | null {
  if (!isObject(mark)) return mark;
  const attrs = isObject(mark.attrs) ? mark.attrs : {};
  switch (mark.type) {
    case "textStyle": {
      const next = {
        fontFamily: normalizeFontFamily(attrs.fontFamily),
        fontSize: normalizeFontSize(attrs.fontSize),
        color: normalizeColorValue(attrs.color, TEXT_COLOR_VALUES),
      };
      if (!next.fontFamily && !next.fontSize && !next.color) return null;
      return { ...mark, attrs: next };
    }
    case "highlight":
      return { ...mark, attrs: { color: normalizeColorValue(attrs.color, HIGHLIGHT_COLOR_VALUES) } };
    case "link": {
      if (!isSafeHref(attrs.href)) return null;
      const next: Json = { href: attrs.href, target: LINK_TARGET, rel: LINK_REL, class: null };
      if ("title" in attrs) next.title = typeof attrs.title === "string" && attrs.title.length <= 500 ? attrs.title : null;
      return { ...mark, attrs: next };
    }
    default:
      return mark;
  }
}

/**
 * Returns a copy of ProseMirror JSON with formatting values outside the
 * allowlists removed: unsafe links are unwrapped (text kept), off-list text
 * style values and alignments become null, empty text styles are dropped.
 * Structure is left alone; the schema check rejects structural problems.
 */
export function sanitizeFormatting(content: unknown): unknown {
  if (Array.isArray(content)) return content.map(sanitizeFormatting);
  if (!isObject(content)) return content;
  const out: Json = { ...content };
  if (isObject(content.attrs) && "textAlign" in content.attrs) {
    const { textAlign } = content.attrs;
    out.attrs = { ...content.attrs, textAlign: typeof textAlign === "string" && TEXT_ALIGN_VALUES.includes(textAlign) ? textAlign : null };
  }
  if (content.type === "orderedList" && isObject(content.attrs)) {
    // Pasted HTML can carry list attributes the database rejects; keep only values it accepts.
    const { start, type } = content.attrs;
    out.attrs = {
      ...content.attrs,
      start: typeof start === "number" && Number.isInteger(start) && Math.abs(start) <= 1_000_000_000 ? start : 1,
      type: typeof type === "string" && ORDERED_LIST_TYPES.includes(type) ? type : null,
    };
  }
  if (content.type === "codeBlock" && isObject(content.attrs) && "language" in content.attrs) {
    const { language } = content.attrs;
    out.attrs = { ...content.attrs, language: typeof language === "string" && /^[A-Za-z0-9_+#.-]{1,64}$/.test(language) ? language : null };
  }
  if (Array.isArray(content.marks)) {
    const marks = content.marks.map(sanitizeMark).filter((mark) => mark !== null);
    if (marks.length > 0) out.marks = marks;
    else delete out.marks;
  }
  if (Array.isArray(content.content)) out.content = content.content.map(sanitizeFormatting);
  return out;
}
