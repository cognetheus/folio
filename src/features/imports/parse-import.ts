import type { JSONContent } from "@/features/documents/types";
import { markdownToDoc } from "./markdown-import";
import {
  TOO_MANY_LINES,
  decodeImportText,
  exceedsContentLimit,
  parseTextImport,
  titleFromFileName,
} from "./text-import";

/** File picker accept list: plain text, Markdown and Word (.docx). */
export const IMPORT_ACCEPT =
  ".txt,.md,.markdown,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const UNSUPPORTED_FILE = "Only .txt, .md, .markdown and .docx files are supported.";
/** Word files are converted on the server only; mirrors DOCX_LIMITS.maxBytes in docx-import.ts. */
export const DOCX_IMPORT_MAX_BYTES = 4 * 1024 * 1024;
export const DOCX_TOO_LARGE = "The Word file is larger than the 4 MB import limit.";

const MARKDOWN = /\.(md|markdown)$/i;
export const DOCX = /\.docx$/i;

/**
 * Client-side pre-check for Word files: only the extension and size can be checked in the
 * browser; the archive is validated and converted by the server action.
 */
export function precheckDocxFile(fileName: string, size: number): { ok: true } | { ok: false; error: string } {
  if (!DOCX.test(fileName.trim())) return { ok: false, error: UNSUPPORTED_FILE };
  if (size === 0) return { ok: false, error: "The file is empty." };
  if (size > DOCX_IMPORT_MAX_BYTES) return { ok: false, error: DOCX_TOO_LARGE };
  return { ok: true };
}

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
