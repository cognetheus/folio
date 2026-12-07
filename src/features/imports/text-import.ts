import type { JSONContent } from "@/features/documents/types";
import { CONTENT_MAX_BYTES, TITLE_MAX } from "@/features/documents/validation";

/** Supported import formats. Plain UTF-8 text only. */
export const IMPORT_ACCEPT = ".txt,text/plain";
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
  text = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  // Strip control characters other than tab and newline.
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  if (text.trim().length === 0) {
    return { ok: false, error: "The file contains no text." };
  }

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
  // Many short lines can make the stored JSON several times larger than the text itself.
  if (new TextEncoder().encode(JSON.stringify(doc)).byteLength > CONTENT_MAX_BYTES) {
    return { ok: false, error: "The file has too many lines to import. Split it into smaller files." };
  }

  const base = name.replace(/\.txt$/i, "").replace(/[_]+/g, " ").trim();
  // Truncate by code point so an emoji or other surrogate pair is never split.
  const title = Array.from(base.length > 0 ? base : "Imported document")
    .slice(0, TITLE_MAX)
    .join("")
    .trim();

  return { ok: true, title, content: doc, paragraphs: content.length };
}
