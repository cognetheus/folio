# Folio shared contracts (for parallel implementation)

## Architecture rule
All Supabase access is server-side. Client components NEVER import `@supabase/*`.
They call Server Actions (below). Server Components call `src/features/documents/queries.ts`.
RLS + SECURITY DEFINER RPCs in `supabase/migrations/20261207094500_folio_core.sql` are the security boundary.

## Server-side API (already implemented; do not change signatures without telling the lead)
- `@/features/documents/queries`: `getViewer(): CurrentUser|null`, `listDocuments(filter: "all"|"owned"|"shared"): DocumentSummary[]`, `getDocument(id): DocumentRecord|null`
- `@/features/documents/actions` ("use server"): `createDocumentAction(title?)`, `renameDocumentAction(id, title)`, `saveDocumentAction(id, content, expectedVersion)` -> `{version, updatedAt}` | code `version_conflict`, `deleteDocumentAction(id)`
- `@/features/sharing/actions`: `listCollaboratorsAction(id)`, `shareDocumentAction(id, email)`, `revokeShareAction(id, recipientId)` — all return the updated `Collaborator[]`
- `@/features/imports/actions`: `importTextFileAction(formData with "file")` -> `{id}`
- `@/features/imports/text-import`: `parseTextImport(name, bytes)`, `IMPORT_ACCEPT`, `IMPORT_MAX_BYTES` (512 KB)
- `@/features/auth/actions`: `signInAction(prev, formData{email,password})`, `signInDemoAction(prev, formData{user: "alice"|"bob"|"charlie"})`, `signOutAction()`
- `@/features/auth/demo-users`: `DEMO_USERS`
- All actions return `ActionResult<T>` = `{ok:true,data}` | `{ok:false, code, error}` (`@/features/documents/types`).

## Authorization rules
Owner: read, edit content, rename, share, revoke, delete. Collaborator: read + edit content only (no rename/share/revoke/delete).
Others: nothing (RPCs return `not_found`).

## Routes
- `/login` — public. `/` — workspace, `?view=all|owned|shared`. `/documents/[id]` — editor. `/api/health` — health.
- `src/proxy.ts` redirects unauthenticated users to `/login`.

## Component contracts
- `@/features/sharing/share-dialog` exports `ShareDialog({ documentId, isOwner, ownerName, ownerEmail })` — a self-contained client component that renders its own "Share" trigger button and dialog. Owned by UI agent.
- `@/features/editor/document-editor` exports `DocumentEditor({ document: DocumentRecord, viewer: CurrentUser })` — client component: title, toolbar, editor, save state. Owned by editor agent.
- `@/components/attribution` exports `CognetheusAttribution({ className? })` — "Developed by Cognetheus" link to https://cognetheus.dev. Owned by UI agent.

## Design tokens (src/app/globals.css, Tailwind v4 @theme)
Colors: `paper, surface, sunk, line, line-strong, ink, ink-muted, ink-faint, accent, accent-hover, accent-soft, danger, danger-soft, success` (use as `bg-paper`, `text-ink-muted`, `border-line`, ...).
Fonts: `font-sans` (Hanken Grotesk, UI) and `font-serif` (Literata, document text + titles). Document content uses `.folio-prose`.
Radii: `rounded-sm|md|lg` (4/6/10). Shadows: `shadow-page`, `shadow-pop`.
Rules: sentence case, no all-caps labels, no gradients, no decorative animation, no '→' in buttons, no nonfunctional controls. Visible focus. Responsive to 375px.
