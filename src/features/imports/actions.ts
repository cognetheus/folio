"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mapDbError } from "@/features/documents/errors";
import type { ActionResult } from "@/features/documents/types";
import { IMPORT_MAX_BYTES, parseTextImport } from "./text-import";

/**
 * Imports a UTF-8 .txt file as a new document owned by the current user.
 * The file is validated again on the server; the original bytes are not stored.
 */
export async function importTextFileAction(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, code: "invalid_file", error: "Choose a .txt file to import." };
  }
  if (file.size > IMPORT_MAX_BYTES) {
    return { ok: false, code: "invalid_file", error: "The file is larger than the 512 KB import limit." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parseTextImport(file.name, bytes);
  if (!parsed.ok) return { ok: false, code: "invalid_file", error: parsed.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_document", {
    p_title: parsed.title,
    p_content: parsed.content,
  });
  if (error || !data) return { ok: false, ...mapDbError(error) };
  revalidatePath("/");
  return { ok: true, data: { id: (data as { id: string }).id } };
}
