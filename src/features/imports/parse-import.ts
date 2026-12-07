import type { JSONContent } from "@/features/documents/types";
import { markdownToDoc } from "./markdown-import";
import {
  TOO_MANY_LINES,
  decodeImportText,
  exceedsContentLimit,
  parseTextImport,
  titleFromFileName,
} from "./text-import";

/** File picker accept list: plain text and Markdown. */
export const IMPORT_ACCEPT = ".txt,.md,.markdown,text/plain,text/markdown";
export const UNSUPPORTED_FILE = "Only .txt, .md and .markdown files are supported.";

const MARKDOWN = /\.(md|markdown)$/i;

export type ImportResult = { ok: true; title: string; content: JSONContent } | { ok: false; error: string };

/**
 * Validates an uploaded file and converts it to a Tiptap document. Runs on the client
 * for instant feedback and again on the server before the document is created.
 * .txt stays plain text; .md/.markdown use a safe Markdown subset (HTML is never interpreted).
 */
export function parseImportFile(fileName: string, bytes: Uint8Array): ImportResult {
  const name = fileName.trim();
  if (/\.txt$/i.test(name)) {
    const result = parseTextImport(name, bytes);
    return result.ok ? { ok: true, title: result.title, content: result.content } : result;
  }
  if (!MARKDOWN.test(name)) return { ok: false, error: UNSUPPORTED_FILE };

  const decoded = decodeImportText(bytes);
  if (!decoded.ok) return decoded;
  const content = markdownToDoc(decoded.text);
  if (exceedsContentLimit(content)) return { ok: false, error: TOO_MANY_LINES };
  return { ok: true, title: titleFromFileName(name, MARKDOWN), content };
}
