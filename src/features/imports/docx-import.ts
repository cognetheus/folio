import "server-only";
import JSZip from "jszip";
import mammoth from "mammoth";
import { Parser } from "htmlparser2";
import type { JSONContent } from "@/features/documents/types";
import { isSafeHref } from "@/features/editor/formatting/validation";
import { TOO_MANY_LINES, exceedsContentLimit, titleFromFileName } from "./text-import";
import { DOCX, DOCX_IMPORT_MAX_BYTES, DOCX_TOO_LARGE } from "./parse-import";

/**
 * Word (.docx) import. Server-only: the archive is inspected for size limits, converted to
 * HTML by mammoth (images dropped, no external file access) and that HTML is mapped through
 * an explicit allowlist to Tiptap JSON with htmlparser2 (no DOM, nothing is executed).
 *
 * Limits: 4 MB compressed upload (Netlify caps requests at 6 MB; the Server Action body
 * limit is 5 MB), at most 2000 archive entries, 40 MB total uncompressed and 20 MB for
 * word/document.xml. Declared sizes are checked before inflating; actual inflated bytes are
 * counted while reading so a lying header cannot exceed the caps.
 */
export const DOCX_LIMITS = {
  maxBytes: DOCX_IMPORT_MAX_BYTES,
  maxEntries: 2000,
  maxTotalUncompressed: 40 * 1024 * 1024,
  maxDocumentXmlBytes: 20 * 1024 * 1024,
} as const;

export const DOCX_EXTENSION = DOCX;
export const DOCX_CORRUPT = "This Word file is password-protected or corrupted.";
export const DOCX_ONLY = "Only .docx Word files are supported. Save older .doc files as .docx first.";

export type DocxImportResult =
  | { ok: true; title: string; content: JSONContent; warnings: string[] }
  | { ok: false; error: string };

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

export async function parseDocxImport(fileName: string, bytes: Uint8Array): Promise<DocxImportResult> {
  const name = fileName.trim();
  if (!DOCX_EXTENSION.test(name)) return { ok: false, error: DOCX_ONLY };
  if (bytes.byteLength === 0) return { ok: false, error: "The file is empty." };
  if (bytes.byteLength > DOCX_LIMITS.maxBytes) return { ok: false, error: DOCX_TOO_LARGE };
  // Password-protected Word files are OLE compound files, not ZIP archives.
  if (!ZIP_SIGNATURE.every((byte, i) => bytes[i] === byte)) return { ok: false, error: DOCX_CORRUPT };

  try {
    if (!checkCentralDirectory(bytes)) return { ok: false, error: DOCX_CORRUPT };
    if (!(await checkInflatedSizes(bytes))) return { ok: false, error: DOCX_CORRUPT };

    let images = 0;
    const result = await mammoth.convertToHtml(
      { buffer: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) },
      {
        styleMap: ["u => u", "strike => s"],
        externalFileAccess: false,
        includeEmbeddedStyleMap: false,
        convertImage: mammoth.images.imgElement(async () => {
          images++;
          return { src: "" };
        }),
      },
    );
    const { doc, tables } = htmlToDoc(result.value);
    const warnings: string[] = [];
    if (images > 0) warnings.push(images === 1 ? "1 image was not imported" : `${images} images were not imported`);
    if (tables > 0) warnings.push("Tables were converted to text");
    if (exceedsContentLimit(doc)) return { ok: false, error: TOO_MANY_LINES };
    return { ok: true, title: titleFromFileName(name, DOCX_EXTENSION), content: doc, warnings };
  } catch {
    return { ok: false, error: DOCX_CORRUPT };
  }
}

// --- archive limits ----------------------------------------------------------

