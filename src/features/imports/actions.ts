"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mapDbError } from "@/features/documents/errors";
import { normalizeContent } from "@/features/documents/content-schema";
import type { ActionResult } from "@/features/documents/types";
import { parseDocxImport } from "./docx-import";
import { DOCX, DOCX_IMPORT_MAX_BYTES, DOCX_TOO_LARGE, parseImportFile } from "./parse-import";
import { IMPORT_MAX_BYTES } from "./text-import";

export type ImportActionData = { id: string; title?: string; warnings?: string[] };

/**
 * Imports a UTF-8 .txt, .md or .markdown file, or a Word .docx file, as a new document owned
 * by the current user. The file is validated again on the server; the original bytes are not
 * stored. Nothing is created when validation or conversion fails.
 */
export async function importTextFileAction(formData: FormData): Promise<ActionResult<ImportActionData>> {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, code: "invalid_file", error: "Choose a .txt, .md or .docx file to import." };
  }
  const isDocx = DOCX.test(file.name.trim());
  if (isDocx && file.size > DOCX_IMPORT_MAX_BYTES) {
    return { ok: false, code: "invalid_file", error: DOCX_TOO_LARGE };
  }
  if (!isDocx && file.size > IMPORT_MAX_BYTES) {
    return { ok: false, code: "invalid_file", error: "The file is larger than the 512 KB import limit." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = isDocx ? await parseDocxImport(file.name, bytes) : parseImportFile(file.name, bytes);
  if (!parsed.ok) return { ok: false, code: "invalid_file", error: parsed.error };
  // Defense in depth: the converted document must be valid for the editor schema. The minimal
  // parser output is stored (not the schema-normalized copy) so optional attributes stay unset.
  if (!normalizeContent(parsed.content).ok) {
    return { ok: false, code: "invalid_file", error: "The file could not be converted." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_document", {
    p_title: parsed.title,
    p_content: parsed.content,
  });
  if (error || !data) return { ok: false, ...mapDbError(error) };
  revalidatePath("/");
  const warnings: string[] = "warnings" in parsed ? (parsed.warnings as string[]) : [];
  return {
    ok: true,
    data: { id: (data as { id: string }).id, title: parsed.title, ...(warnings.length > 0 ? { warnings } : {}) },
  };
}
