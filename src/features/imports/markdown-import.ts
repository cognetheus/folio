import type { JSONContent } from "@/features/documents/types";
import { isSafeHref } from "@/features/editor/formatting/validation";

/**
 * A small, predictable Markdown subset parser that produces Tiptap JSON.
 *
 * Supported: ATX headings (# to ###, deeper clamp to level 3), paragraphs (single
 * newlines become hard breaks), **bold** / __bold__, *italic* / _italic_, ~~strike~~, `code`,
 * [text](url) links (only http, https and mailto; anything else stays literal text),
 * bullet (-, *, +) and numbered lists (start number kept, one nesting level),
 * blockquotes, fenced code blocks and horizontal rules.
 *
 * Never interprets HTML: raw HTML, images, unsafe links and pipe tables stay literal text. Output only
 * uses node and mark types the editor schema allows.
 */

/** Mark names; a link is encoded as "link:<href>" so marks stay plain strings. */
type Mark = "bold" | "italic" | "code" | "strike" | `link:${string}`;

const MAX_QUOTE_DEPTH = 3;
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?(.*)$/;
const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const LANGUAGE = /^[A-Za-z0-9_+#-]{1,32}$/;

export function markdownToDoc(markdown: string): JSONContent {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const content = parseBlocks(lines, 0);
  return { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] };
}

function isBlockStart(line: string): boolean {
  return FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || LIST_ITEM.test(line);
}

function parseBlocks(lines: string[], depth: number): JSONContent[] {
  const blocks: JSONContent[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1];
      const body: string[] = [];
      i++;
      while (i < lines.length && !new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`).test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      i++; // closing fence (or end of input)
      const text = body.join("\n");
      const language = LANGUAGE.test(fence[2]) ? fence[2] : null;
      blocks.push({
        type: "codeBlock",
        attrs: { language },
        ...(text.length > 0 ? { content: [{ type: "text", text }] } : {}),
      });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const inline = parseInline(heading[2] ?? "");
      blocks.push({
        type: "heading",
        attrs: { level: Math.min(heading[1].length, 3) },
        ...(inline.length > 0 ? { content: inline } : {}),
      });
      i++;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: "horizontalRule" });
      i++;
      continue;
    }

    if (QUOTE.test(line) && depth < MAX_QUOTE_DEPTH) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        inner.push(QUOTE.exec(lines[i])![1]);
        i++;
      }
      const content = parseBlocks(inner, depth + 1);
      blocks.push({ type: "blockquote", content: content.length > 0 ? content : [{ type: "paragraph" }] });
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item && item[1].length <= 3) {
      const [list, next] = parseList(lines, i);
      blocks.push(list);
      i = next;
      continue;
    }

    // Paragraph: consecutive lines until a blank line or another block starts.
    const paragraph: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() !== "" && !isBlockStart(lines[i])) {
      paragraph.push(lines[i]);
      i++;
    }
    blocks.push(paragraphFromLines(paragraph));
  }
  return blocks;
}

function paragraphFromLines(lines: string[]): JSONContent {
  const content: JSONContent[] = [];
  lines.forEach((raw, index) => {
    const line = raw.trim().replace(/\\$/, "").trimEnd();
    if (index > 0) content.push({ type: "hardBreak" });
    for (const node of parseInline(line)) content.push(node); // no spread: lines can yield huge arrays
  });
  while (content.length > 0 && content[content.length - 1].type === "hardBreak") content.pop();
  return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
}

function isOrdered(marker: string): boolean {
  return /\d/.test(marker[0]);
}

function listNode(ordered: boolean, start: number, items: JSONContent[]): JSONContent {
  return ordered
    ? { type: "orderedList", attrs: { start }, content: items }
    : { type: "bulletList", content: items };
}

/** Parses a list starting at `start`. Items indented by 2+ spaces form one nested list level. */
function parseList(lines: string[], start: number): [JSONContent, number] {
  const first = LIST_ITEM.exec(lines[start])!;
  const ordered = isOrdered(first[2]);
  const startNumber = ordered ? Math.min(Number.parseInt(first[2], 10), 999_999_999) : 1;

  type Item = { lines: string[]; nested: { ordered: boolean; start: number; items: string[][] } | null };
  const items: Item[] = [];
  let i = start;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      // A blank line ends the list unless the next item continues it.
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === "") j++;
      const next = j < lines.length ? LIST_ITEM.exec(lines[j]) : null;
      if (next && (next[1].length >= 2 || isOrdered(next[2]) === ordered)) {
        i = j;
        continue;
      }
      break;
    }
    const match = LIST_ITEM.exec(line);
    if (match && match[1].length < 2) {
      if (isOrdered(match[2]) !== ordered) break;
      items.push({ lines: [match[3]], nested: null });
      i++;
      continue;
    }
    if (match && items.length > 0) {
      const current = items[items.length - 1];
      const nestedOrdered = isOrdered(match[2]);
      if (!current.nested || current.nested.ordered !== nestedOrdered) {
        if (current.nested) break;
        current.nested = {
          ordered: nestedOrdered,
          start: nestedOrdered ? Math.min(Number.parseInt(match[2], 10), 999_999_999) : 1,
          items: [],
        };
      }
      current.nested.items.push([match[3]]);
      i++;
      continue;
    }
    if (isBlockStart(line) || items.length === 0) break;
    // Continuation line: joins the latest item (or nested item) with a hard break.
    const current = items[items.length - 1];
    const nestedItems = current.nested?.items;
    if (nestedItems && nestedItems.length > 0) nestedItems[nestedItems.length - 1].push(line);
    else current.lines.push(line);
    i++;
  }

  const content = items.map((item) => {
    const children: JSONContent[] = [paragraphFromLines(item.lines)];
    if (item.nested) {
      children.push(
        listNode(
          item.nested.ordered,
          item.nested.start,
          item.nested.items.map((nested) => ({ type: "listItem", content: [paragraphFromLines(nested)] })),
        ),
      );
    }
    return { type: "listItem", content: children };
  });
  return [listNode(ordered, startNumber, content), i];
}

// --- inline -----------------------------------------------------------------

const ESCAPABLE = /[\\`*_{}[\]()#+\-.!>~|]/;

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}]/u.test(char);
}

