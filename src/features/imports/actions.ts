"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mapDbError } from "@/features/documents/errors";
import { normalizeContent } from "@/features/documents/content-schema";
import type { ActionResult } from "@/features/documents/types";
import { parseImportFile } from "./parse-import";
import { IMPORT_MAX_BYTES } from "./text-import";

/**
 * Imports a UTF-8 .txt, .md or .markdown file as a new document owned by the current user.
 * The file is validated again on the server; the original bytes are not stored.
 */
export async function importTextFileAction(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, code: "invalid_file", error: "Choose a .txt or .md file to import." };
  }
  if (file.size > IMPORT_MAX_BYTES) {
    return { ok: false, code: "invalid_file", error: "The file is larger than the 512 KB import limit." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parseImportFile(file.name, bytes);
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
  return { ok: true, data: { id: (data as { id: string }).id } };
}
