import type { ErrorCode } from "./types";

const KNOWN: ErrorCode[] = [
  "not_authenticated",
  "not_found",
  "forbidden",
  "invalid_title",
  "invalid_content",
  "content_too_large",
  "invalid_recipient",
  "version_conflict",
];

const FRIENDLY: Record<ErrorCode, string> = {
  not_authenticated: "Your session has expired. Sign in again.",
  not_found: "This document does not exist or you do not have access to it.",
  forbidden: "Only the document owner can do that.",
  invalid_title: "Title must be between 1 and 200 characters.",
  invalid_content: "The document content is not valid.",
  content_too_large: "The document is larger than the 2 MB limit.",
  invalid_recipient: "No Folio user has that email address.",
  version_conflict: "This document was changed elsewhere. Reload to get the latest version.",
  invalid_file: "The file could not be imported.",
  unknown: "Something went wrong. Please try again.",
};

/** Maps a PostgREST/RPC error (message is a stable machine key) to the app error contract. */
export function mapDbError(error: { message?: string; details?: string | null } | null | undefined): {
  code: ErrorCode;
  error: string;
} {
  const key = (error?.message ?? "").trim() as ErrorCode;
  if (KNOWN.includes(key)) {
    return { code: key, error: error?.details || FRIENDLY[key] };
  }
  return { code: "unknown", error: FRIENDLY.unknown };
}

export function friendly(code: ErrorCode): string {
  return FRIENDLY[code];
}