/** Finds the closing delimiter for an emphasis run starting at `from`. */
function findClose(text: string, delimiter: string, from: number): number {
  let j = from;
  while (j < text.length) {
    if (text[j] === "\\") {
      j += 2;
      continue;
    }
    if (text[j] === "`") {
      const end = text.indexOf("`", j + 1);
      if (end === -1) return -1;
      j = end + 1;
      continue;
    }
    if (text.startsWith(delimiter, j)) {
      const single = delimiter.length === 1;
      const doubled = single && text[j + 1] === delimiter; // "**" inside "*...*" is not a closer
      const before = text[j - 1];
      const after = text[j + delimiter.length];
      const flanks = before !== undefined && !/\s/.test(before);
      const intraword = delimiter[0] === "_" && isWordChar(after);
      if (!doubled && flanks && !intraword && j > from) return j;
      if (doubled) {
        j += 2;
        continue;
      }
    }
    j++;
  }
  return -1;
}

export function parseInline(text: string, marks: Mark[] = []): JSONContent[] {
  const out: JSONContent[] = [];
  // Once a search for a closing delimiter fails from some position, later searches for the
  // same delimiter cannot succeed either. Remembering that keeps parsing linear-ish on
  // adversarial input such as thousands of unmatched "*".
  const failedFrom = new Map<string, number>();
  const linkCache: LinkCache = { close: -1, paren: -1 };
  let buffer = "";
  const flush = () => {
    if (buffer) push(out, buffer, marks);
    buffer = "";
  };

  let i = 0;
  while (i < text.length) {
    const char = text[i];

    if (char === "\\" && i + 1 < text.length && ESCAPABLE.test(text[i + 1])) {
      buffer += text[i + 1];
      i += 2;
      continue;
    }

    if (char === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        push(out, text.slice(i + 1, end), ["code"]);
        i = end + 1;
        continue;
      }
    }

    if (char === "[" && text[i - 1] !== "!" && !marks.some((mark) => mark.startsWith("link:"))) {
      const link = findLink(text, i, linkCache);
      if (link) {
        flush();
        for (const node of parseInline(link.label, [...marks, `link:${link.href}`])) out.push(node);
        i = link.end;
        continue;
      }
    }

    if (char === "~" && text[i + 1] === "~" && !marks.includes("strike")) {
      const after = text[i + 2];
      const known = failedFrom.get("~~");
      if (after !== undefined && !/\s/.test(after) && (known === undefined || i + 2 < known)) {
        const close = findClose(text, "~~", i + 2);
        if (close === -1) failedFrom.set("~~", Math.min(known ?? i + 2, i + 2));
        else {
          flush();
          for (const node of parseInline(text.slice(i + 2, close), [...marks, "strike"])) out.push(node);
          i = close + 2;
          continue;
        }
      }
      buffer += "~~";
      i += 2;
      continue;
    }

    if (char === "*" || char === "_") {
      const double = text[i + 1] === char;
      const delimiter = double ? char + char : char;
      const after = text[i + delimiter.length];
      const opens =
        after !== undefined && !/\s/.test(after) && !(char === "_" && isWordChar(text[i - 1]));
      const mark: Mark = double ? "bold" : "italic";
      // A mark that is already active stays literal, which bounds nesting depth.
      const searchFrom = i + delimiter.length;
      const known = failedFrom.get(delimiter);
      if (opens && !marks.includes(mark) && (known === undefined || searchFrom < known)) {
        const close = findClose(text, delimiter, searchFrom);
        if (close === -1) failedFrom.set(delimiter, Math.min(known ?? searchFrom, searchFrom));
        if (close !== -1) {
          flush();
          const inner = text.slice(i + delimiter.length, close);
          for (const node of parseInline(inner, [...marks, mark])) out.push(node);
          i = close + delimiter.length;
          continue;
        }
      }
      // Literal run of delimiters.
      buffer += delimiter;
      i += delimiter.length;
      continue;
    }

    buffer += char;
    i++;
  }
  flush();
  return mergeText(out);
}

