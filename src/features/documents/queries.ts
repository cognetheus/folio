import "server-only";
import { cache } from "react";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import type {
  CurrentUser,
  DocumentRole,
  DocumentFilter,
  DocumentRecord,
  DocumentSummary,
  JSONContent,
} from "./types";

type OwnerRow = { id: string; display_name: string; email: string } | null;

type DocumentRow = {
  id: string;
  title: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
  owner: OwnerRow;
  /** RLS returns only the caller's own share row to a collaborator (owners get all rows). */
  shares?: { recipient_id: string; role: string }[] | null;
};

const SUMMARY_COLUMNS =
  "id, title, owner_id, created_at, updated_at, owner:profiles!documents_owner_id_fkey(id, display_name, email), shares:document_shares(recipient_id, role)";

function roleFor(row: DocumentRow, userId: string): DocumentRole {
  if (row.owner_id === userId) return "owner";
  const share = row.shares?.find((s) => s.recipient_id === userId);
  return share?.role === "editor" ? "editor" : "viewer";
}

function toSummary(row: DocumentRow, userId: string): DocumentSummary {
  return {
    role: roleFor(row, userId),
    id: row.id,
    title: row.title,
    ownerId: row.owner_id,
    ownerName: row.owner?.display_name ?? "Unknown",
    ownerEmail: row.owner?.email ?? "",
    isOwner: row.owner_id === userId,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The signed-in user with their profile, or null. Cached per request. */
export const getViewer = cache(async (): Promise<CurrentUser | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("display_name, email")
    .eq("id", user.id)
    .maybeSingle();
  return {
    id: user.id,
    email: data?.email ?? user.email ?? "",
    displayName: data?.display_name ?? user.email ?? "You",
  };
});

/** Documents visible to the current user (RLS decides visibility). */
export async function listDocuments(filter: DocumentFilter = "all"): Promise<DocumentSummary[]> {
  const viewer = await getViewer();
  if (!viewer) return [];
  const supabase = await createClient();
  let query = supabase
    .from("documents")
    .select(SUMMARY_COLUMNS)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (filter === "owned") query = query.eq("owner_id", viewer.id);
  if (filter === "shared") query = query.neq("owner_id", viewer.id);
  const { data, error } = await query;
  if (error) throw new Error(`Failed to load documents: ${error.message}`);
  return ((data ?? []) as unknown as DocumentRow[]).map((row) => toSummary(row, viewer.id));
}

/** A single document, or null if it does not exist or the user has no access. */
export async function getDocument(id: string): Promise<DocumentRecord | null> {
  const viewer = await getViewer();
  if (!viewer) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documents")
    .select(`${SUMMARY_COLUMNS}, content, version`)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as DocumentRow & { content: JSONContent; version: number };
  return { ...toSummary(row, viewer.id), content: row.content, version: row.version };
}
