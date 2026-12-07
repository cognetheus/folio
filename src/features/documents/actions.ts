"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { normalizeContent } from "./content-schema";
import { mapDbError } from "./errors";
import { pageSettingsSchema, type PageSettings } from "./page-settings";
import type { ActionResult, JSONContent } from "./types";
import { contentSchema, documentIdSchema, titleSchema, versionSchema } from "./validation";

type DbDocument = { id: string; title: string; version: number; updated_at: string };

function invalid<T>(code: "invalid_title" | "invalid_content" | "not_found", error: string): ActionResult<T> {
  return { ok: false, code, error };
}

export async function createDocumentAction(
  title = "Untitled document",
): Promise<ActionResult<{ id: string }>> {
  const parsed = titleSchema.safeParse(title);
  if (!parsed.success) return invalid("invalid_title", parsed.error.issues[0].message);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_document", { p_title: parsed.data });
  if (error || !data) return { ok: false, ...mapDbError(error) };
  revalidatePath("/");
  return { ok: true, data: { id: (data as DbDocument).id } };
}

export async function renameDocumentAction(
  documentId: string,
  title: string,
): Promise<ActionResult<{ title: string; updatedAt: string }>> {
  if (!documentIdSchema.safeParse(documentId).success) return invalid("not_found", "Invalid document id.");
  const parsed = titleSchema.safeParse(title);
  if (!parsed.success) return invalid("invalid_title", parsed.error.issues[0].message);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rename_document", {
    p_document_id: documentId,
    p_title: parsed.data,
  });
  if (error || !data) return { ok: false, ...mapDbError(error) };
  const doc = data as DbDocument;
  revalidatePath("/");
  return { ok: true, data: { title: doc.title, updatedAt: doc.updated_at } };
}

/**
 * Saves editor content with optimistic concurrency.
 * Returns the new version on success; code "version_conflict" when stale.
 */
export async function saveDocumentAction(
  documentId: string,
  content: JSONContent,
  expectedVersion: number,
  pageSettings?: PageSettings | null,
): Promise<ActionResult<{ version: number; updatedAt: string }>> {
  if (!documentIdSchema.safeParse(documentId).success) return invalid("not_found", "Invalid document id.");
  let parsedSettings: PageSettings | null = null;
  if (pageSettings != null) {
    const result = pageSettingsSchema.safeParse(pageSettings);
    if (!result.success) return invalid("invalid_content", result.error.issues[0].message);
    parsedSettings = result.data as PageSettings;
  }
  const parsedContent = contentSchema.safeParse(content);
  if (!parsedContent.success) return invalid("invalid_content", parsedContent.error.issues[0].message);
  if (!versionSchema.safeParse(expectedVersion).success) return invalid("invalid_content", "Invalid version.");
  const normalized = normalizeContent(parsedContent.data);
  if (!normalized.ok) return invalid("invalid_content", "The document contains unsupported content.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_document", {
    p_document_id: documentId,
    p_content: normalized.content,
    p_expected_version: expectedVersion,
    // null keeps the stored page settings (also what the 3-argument callers relied on).
    p_page_settings: parsedSettings,
  });
  if (error || !data) return { ok: false, ...mapDbError(error) };
  const doc = data as DbDocument;
  return { ok: true, data: { version: doc.version, updatedAt: doc.updated_at } };
}

/** Current version of a document the caller can read; used to detect a stale cached editor page. */
export async function getDocumentVersionAction(documentId: string): Promise<ActionResult<{ version: number }>> {
  if (!documentIdSchema.safeParse(documentId).success) return invalid("not_found", "Invalid document id.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("documents").select("version").eq("id", documentId).maybeSingle();
  if (error) return { ok: false, ...mapDbError(error) };
  if (!data) return invalid("not_found", "This document does not exist or you do not have access to it.");
  return { ok: true, data: { version: (data as { version: number }).version } };
}

export async function deleteDocumentAction(documentId: string): Promise<ActionResult<null>> {
  if (!documentIdSchema.safeParse(documentId).success) return invalid("not_found", "Invalid document id.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_document", { p_document_id: documentId });
  if (error) return { ok: false, ...mapDbError(error) };
  revalidatePath("/");
  return { ok: true, data: null };
}
