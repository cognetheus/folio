import { z } from "zod";
import type { JSONContent } from "./types";

export const TITLE_MAX = 200;
/**
 * The database rejects content whose jsonb text form exceeds 2 MB. jsonb text adds
 * whitespace that JSON.stringify omits, so the app enforces a lower limit with margin.
 */
export const CONTENT_MAX_BYTES = Math.floor(1.7 * 1024 * 1024);

export const titleSchema = z
  .string()
  .trim()
  .min(1, "Title cannot be empty.")
  .max(TITLE_MAX, `Title must be at most ${TITLE_MAX} characters.`);

export const documentIdSchema = z.uuid("Invalid document id.");

export const emailSchema = z.email("Enter a valid email address.").trim().toLowerCase();

export const contentSchema = z
  .object({ type: z.literal("doc"), content: z.array(z.record(z.string(), z.unknown())).optional() })
  .passthrough()
  .refine((doc) => byteLength(JSON.stringify(doc)) <= CONTENT_MAX_BYTES, {
    message: "Document is larger than the 1.7 MB limit.",
  });

export const versionSchema = z.number().int().min(1);

export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };
