import type { JSONContent } from "@/features/documents/types";

/**
 * Pure serializers from Tiptap JSON to Markdown and plain text. No DOM needed.
 * Underline has no Markdown syntax; it is exported as plain text (no HTML is emitted).
 * Not representable in Markdown (dropped, text kept): underline, fonts, font sizes, text colours, highlight,
 * text alignment and page settings. Tables are not part of the editor schema.
 */

export type ExportExtension = "md" | "txt" | "docx";

export const EXPORT_MIME_TYPES: Record<ExportExtension, string> = {
  txt: "text/plain",
  md: "text/markdown",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

type Format = "md" | "txt";

const MD_ESCAPE = /([\\`*_[\]<>])/g;

function escapeMarkdownText(text: string): string {
  return text.replace(MD_ESCAPE, "\\$1");
}

/** Escapes characters that would start a block construct at the beginning of a line. */
function escapeLineStart(line: string): string {
  return line.replace(/^(\s*)(#{1,6}(?=\s|$)|[-+](?=\s)|\d+(?=[.)]\s)|>)/, (_m, space: string, token: string) => {
    if (/^\d+$/.test(token)) return `${space}${token}\\`;
    return `${space}\\${token}`;
  });
}

function hasMark(node: JSONContent, type: string) {
  return node.marks?.some((mark) => mark.type === type) ?? false;
}

function linkHref(node: JSONContent): string | null {
  const link = node.marks?.find((mark) => mark.type === "link");
  const href = link?.attrs?.href;
  return typeof href === "string" && href.length > 0 ? href : null;
}

function inlineToString(nodes: JSONContent[] | undefined, format: Format): string {
  let out = "";
  for (const node of nodes ?? []) {
    if (node.type === "hardBreak") {
      out += format === "md" ? "  \n" : "\n";
      continue;
    }
    if (node.type !== "text" || !node.text) continue;
    let text: string;
    if (format === "txt") {
      text = node.text;
    } else if (hasMark(node, "code")) {
      const fence = node.text.includes("`") ? "``" : "`";
      text = `${fence}${node.text}${fence}`;
    } else {
      text = escapeMarkdownText(node.text);
      if (hasMark(node, "italic")) text = `*${text}*`;
      if (hasMark(node, "bold")) text = `**${text}**`;
    }
    const href = linkHref(node);
    if (href) {
      if (format === "txt") text = `${text} (${href})`;
      else if (/^[^\s<>()]+$/.test(href)) text = `[${text}](${href})`;
      else text = `[${text}](<${href.replace(/[<>\s]/g, encodeURIComponent)}>)`;
    }
    out += text;
  }
  return out;
}

function indent(text: string, prefix: string, firstPrefix = prefix): string {
  return text
    .split("\n")
    .map((line, i) => (i === 0 ? firstPrefix : line.length > 0 ? prefix : prefix.trimEnd()) + line)
    .join("\n");
}

function blocksToString(nodes: JSONContent[] | undefined, format: Format, separator = "\n\n"): string {
  return (nodes ?? []).map((node) => blockToString(node, format)).join(separator);
}

function listItemsToString(node: JSONContent, format: Format): string {
  const ordered = node.type === "orderedList";
  const start = typeof node.attrs?.start === "number" ? node.attrs.start : 1;
  return (node.content ?? [])
    .map((item, index) => {
      const marker = ordered ? `${start + index}. ` : "- ";
      const body = blocksToString(item.content, format, "\n");
      return indent(body, " ".repeat(marker.length), marker);
    })
    .join("\n");
}

function blockToString(node: JSONContent, format: Format): string {
  switch (node.type) {
    case "paragraph": {
      const text = inlineToString(node.content, format);
      return format === "md" ? text.split("\n").map(escapeLineStart).join("\n") : text;
    }
    case "heading": {
      const text = inlineToString(node.content, format);
      if (format === "txt") return text;
      const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 6);
      return `${"#".repeat(level)} ${text}`;
    }
    case "bulletList":
    case "orderedList":
      return listItemsToString(node, format);
    case "blockquote":
      return indent(blocksToString(node.content, format), "> ");
    case "codeBlock": {
      const code = (node.content ?? []).map((child) => child.text ?? "").join("");
      if (format === "txt") return code;
      const fence = code.includes("```") ? "~~~" : "```";
      const language = typeof node.attrs?.language === "string" ? node.attrs.language : "";
      return `${fence}${language}\n${code}\n${fence}`;
    }
    case "horizontalRule":
      return "---";
    default:
      return node.content ? blocksToString(node.content, format) : inlineToString([node], format);
  }
}

export function toMarkdown(doc: JSONContent): string {
  return `${blocksToString(doc.content, "md")}\n`;
}

export function toPlainText(doc: JSONContent): string {
  return `${blocksToString(doc.content, "txt")}\n`;
}

/** A safe download file name from a document title. Keeps Unicode; drops path and reserved characters. */
export function exportFileName(title: string, extension: ExportExtension): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  const base = Array.from(cleaned).slice(0, 100).join("").trim() || "Untitled";
  return `${base}.${extension}`;
}
