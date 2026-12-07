import "server-only";

/**
 * Server-side Supabase configuration, read at request time.
 *
 * Supabase is only ever called from the server (Server Components, Server
 * Actions, Route Handlers, proxy). The browser never receives the Supabase URL
 * or key, so the same build works for Docker and Netlify without baking
 * environment-specific values into the client bundle.
 *
 * SUPABASE_URL                Base URL of the Supabase API (hosted) or the local gateway (Docker).
 * SUPABASE_PUBLISHABLE_KEY    Publishable (or legacy anon) key. RLS still applies.
 *
 * NEXT_PUBLIC_* names are accepted as fallbacks for convenience.
 */
export function getSupabaseConfig(): { url: string; publishableKey: string } {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_ANON_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      "Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (see .env.example).",
    );
  }
  return { url, publishableKey };
}

/** Stable cookie name so the session cookie does not depend on the Supabase hostname. */
export const AUTH_COOKIE_NAME = "sb-folio-auth-token";
