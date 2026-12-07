"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mapDbError } from "@/features/documents/errors";
import type { ActionResult, Collaborator } from "@/features/documents/types";
import { documentIdSchema, emailSchema } from "@/features/documents/validation";

type ShareRow = {
  recipient_id: string;
  created_at: string;
  recipient: { id: string; display_name: string; email: string } | null;
};

/** Collaborators of a document. RLS: owners see all shares, recipients see their own. */
export async function listCollaboratorsAction(documentId: string): Promise<ActionResult<Collaborator[]>> {
  if (!documentIdSchema.safeParse(documentId).success) {
    return { ok: false, code: "not_found", error: "Invalid document id." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_shares")
    .select("recipient_id, created_at, recipient:profiles!document_shares_recipient_id_fkey(id, display_name, email)")
    .eq("document_id", documentId)
    .order("created_at", { ascending: true });
  if (error) return { ok: false, ...mapDbError(error) };
  const rows = (data ?? []) as unknown as ShareRow[];
  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.recipient_id,
      displayName: r.recipient?.display_name ?? "Unknown",
      email: r.recipient?.email ?? "",
      grantedAt: r.created_at,
    })),
  };
}

/** Grants edit access by email. Owner-only (enforced in the database). Idempotent. */
export async function shareDocumentAction(
  documentId: string,
  recipientEmail: string,
): Promise<ActionResult<Collaborator[]>> {
  if (!documentIdSchema.safeParse(documentId).success) {
    return { ok: false, code: "not_found", error: "Invalid document id." };
  }
  const email = emailSchema.safeParse(recipientEmail);
  if (!email.success) return { ok: false, code: "invalid_recipient", error: email.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.rpc("share_document", {
    p_document_id: documentId,
    p_recipient_email: email.data,
  });
  if (error) return { ok: false, ...mapDbError(error) };
  revalidatePath("/");
  return listCollaboratorsAction(documentId);
}

/** Revokes a collaborator's access. Owner-only (enforced in the database). */
export async function revokeShareAction(
  documentId: string,
  recipientId: string,
): Promise<ActionResult<Collaborator[]>> {
  if (!documentIdSchema.safeParse(documentId).success || !documentIdSchema.safeParse(recipientId).success) {
    return { ok: false, code: "not_found", error: "Invalid id." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_document_share", {
    p_document_id: documentId,
    p_recipient_id: recipientId,
  });
  if (error) return { ok: false, ...mapDbError(error) };
  revalidatePath("/");
  return listCollaboratorsAction(documentId);
}