/** Reads declared entry sizes from the ZIP central directory without inflating anything. */
function checkCentralDirectory(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocd = Math.max(0, bytes.byteLength - 22 - 0xffff);
  let eocd = -1;
  for (let i = bytes.byteLength - 22; i >= minEocd; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return false;
  const entries = view.getUint16(eocd + 10, true);
  const offset = view.getUint32(eocd + 16, true);
  if (entries === 0xffff || offset === 0xffffffff) return false; // ZIP64 is never needed for these limits
  if (entries > DOCX_LIMITS.maxEntries) return false;

  let position = offset;
  let total = 0;
  let hasDocument = false;
  for (let n = 0; n < entries; n++) {
    if (position + 46 > bytes.byteLength || view.getUint32(position, true) !== 0x02014b50) return false;
    const uncompressed = view.getUint32(position + 24, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    if (position + 46 + nameLength > bytes.byteLength) return false;
    const entryName = new TextDecoder().decode(bytes.subarray(position + 46, position + 46 + nameLength));
    if (uncompressed === 0xffffffff) return false;
    total += uncompressed;
    if (total > DOCX_LIMITS.maxTotalUncompressed) return false;
    if (entryName === "word/document.xml") {
      if (uncompressed > DOCX_LIMITS.maxDocumentXmlBytes) return false;
      hasDocument = true;
    }
    position += 46 + nameLength + extraLength + commentLength;
  }
  return hasDocument;
}

/** JSZip's (untyped) internal stream API: inflates in chunks so reading can stop early. */
type InternalStream = {
  on(event: "data", handler: (chunk: Uint8Array) => void): InternalStream;
  on(event: "error" | "end", handler: () => void): InternalStream;
  pause(): InternalStream;
  resume(): InternalStream;
};
type StreamableEntry = { internalStream(type: "uint8array"): InternalStream };

/** Inflates every entry as a stream, counting real bytes and aborting past the caps. */
async function checkInflatedSizes(bytes: Uint8Array): Promise<boolean> {
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const files = Object.values(zip.files).filter((file) => !file.dir);
  if (files.length > DOCX_LIMITS.maxEntries || !zip.file("word/document.xml")) return false;
  let total = 0;
  for (const file of files) {
    const cap = file.name === "word/document.xml" ? DOCX_LIMITS.maxDocumentXmlBytes : DOCX_LIMITS.maxTotalUncompressed;
    const ok = await new Promise<boolean>((resolve) => {
      let size = 0;
      const stream = (file as unknown as StreamableEntry).internalStream("uint8array");
      stream
        .on("data", (chunk: Uint8Array) => {
          size += chunk.byteLength;
          total += chunk.byteLength;
          if (size > cap || total > DOCX_LIMITS.maxTotalUncompressed) {
            stream.pause();
            resolve(false);
          }
        })
        .on("error", () => resolve(false))
        .on("end", () => resolve(true))
        .resume();
    });
    if (!ok) return false;
  }
  return true;
}

// --- HTML → Tiptap -----------------------------------------------------------

type Mark = { type: string; attrs?: { href: string } };
type Container = { node: JSONContent; tag: string };

const MARK_TAGS: Record<string, string> = {
  strong: "bold",
  b: "bold",
  em: "italic",
  i: "italic",
  u: "underline",
  s: "strike",
  del: "strike",
  strike: "strike",
  code: "code",
};
const HEADING = /^h([1-6])$/;

/** Maps mammoth's HTML through an explicit allowlist. Unknown tags keep their text only. */
export function htmlToDoc(html: string): { doc: JSONContent; tables: number } {
  const doc: JSONContent = { type: "doc", content: [] };
  const containers: Container[] = [{ node: doc, tag: "#root" }];
  const marks: (Mark | null)[] = [];
  let block: JSONContent | null = null; // current paragraph / heading / codeBlock
  let inPre = 0;
  let tableDepth = 0;
  let tables = 0;
  let cellIndex = 0;

  const top = () => containers[containers.length - 1].node;
  const children = (node: JSONContent) => (node.content ??= []);

  const appendBlock = (node: JSONContent) => {
    let parent = top();
    if (parent.type === "bulletList" || parent.type === "orderedList") {
      const item: JSONContent = { type: "listItem", content: [] };
      children(parent).push(item);
      parent = item;
    }
    // A list item must start with a paragraph.
    if (parent.type === "listItem" && children(parent).length === 0 && node.type !== "paragraph") {
      children(parent).push({ type: "paragraph" });
    }
    children(parent).push(node);
  };

  const openBlock = (node: JSONContent) => {
    block = node;
    appendBlock(node);
  };

  const ensureBlock = (): JSONContent => {
    if (!block) openBlock({ type: "paragraph" });
    return block!;
  };

  const activeMarks = (): Mark[] => {
    const byType = new Map<string, Mark>();
    for (const mark of marks) if (mark) byType.set(mark.type, mark);
    return [...byType.values()];
  };

  const pushText = (text: string) => {
    if (!text) return;
    const target = ensureBlock();
    const active = target.type === "codeBlock" ? [] : activeMarks();
    children(target).push(active.length > 0 ? { type: "text", text, marks: active } : { type: "text", text });
  };

  const parser = new Parser(
    {
      onopentag(tag, attrs) {
        const heading = HEADING.exec(tag);
        if (tableDepth > 0) {
          if (tag === "table") tableDepth++;
          else if (tag === "tr" && tableDepth === 1) {
            openBlock({ type: "paragraph" });
            cellIndex = 0;
          } else if ((tag === "td" || tag === "th") && tableDepth === 1) {
            if (cellIndex++ > 0) pushText(" | ");
          } else if (tag === "br") pushText(" ");
          else if (tag in MARK_TAGS) marks.push({ type: MARK_TAGS[tag] });
          else if (tag === "a") marks.push(isSafeHref(attrs.href) ? { type: "link", attrs: { href: attrs.href } } : null);
          return;
        }
        if (tag === "p" || heading) {
          const inList = top().type === "listItem" || top().type === "bulletList" || top().type === "orderedList";
          if (block && inList && block.type === "paragraph" && !block.content?.length) return; // reuse
          const level = heading ? Math.min(Number(heading[1]), 3) : 0;
          openBlock(heading && !inList ? { type: "heading", attrs: { level } } : { type: "paragraph" });
        } else if (tag === "ul" || tag === "ol") {
          block = null;
          const list: JSONContent =
            tag === "ol" ? { type: "orderedList", attrs: { start: 1 }, content: [] } : { type: "bulletList", content: [] };
          appendBlock(list);
          containers.push({ node: list, tag });
        } else if (tag === "li") {
          block = null;
          let parent = top();
          if (parent.type !== "bulletList" && parent.type !== "orderedList") {
            const list: JSONContent = { type: "bulletList", content: [] };
            appendBlock(list);
            containers.push({ node: list, tag: "#implicit-list" });
            parent = list;
          }
          const item: JSONContent = { type: "listItem", content: [] };
          children(parent).push(item);
          containers.push({ node: item, tag });
        } else if (tag === "blockquote") {
          block = null;
          const quote: JSONContent = { type: "blockquote", content: [] };
          appendBlock(quote);
          containers.push({ node: quote, tag });
        } else if (tag === "pre") {
          inPre++;
          openBlock({ type: "codeBlock", attrs: { language: null } });
        } else if (tag === "table") {
          block = null;
          tableDepth = 1;
          tables++;
        } else if (tag === "br") {
          if (block?.type === "codeBlock") pushText("\n");
          else children(ensureBlock()).push({ type: "hardBreak" });
        } else if (tag === "code" && inPre > 0) {
          marks.push(null);
        } else if (tag in MARK_TAGS) {
          marks.push({ type: MARK_TAGS[tag] });
        } else if (tag === "a") {
          marks.push(isSafeHref(attrs.href) ? { type: "link", attrs: { href: attrs.href } } : null);
        }
        // Everything else (img, sup, sub, span, div, …): tag dropped, text kept.
      },
      ontext(text) {
        if (!block && text.trim() === "") return;
        pushText(text);
      },
      onclosetag(tag) {
        if (tableDepth > 0) {
          if (tag === "table") {
            tableDepth--;
            if (tableDepth === 0) block = null;
          } else if (tag === "tr" && tableDepth === 1) block = null;
          else if (tag in MARK_TAGS || tag === "a") marks.pop();
          return;
        }
        if (tag === "p" || HEADING.test(tag)) {
          if (block?.type !== "codeBlock") block = null;
        } else if (tag === "pre") {
          inPre = Math.max(0, inPre - 1);
          block = null;
        } else if (tag === "ul" || tag === "ol" || tag === "li" || tag === "blockquote") {
          block = null;
          // Pop up to and including the matching container (tolerates malformed nesting).
          const index = containers.findLastIndex((c) => c.tag === tag);
          if (index > 0) containers.length = index;
          if (tag === "li" && containers[containers.length - 1].tag === "#implicit-list") containers.pop();
        } else if (tag in MARK_TAGS || tag === "a") {
          marks.pop();
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, recognizeSelfClosing: true },
  );
  parser.write(html);
  parser.end();

  return { doc: finalize(doc), tables };
}

/** Fills empty containers, merges adjacent text and drops empty content arrays. */
function finalize(node: JSONContent): JSONContent {
  if (!node.content) return node;
  const content = mergeText(node.content.map(finalize));
  const out: JSONContent = { ...node };
  if (content.length > 0) out.content = content;
  else delete out.content;
  if (["doc", "blockquote", "listItem"].includes(node.type ?? "") && content.length === 0) {
    out.content = [{ type: "paragraph" }];
  }
  if ((node.type === "bulletList" || node.type === "orderedList") && content.length === 0) {
    out.content = [{ type: "listItem", content: [{ type: "paragraph" }] }];
  }
  return out;
}

function mergeText(nodes: JSONContent[]): JSONContent[] {
  const merged: JSONContent[] = [];
  for (const node of nodes) {
    const last = merged[merged.length - 1];
    if (last?.type === "text" && node.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(node.marks ?? [])) {
      merged[merged.length - 1] = { ...last, text: (last.text ?? "") + (node.text ?? "") };
    } else if (node.type !== "text" || node.text) {
      merged.push(node);
    }
  }
  return merged;
}
