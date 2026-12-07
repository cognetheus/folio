export const dynamic = "force-dynamic";

/** Liveness probe for Docker/Netlify. Does not touch the database. */
export function GET() {
  return Response.json({ status: "ok", service: "folio" });
}
