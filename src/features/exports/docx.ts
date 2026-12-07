import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  TextRun,
  type IParagraphOptions,
  type IRunOptions,
  type ParagraphChild,
} from "docx";
import type { JSONContent } from "@/features/documents/types";
import { DEFAULT_PAGE_SETTINGS, pageDimensions, type PageSettings } from "@/features/documents/page-settings";

/**
 * Tiptap JSON -> Office Open XML (.docx) using the `docx` library. Runs in the browser and in Node.
 * Lost in conversion: code-block syntax language, list `start` other than 1 (Word restarts numbering per list
 * instance, but always from 1), and highlight colours become cell shading rather than Word's fixed highlight palette.
 */

const MM_TO_TWIP = 56.6929;
const twips = (mm: number) => Math.round(mm * MM_TO_TWIP);

const ALIGN = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
} as const;

const HEADINGS = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3 } as const;

const BORDER = { solid: BorderStyle.SINGLE, dashed: BorderStyle.DASHED, dotted: BorderStyle.DOTTED } as const;

const HEX = /^#?([0-9a-f]{6})$/i;
function hex(value: unknown): string | undefined {
  const match = typeof value === "string" ? HEX.exec(value.trim()) : null;
  return match ? match[1].toUpperCase() : undefined;
}

/** First family of a CSS font stack, unquoted: `"Georgia", serif` -> `Georgia`. */
export function firstFontFamily(stack: unknown): string | undefined {
  if (typeof stack !== "string") return undefined;
  const first = stack.split(",")[0]?.trim().replace(/^["']|["']$/g, "");
  return first || undefined;
}

/** CSS px -> Word half-points (1px = 0.75pt). */
function halfPoints(size: unknown): number | undefined {
  const px = typeof size === "string" ? Number.parseFloat(size) : NaN;
  return Number.isFinite(px) && px > 0 ? Math.round(px * 0.75 * 2) : undefined;
}

type Ctx = { italic?: boolean; code?: boolean };

function runOptions(node: JSONContent, ctx: Ctx): IRunOptions {
  const marks = node.marks ?? [];
  const has = (type: string) => marks.some((mark) => mark.type === type);
  const style = marks.find((mark) => mark.type === "textStyle")?.attrs ?? {};
  const highlight = marks.find((mark) => mark.type === "highlight");
  const fill = highlight ? (hex(highlight.attrs?.color) ?? "FEF08A") : undefined;
  const code = ctx.code || has("code");
  return {
    text: node.text ?? "",
    bold: has("bold") || undefined,
    italics: has("italic") || ctx.italic || undefined,
    underline: has("underline") || has("link") ? {} : undefined,
    strike: has("strike") || undefined,
    font: code ? "Courier New" : firstFontFamily(style.fontFamily),
    size: halfPoints(style.fontSize),
    color: hex(style.color) ?? (has("link") ? "0563C1" : undefined),
    shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
  };
}

function inline(nodes: JSONContent[] | undefined, ctx: Ctx): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const node of nodes ?? []) {
    if (node.type === "hardBreak") {
      out.push(new TextRun({ text: "", break: 1 }));
      continue;
    }
    if (node.type !== "text" || !node.text) continue;
    // Code blocks keep their newlines as line breaks.
    const lines = ctx.code ? node.text.split("\n") : [node.text];
    const runs = lines.map((line, i) => new TextRun({ ...runOptions({ ...node, text: line }, ctx), break: i > 0 ? 1 : undefined }));
    const href = node.marks?.find((mark) => mark.type === "link")?.attrs?.href;
    if (typeof href === "string" && href) out.push(new ExternalHyperlink({ link: href, children: runs }));
    else out.push(...runs);
  }
  return out;
}

type ListCtx = { reference: string; level: number; instance: number };

class Builder {
  paragraphs: Paragraph[] = [];
  private listInstance = 0;

  blocks(nodes: JSONContent[] | undefined, ctx: Ctx, quote = 0, list?: ListCtx) {
    for (const node of nodes ?? []) this.block(node, ctx, quote, list);
  }

