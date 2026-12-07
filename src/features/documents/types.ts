/** Tiptap/ProseMirror JSON document. Stored as-is in documents.content (jsonb). */
export type JSONContent = {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: JSONContent[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
  [key: string]: unknown;
};

export type DocumentFilter = "all" | "owned" | "shared";

/** The caller's access to a document. Enforced in the database; the UI only mirrors it. */
export type DocumentRole = "owner" | "editor" | "viewer";

/** Role granted to a collaborator. Owners are never stored as shares. */
export type ShareRole = "editor" | "viewer";

export interface DocumentSummary {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  /** True when the current user owns the document. */
  isOwner: boolean;
  /** The current user's role: owner, editor (can edit content) or viewer (read only). */
  role: DocumentRole;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRecord extends DocumentSummary {
  content: JSONContent;
  /** Page size, orientation, margins, border and background (defaults when never set). */
  pageSettings: import("./page-settings").PageSettings;
  /** Optimistic-concurrency version. Pass back as expectedVersion when saving. */
  version: number;
}

export interface Collaborator {
  id: string;
  displayName: string;
  email: string;
  role: ShareRole;
  grantedAt: string;
}

export interface CurrentUser {
  id: string;
  email: string;
  displayName: string;
}

export type ErrorCode =
  | "not_authenticated"
  | "not_found"
  | "forbidden"
  | "invalid_title"
  | "invalid_content"
  | "content_too_large"
  | "invalid_recipient"
  | "invalid_role"
  | "version_conflict"
  | "invalid_file"
  | "unknown";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; error: string };
