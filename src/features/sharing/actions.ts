"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mapDbError } from "@/features/documents/errors";
import type { ActionResult, Collaborator, ShareRole } from "@/features/documents/types";
import { documentIdSchema, emailSchema } from "@/features/documents/validation";

const SHARE_ROLES: readonly ShareRole[] = ["editor", "viewer"];
const isShareRole = (value: unknown): value is ShareRole => SHARE_ROLES.includes(value as ShareRole);

type ShareRow = {
  recipient_id: string;
  role: string;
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
    .select("recipient_id, role, created_at, recipient:profiles!document_shares_recipient_id_fkey(id, display_name, email)")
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
      role: r.role === "viewer" ? "viewer" : "editor",
      grantedAt: r.created_at,
    })),
  };
}

/**
 * Grants access by email with a role (default editor). Owner-only (enforced in the database).
 * Sharing again with an existing collaborator updates their role.
 */
export async function shareDocumentAction(
  documentId: string,
  recipientEmail: string,
  role: ShareRole = "editor",
): Promise<ActionResult<Collaborator[]>> {
  if (!documentIdSchema.safeParse(documentId).success) {
    return { ok: false, code: "not_found", error: "Invalid document id." };
  }
  const email = emailSchema.safeParse(recipientEmail);
  if (!email.success) return { ok: false, code: "invalid_recipient", error: email.error.issues[0].message };
  if (!isShareRole(role)) return { ok: false, code: "invalid_role", error: "Choose either Viewer or Editor." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("share_document", {
    p_document_id: documentId,
    p_recipient_email: email.data,
    p_role: role,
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

/** Changes a collaborator's role. Owner-only (enforced in the database); takes effect on their next save. */
export async function updateShareRoleAction(
  documentId: string,
  recipientId: string,
  role: ShareRole,
): Promise<ActionResult<Collaborator[]>> {
  if (!documentIdSchema.safeParse(documentId).success || !documentIdSchema.safeParse(recipientId).success) {
    return { ok: false, code: "not_found", error: "Invalid id." };
  }
  if (!isShareRole(role)) return { ok: false, code: "invalid_role", error: "Choose either Viewer or Editor." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_share_role", {
    p_document_id: documentId,
    p_recipient_id: recipientId,
    p_role: role,
  });
  if (error) return { ok: false, ...mapDbError(error) };
  revalidatePath("/");
  return listCollaboratorsAction(documentId);
}
