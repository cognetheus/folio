import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { AUTH_COOKIE_OPTIONS, getSupabaseConfig } from "@/lib/env";

/**
 * Supabase client bound to the current user's session cookies.
 * Every query runs as that user, so PostgreSQL RLS is the security boundary.
 * Never use a service-role/secret key here.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabaseConfig();
  return createServerClient(url, publishableKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component: cookies are read-only there.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

export interface SessionUser {
  id: string;
  email: string;
  /** From the verified token's user metadata (set when the account is provisioned). */
  displayName: string | null;
}

/**
 * The signed-in user, or null. Cached per request.
 *
 * Uses getClaims(), which verifies the session JWT's signature against the project's published
 * signing keys (fetched once and cached), so most requests need no round trip to the Auth server.
 * Projects that still use a symmetric JWT secret (the local Docker stack) fall back to an Auth server
 * check inside getClaims(). Authorization is unaffected: PostgREST verifies the same JWT and RLS decides.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  const metadata = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const displayName = typeof metadata.display_name === "string" && metadata.display_name.trim() ? metadata.display_name : null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "", displayName };
});
