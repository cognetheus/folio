import "server-only";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { documentExtensions, isSafeLinkHref } from "@/features/editor/extensions";
import { findFormattingViolation, sanitizeFormatting } from "@/features/editor/formatting/validation";
import type { JSONContent } from "./types";

const schema = getSchema(documentExtensions);

/**
 * Parses content against the editor schema. Unknown node/mark types and invalid
 * nesting are rejected; unknown attributes are dropped by re-serializing.
 * Formatting values (fonts, sizes, colours, alignment, link hrefs) outside the
 * allowlists in features/editor/formatting/constants are stripped rather than
 * rejected, so pasted content can't leave autosave stuck; the database
 * validator only ever sees allowlisted values.
 */
export function normalizeContent(
  content: unknown,
): { ok: true; content: JSONContent } | { ok: false } {
  try {
    const node = Node.fromJSON(schema, sanitizeFormatting(content) as Record<string, unknown>);
    node.check();
    if (node.type.name !== "doc") return { ok: false };
    let unsafeLink = false;
    node.descendants((child) => {
      if (child.marks.some((mark) => mark.type.name === "link" && !isSafeLinkHref(mark.attrs.href))) {
        unsafeLink = true;
      }
      return !unsafeLink;
    });
    // Defence in depth: nothing off-list may survive sanitising.
    const violation = findFormattingViolation(node.toJSON());
    if (unsafeLink || violation) {
      console.warn("[content-schema] rejected content:", violation ?? "unsafe link href");
      return { ok: false };
    }
    // ProseMirror attrs are null-prototype objects; React can't pass those to Client
    // Components or Server Actions, so return plain JSON.
    return { ok: true, content: JSON.parse(JSON.stringify(node.toJSON())) as JSONContent };
  } catch (error) {
    console.warn("[content-schema] rejected content:", error instanceof Error ? error.message : String(error));
    return { ok: false };
  }
}
