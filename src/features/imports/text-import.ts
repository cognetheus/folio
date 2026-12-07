import type { JSONContent } from "@/features/documents/types";
import { CONTENT_MAX_BYTES, TITLE_MAX } from "@/features/documents/validation";

/** Plain-text import. See parse-import.ts for the accepted formats (.txt, .md, .markdown). */
export const IMPORT_MAX_BYTES = 512 * 1024; // 512 KB

export type TextImportResult =
  | { ok: true; title: string; content: JSONContent; paragraphs: number }
  | { ok: false; error: string };

/**
 * Validates an uploaded .txt file and converts it to a Tiptap document.
 * Text is never parsed as HTML: each line becomes a text node in a paragraph.
 */
export function parseTextImport(fileName: string, bytes: Uint8Array): TextImportResult {
  const name = fileName.trim();
  if (!/\.txt$/i.test(name)) {
    return { ok: false, error: "Only .txt files are supported." };
  }
  const decoded = decodeImportText(bytes);
  if (!decoded.ok) return decoded;
  const text = decoded.text;

  const blocks = text.split(/\n{2,}/);
  const content: JSONContent[] = blocks.map((block) => {
    const lines = block.split("\n");
    const inline: JSONContent[] = [];
    lines.forEach((line, i) => {
      if (i > 0) inline.push({ type: "hardBreak" });
      if (line.length > 0) inline.push({ type: "text", text: line });
    });
    // Drop trailing hard breaks so blocks do not end with empty lines.
    while (inline.length > 0 && inline[inline.length - 1].type === "hardBreak") inline.pop();
    return inline.length > 0 ? { type: "paragraph", content: inline } : { type: "paragraph" };
  });

  const doc: JSONContent = { type: "doc", content };
  if (exceedsContentLimit(doc)) return { ok: false, error: TOO_MANY_LINES };

  return { ok: true, title: titleFromFileName(name, /\.txt$/i), content: doc, paragraphs: content.length };
}

const TOO_MANY_LINES = "The file has too many lines to import. Split it into smaller files.";

/** Many short lines can make the stored JSON several times larger than the text itself. */
export function exceedsContentLimit(doc: JSONContent): boolean {
  return new TextEncoder().encode(JSON.stringify(doc)).byteLength > CONTENT_MAX_BYTES;
}
export { TOO_MANY_LINES };

/**
 * Checks size, decodes strict UTF-8, drops a BOM, normalizes line endings and strips
 * control characters other than tab and newline.
 */
export function decodeImportText(bytes: Uint8Array): { ok: true; text: string } | { ok: false; error: string } {
  if (bytes.byteLength === 0) {
    return { ok: false, error: "The file is empty." };
  }
  if (bytes.byteLength > IMPORT_MAX_BYTES) {
    return { ok: false, error: "The file is larger than the 512 KB import limit." };
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, error: "The file is not valid UTF-8 text." };
  }
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  if (text.trim().length === 0) {
    return { ok: false, error: "The file contains no text." };
  }
  return { ok: true, text };
}

/** Title from the file name without its extension; truncated by code point so a surrogate pair is never split. */
export function titleFromFileName(name: string, extension: RegExp): string {
  const base = name.trim().replace(extension, "").replace(/[_]+/g, " ").trim();
  return Array.from(base.length > 0 ? base : "Imported document")
    .slice(0, TITLE_MAX)
    .join("")
    .trim();
}
