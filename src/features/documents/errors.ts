import type { ErrorCode } from "./types";

const KNOWN: ErrorCode[] = [
  "not_authenticated",
  "not_found",
  "forbidden",
  "invalid_title",
  "invalid_content",
  "content_too_large",
  "invalid_recipient",
  "invalid_role",
  "version_conflict",
];

const FRIENDLY: Record<ErrorCode, string> = {
  not_authenticated: "Your session has expired. Sign in again.",
  not_found: "This document does not exist or you do not have access to it.",
  forbidden: "You don't have permission to do that.",
  invalid_title: "Title must be between 1 and 200 characters.",
  invalid_content: "The document content is not valid.",
  content_too_large: "The document is larger than the 2 MB limit.",
  invalid_recipient: "No Folio user has that email address.",
  invalid_role: "Choose either Viewer or Editor.",
  version_conflict: "This document was changed elsewhere. Reload to get the latest version.",
  invalid_file: "The file could not be imported.",
  unknown: "Something went wrong. Please try again.",
};

/** Maps a PostgREST/RPC error (message is a stable machine key) to the app error contract. */
export function mapDbError(
  error: { message?: string; details?: string | null; code?: string } | null | undefined,
): {
  code: ErrorCode;
  error: string;
} {
  const message = (error?.message ?? "").trim();
  const key = message as ErrorCode;
  if (KNOWN.includes(key)) {
    return { code: key, error: error?.details || FRIENDLY[key] };
  }
  if (isSessionError(error?.code, message)) {
    return { code: "not_authenticated", error: FRIENDLY.not_authenticated };
  }
  return { code: "unknown", error: FRIENDLY.unknown };
}

/**
 * An expired or missing session reaches PostgREST as the anon role, which has no EXECUTE grant on the RPCs
 * ("permission denied for function ..."), or is rejected earlier as an invalid JWT (PGRST301/PGRST303).
 */
function isSessionError(code: string | undefined, message: string): boolean {
  if (code === "PGRST301" || code === "PGRST302" || code === "PGRST303") return true;
  return /^permission denied for function /i.test(message) || /\bjwt\b/i.test(message);
}

export function friendly(code: ErrorCode): string {
  return FRIENDLY[code];
}