/** Last "]" / ")" positions found; reused so many "[" on one line stay linear (-1: not searched, Infinity: none). */
type LinkCache = { close: number; paren: number };

/** Matches "[label](href)" at `start`; returns null unless the href is a safe absolute URL. */
function findLink(text: string, start: number, cache: LinkCache): { label: string; href: string; end: number } | null {
  if (cache.close <= start) cache.close = text.indexOf("]", start + 1) === -1 ? Infinity : text.indexOf("]", start + 1);
  const close = cache.close;
  if (close === Infinity || close <= start + 1 || text[close + 1] !== "(") return null;
  if (text.lastIndexOf("[", close - 1) !== start) return null; // no nested brackets
  if (cache.paren < close + 2) cache.paren = text.indexOf(")", close + 2) === -1 ? Infinity : text.indexOf(")", close + 2);
  const end = cache.paren;
  if (end === Infinity) return null;
  const href = text.slice(close + 2, end).trim();
  return isSafeHref(href) ? { label: text.slice(start + 1, close), href, end: end + 1 } : null;
}

function toMark(mark: Mark): { type: string; attrs?: { href: string } } {
  return mark.startsWith("link:") ? { type: "link", attrs: { href: mark.slice(5) } } : { type: mark };
}

function push(out: JSONContent[], text: string, marks: Mark[]) {
  if (!text) return;
  out.push(marks.length > 0 ? { type: "text", text, marks: marks.map(toMark) } : { type: "text", text });
}

function sameMarks(a: JSONContent, b: JSONContent): boolean {
  return JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? []);
}

function mergeText(nodes: JSONContent[]): JSONContent[] {
  const merged: JSONContent[] = [];
  for (const node of nodes) {
    const last = merged[merged.length - 1];
    if (last && last.type === "text" && node.type === "text" && sameMarks(last, node)) {
      merged[merged.length - 1] = { ...last, text: (last.text ?? "") + (node.text ?? "") };
    } else {
      merged.push(node);
    }
  }
  return merged;
}
