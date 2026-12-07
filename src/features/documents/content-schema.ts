import "server-only";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { documentExtensions } from "@/features/editor/extensions";
import type { JSONContent } from "./types";

const schema = getSchema(documentExtensions);

/**
 * Parses content against the editor schema. Unknown node/mark types and invalid
 * nesting are rejected; unknown attributes are dropped by re-serializing.
 */
export function normalizeContent(
  content: unknown,
): { ok: true; content: JSONContent } | { ok: false } {
  try {
    const node = Node.fromJSON(schema, content as Record<string, unknown>);
    node.check();
    if (node.type.name !== "doc") return { ok: false };
    // ProseMirror attrs are null-prototype objects; React can't pass those to Client
    // Components or Server Actions, so return plain JSON.
    return { ok: true, content: JSON.parse(JSON.stringify(node.toJSON())) as JSONContent };
  } catch (error) {
    console.warn("[content-schema] rejected content:", error instanceof Error ? error.message : String(error));
    return { ok: false };
  }
}