  private para(options: IParagraphOptions, quote: number) {
    this.paragraphs.push(
      new Paragraph({
        ...options,
        ...(quote > 0 && !options.numbering
          ? {
              indent: { left: 720 * quote },
              border: { left: { style: BorderStyle.SINGLE, size: 12, color: "BFC5D2", space: 8 } },
            }
          : {}),
      }),
    );
  }

  private block(node: JSONContent, ctx: Ctx, quote: number, list?: ListCtx) {
    const align = ALIGN[node.attrs?.textAlign as keyof typeof ALIGN];
    const numbering = list ? { reference: list.reference, level: list.level, instance: list.instance } : undefined;
    switch (node.type) {
      case "paragraph":
        this.para({ children: inline(node.content, ctx), alignment: align, numbering }, quote);
        // Only the first paragraph of a list item carries the bullet.
        if (list) list = undefined;
        return;
      case "heading": {
        const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 3) as 1 | 2 | 3;
        this.para({ children: inline(node.content, ctx), heading: HEADINGS[level], alignment: align, numbering }, quote);
        return;
      }
      case "bulletList":
      case "orderedList": {
        const reference = node.type === "bulletList" ? "folio-bullets" : "folio-numbers";
        const level = list ? Math.min(list.level + 1, 8) : 0;
        const instance = ++this.listInstance;
        for (const item of node.content ?? []) {
          const [first, ...rest] = item.content ?? [];
          if (first) this.block(first, ctx, quote, { reference, level, instance });
          for (const child of rest) {
            if (child.type === "bulletList" || child.type === "orderedList") this.block(child, ctx, quote, { reference, level, instance });
            else this.block(child, ctx, quote + level + 1);
          }
        }
        return;
      }
      case "blockquote":
        this.blocks(node.content, { ...ctx, italic: true }, quote + 1);
        return;
      case "codeBlock":
        this.para(
          {
            children: inline(node.content, { ...ctx, code: true }),
            shading: { type: ShadingType.CLEAR, color: "auto", fill: "F3F4F6" },
          },
          quote,
        );
        return;
      case "horizontalRule":
        this.para({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "BFC5D2", space: 1 } } }, quote);
        return;
      default:
        if (node.content) this.blocks(node.content, ctx, quote, list);
    }
  }
}

const levels = (kind: "bullet" | "number") =>
  Array.from({ length: 9 }, (_, level) => ({
    level,
    format: kind === "bullet" ? LevelFormat.BULLET : LevelFormat.DECIMAL,
    text: kind === "bullet" ? ["•", "◦", "▪"][level % 3] : `%${level + 1}.`,
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
  }));

export interface DocxOptions {
  title: string;
  pageSettings?: PageSettings;
}

export function buildDocxDocument(doc: JSONContent, { title, pageSettings = DEFAULT_PAGE_SETTINGS }: DocxOptions): Document {
  const builder = new Builder();
  builder.blocks(doc.content, {});
  const { width, height } = pageDimensions(pageSettings);
  const { margins, border } = pageSettings;
  const borderStyle = border.style !== "none" ? BORDER[border.style] : undefined;
  const side = borderStyle
    ? { style: borderStyle, size: Math.round((border.width / 0.3528) * 8), color: hex(border.color) ?? "111337", space: Math.round(border.inset * 2.835) }
    : undefined;
  return new Document({
    title,
    creator: "Folio",
    numbering: {
      config: [
        { reference: "folio-bullets", levels: levels("bullet") },
        { reference: "folio-numbers", levels: levels("number") },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              // docx swaps width/height itself when orientation is landscape, so pass portrait numbers.
              width: twips(Math.min(width, height)),
              height: twips(Math.max(width, height)),
              orientation: pageSettings.orientation === "landscape" ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: { top: twips(margins.top), right: twips(margins.right), bottom: twips(margins.bottom), left: twips(margins.left) },
            borders: side ? { pageBorderTop: side, pageBorderRight: side, pageBorderBottom: side, pageBorderLeft: side } : undefined,
          },
        },
        children: builder.paragraphs.length > 0 ? builder.paragraphs : [new Paragraph({ children: [] })],
      },
    ],
  });
}

export function toDocx(doc: JSONContent, options: DocxOptions): Promise<Blob> {
  return Packer.toBlob(buildDocxDocument(doc, options));
}
