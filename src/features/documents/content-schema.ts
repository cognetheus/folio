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
    return { ok: true, content: node.toJSON() as JSONContent };
  } catch {
    return { ok: false };
  }
}
