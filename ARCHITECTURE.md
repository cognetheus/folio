# Folio architecture

Folio is a small document editor with asynchronous sharing: create, rename, format, save and reopen documents, set the page size, orientation and margins, import `.txt`, Markdown and Word files, export text, Markdown, Word or PDF (print), and share with another user as an editor or a viewer. Real-time co-editing is deliberately out of scope.

## System overview

Folio is a modular monolith: one Next.js application (UI and server code) plus Supabase for Postgres and Auth. The browser talks only to Next.js. All Supabase calls happen on the server, using the signed-in user's session, so Postgres row-level security (RLS) is the security boundary.

```mermaid
flowchart LR
  B[Browser<br/>React + Tiptap] -- "HTML / RSC, Server Actions<br/>(HttpOnly session cookie)" --> N[Next.js 16 app<br/>Server Components, Server Actions, proxy.ts]
  N -- "supabase-js with the user's JWT<br/>+ publishable key" --> G{{Supabase API}}
  G -- /auth/v1 --> A[GoTrue Auth]
  G -- /rest/v1 --> R[PostgREST]
  R --> P[(Postgres<br/>RLS + SECURITY DEFINER RPCs)]
  A --> P
  S[scripts/provision-demo.mjs<br/>admin key, provisioning only] -.-> G
```

| Environment | Next.js runs on | Supabase API | Database |
| --- | --- | --- | --- |
| Hosted | Netlify (Next.js runtime, serverless functions) | Supabase cloud project `kguxhvtwcviulfsczgjw` (named `folio`) | Supabase Postgres |
| Local (Docker Compose) | `app` container (Next.js standalone server) | `gateway` container (nginx) routing `/auth/v1` to GoTrue and `/rest/v1` to PostgREST | `supabase/postgres` container with a named volume |

The same application image works in both environments: Supabase settings are read at request time on the server (`src/lib/env.ts`), and nothing environment-specific is baked into the client bundle.

## Data model

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "trigger creates"
  PROFILES ||--o{ DOCUMENTS : owns
  DOCUMENTS ||--o{ DOCUMENT_SHARES : "shared via"
  PROFILES ||--o{ DOCUMENT_SHARES : "recipient"
  PROFILES ||--o{ DOCUMENT_SHARES : "granted_by"

  PROFILES {
    uuid id PK "= auth.users.id"
    text email UK
    text display_name
    timestamptz created_at
  }
  DOCUMENTS {
    uuid id PK
    uuid owner_id FK
    text title "1-200 chars"
    jsonb content "Tiptap JSON, validated, <= 2 MB"
    int version "optimistic concurrency"
    text seed_key UK "stable id for demo seeds (nullable)"
    jsonb page_settings "page size, orientation, margins, border, background (null = A4 portrait)"
    timestamptz created_at
    timestamptz updated_at
  }
  DOCUMENT_SHARES {
    uuid document_id PK,FK
    uuid recipient_id PK,FK
    uuid granted_by FK
    text role "editor | viewer"
    timestamptz created_at
  }
```

Migrations (applied in order, all non-destructive):

| File | Purpose |
| --- | --- |
| `20261207094500_folio_core.sql` | Schema, RLS, RPCs |
| `20261207100500_harden_demo_and_profiles.sql` | Demo credential guard, narrower profile policy |
| `20261207104000_save_retry_and_profile_sync.sql` | Idempotent retried saves, profile email sync, robust new-user trigger |
| `20261207112000_roles_validation_seeds.sql` | Viewer/editor roles, `set_share_role`, nested content validation in SQL, `seed_key` |
| `20261207113000_formatting_allowlist.sql` | Allowlisted alignment, font, colour and highlight formatting; strict link attributes |
| `20261207120000_page_settings.sql` | `documents.page_settings`, `private.assert_valid_page_settings`, 4-argument `save_document` (`p_page_settings default null`, so the 3-argument call still works and keeps stored settings) |

## Authentication

- Supabase Auth with email and password. Public sign-up is disabled (hosted: `auth.enable_signup = false`; Docker: `GOTRUE_DISABLE_SIGNUP=true`).
- Three demo accounts are created through the Auth Admin API by `scripts/provision-demo.mjs`, which is idempotent: it creates missing users and verifies existing ones by signing in. It never resets passwords (they are locked by a trigger). Seed documents are found by `seed_key`, so a reviewer renaming one doesn't cause it to be recreated.
- Sign-in runs in a Server Action (`src/features/auth/actions.ts`). `@supabase/ssr` stores the session in an HttpOnly, SameSite=Lax cookie (Secure in production) with a fixed name, so it doesn't depend on the Supabase hostname.
- `src/proxy.ts` (Next.js 16's replacement for middleware) refreshes the session and redirects signed-out requests to `/login`.
- Sessions are checked with `getClaims()`, which verifies the JWT signature locally against the project's published ES256 signing keys (cached), instead of calling the Auth server on every request. The local Docker stack signs with a shared secret, so there `getClaims()` falls back to an Auth server check. Data access is unaffected: PostgREST verifies the same JWT and RLS decides. A signed-out token is no longer sent (the cookie is cleared); an access token itself stays valid until it expires (one hour).
- Sign-out uses local scope, so one reviewer signing out doesn't end other reviewers' sessions on the same shared demo account.
- A trigger on `auth.users` blocks password and email changes for the three demo accounts, so nobody can lock other reviewers out.

## Authorization

| Action | Owner | Editor | Viewer | Anyone else |
| --- | --- | --- | --- | --- |
| Read document, export | yes | yes | yes | no (`not_found`) |
| Edit content and page setup (`save_document`) | yes | yes | no (`forbidden`) | no (`not_found`) |
| Rename | yes | no (`forbidden`) | no (`forbidden`) | no (`not_found`) |
| Share, change role (`set_share_role`), revoke | yes | no (`forbidden`) | no (`forbidden`) | no (`not_found`) |
| Delete | yes | no (`forbidden`) | no (`forbidden`) | no (`not_found`) |

Roles are stored on `document_shares.role` (`editor` or `viewer`; shares that existed before roles became `editor`). `private.document_role()` resolves the caller's role inside the RPCs. A role change takes effect on the next request: an editor who was downgraded while the document was open gets `forbidden` on the next save, and the editor keeps their unsaved text recoverable. The UI hides editing controls for viewers, but that is presentation only; the database is the enforcement point.

How it is enforced:

- **RLS on every table.** Clients have only `SELECT` grants. The policies allow owners and recipients to read documents, owners and recipients to read share rows, and self plus owner/collaborator pairs to read profiles.
- **No direct writes.** `INSERT`, `UPDATE` and `DELETE` are revoked from `anon` and `authenticated`. Every mutation goes through a `SECURITY DEFINER` RPC (`create_document`, `rename_document`, `save_document`, `share_document`, `revoke_document_share`, `delete_document`) that:
  - checks `auth.uid()` explicitly;
  - uses `set search_path = ''`;
  - validates its input;
  - is executable only by `authenticated`.
- **No recursive policies.** The helper functions live in a `private` schema that the Data API doesn't expose.
- **Existence isn't leaked.** For a user without access, a document is indistinguishable from a missing one (`not_found`). The editor route renders the same not-found page in both cases.
- **Tested with real sessions.** `tests/integration/authorization.test.ts` checks these rules with real Alice, Bob and Charlie sessions against the publishable key, which is exactly what an attacker holding the public key could do.

## Editor and document representation

- Tiptap v3 (`StarterKit`: headings 1–3, bold, italic, underline, bullet and numbered lists, undo/redo), plus a placeholder. Links are disabled because there is no link UI.
- Content is stored as Tiptap/ProseMirror JSON in `documents.content` (`jsonb`), never as HTML.
- The server normalizes every save against the editor schema (`src/features/documents/content-schema.ts`, `Node.fromJSON(...).check()`):
  - unknown node or mark types are rejected;
  - unknown attributes are dropped;
  - formatting values outside the allowlists (fonts, sizes, colours, alignment) and unsafe link addresses are removed.
- **The database validates again**, so a direct API call can't bypass the app: `private.assert_valid_content` walks the whole tree in SQL (used by `create_document` and `save_document`). It enforces node and mark allowlists, attribute keys and values per type, parent/child placement, non-empty text, a depth limit of 40, a 100,000-node cap and the 2 MB size limit. Links must be `http`, `https` or `mailto`, with fixed `target` and `rel`. The allowlists mirror `src/features/editor/formatting/constants.ts`; changing one needs a matching migration.
- The editor route applies the same check when loading. A document written outside the app with unsupported content is not opened, so the editor can't silently replace it with an empty page.
- The editor is client-only (`immediatelyRender: false`) and shows a skeleton until it mounts, which avoids hydration mismatches.

## Saving and concurrency

- Autosave runs about 800 ms after the last edit (`src/features/editor/autosave.ts`). Cmd/Ctrl+S saves immediately.
- Saves are serialized: at most one request is in flight. Edits made during a save trigger another save with the version the server returned.
- States: Saved (with time), Unsaved changes, Saving…, Failed to save (with Retry; automatic retry 1 s, 2 s and 4 s for transient errors), and Conflict.
- "Saved" is only shown after a successful response. A `beforeunload` prompt guards unsaved edits, and in-app navigation flushes pending edits.
- **Optimistic concurrency.** `save_document` updates only `WHERE version = p_expected_version` and raises `version_conflict` otherwise.
  - The editor then stops autosaving, keeps the local text, and offers Reload.
  - Two people editing the same document at once therefore can't silently overwrite each other; the second save is rejected.
  - This is not merging. Sequential editing is the intended workflow.
- **Rename** only changes the title and does not bump the content version, so renaming never causes a content conflict.

## File import and export

- Supported imports: UTF-8 `.txt`, `.md` and `.markdown` up to 512 KB, and Word `.docx` up to 5 MB (`src/features/imports/parse-import.ts`, `text-import.ts`, `markdown-import.ts`, `docx-import.ts`).
- **DOCX:** JSZip first checks entry count, total uncompressed size and compression ratio (ZIP-bomb limits). Then mammoth converts the document to HTML with images dropped and no external resources fetched. htmlparser2 maps an allowlist of elements to editor JSON; everything else is unwrapped or dropped. `.doc` and `.docm` are rejected, and corrupted archives give a clear error.
- Markdown is converted by a small, purpose-built parser into editor JSON: headings (H4 and deeper become H3), bold, italic, strikethrough, inline code, safe links (http, https, mailto), bullet and numbered lists (one nesting level), blockquotes, fenced code and rules. Raw HTML stays literal text; there is no HTML pipeline. The parser is linear-time on adversarial input (a 512 KB test case is covered).
- Export (`src/features/exports/`) is client-side, from an accessible Radix menu. Plain text and Markdown are serialized from the editor JSON; Markdown has no syntax for underline, fonts, colours, highlight, alignment or page settings.
- **Word (`.docx`)** is generated in the browser with the `docx` library. It maps headings, marks, fonts, sizes, colours, highlight (as shading), alignment, links, nested lists, quotes, code and rules. Page size, orientation (`w:pgSz` with `w:orient`), margins and border come from the document's page settings.
- **PDF** opens the browser's print dialog on a hidden iframe that holds only the document. `@page` sets the size and margins from the page settings, with no CSS rotation; the reader chooses "Save as PDF".

## Page setup

- The contract is `src/features/documents/page-settings.ts`: sizes A4, A3, A5, Letter and Legal; portrait or landscape; margins of 5–80 mm that must leave at least 40 mm of content; border style, width, colour and inset; page background. It is a strict zod schema, and `private.assert_valid_page_settings` mirrors it in SQL.
- Settings are saved **with the content** through `save_document`, so they share its version check (a stale settings change is a `version_conflict`) and its roles (viewers are `forbidden`). The autosaver sends them only when they changed.
- `PageCanvas` draws the page at its real size in mm from `pageDimensions()`; landscape swaps width and height, with no CSS rotation. On phones the page reflows to the screen width, and exports keep the real size.
- The import control is disabled until the page has hydrated, and a file chosen just before that is still picked up, so no selection is silently dropped.
- Validated twice: on the client for instant feedback, and again on the server inside the Server Action. Checks:
  - extension;
  - size;
  - strict UTF-8 decoding (`TextDecoder(..., { fatal: true })`);
  - not empty or whitespace-only.
- Text becomes paragraphs (blank-line separated) with hard breaks for single newlines. It is never parsed as HTML. Control characters are stripped and the title comes from the filename.
- The result is created with `create_document` under the importer's ownership. The original file is not stored, so no object storage is needed.

## Deployment

- **Hosted.** Netlify site `folio-cognetheus`, canonical origin `https://folio.cognetheus.dev`, fallback `https://folio-cognetheus.netlify.app`.
  - Runtime env: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SITE_URL`. No secret or admin key is configured on Netlify.
  - Schema changes are applied with `supabase db push`, and demo users with `scripts/provision-demo.mjs`, which is run by an operator with the admin key in their shell only.
- **Local.** `docker compose up --build` starts Postgres, GoTrue, PostgREST, an nginx gateway, a one-shot `init` service and the app; see [docs/DOCKER.md](docs/DOCKER.md).
  - `init` applies the same SQL migrations (tracked in `supabase_migrations.schema_migrations`) and runs the same provisioning script.
  - Local keys and passwords are development-only values committed for convenience and never used in production.

## Technology choices

| Choice | Why |
| --- | --- |
| Next.js 16 App Router, Server Actions | One deployable for UI and server logic; no separate API service. |
| Supabase (Postgres, Auth, RLS) | Managed auth and database. Authorization lives next to the data and is testable with real sessions. |
| Tiptap v3 | Mature ProseMirror editor with a structured JSON document model. |
| Zod | Validates input at the Server Action boundary. |
| Tailwind CSS v4 | Design tokens in `globals.css`; no component library needed for this scope. |
| Vitest, Playwright | Unit and integration tests at the database boundary, plus a browser-level reviewer journey. |

## Rejected alternatives

- **Browser to Supabase directly.** This is the common pattern, but it would need a browser-reachable Supabase URL baked in at build time. That complicates the Docker and hosted split, and it would expose the session to JavaScript.
- **Storing HTML.** Rejected because of sanitization risk and lossy round-trips.
- **CRDT, OT or WebSockets.** Out of scope for asynchronous collaboration. Optimistic concurrency gives safe sequential editing.
- **Separate backend (NestJS or similar), Redis, queues.** Unnecessary for this scope.
- **shadcn/ui.** Not needed for the handful of primitives used (native `<dialog>`, buttons, inputs). It would add setup time without changing the outcome.

## Security assumptions

- The publishable key and demo passwords are public by design. Security relies on RLS, RPC checks and Auth, not on hiding them.
- The admin (secret) key is only used by the provisioning script, from an operator's shell or the local Docker `init` container. It is never stored in the repository, on Netlify or in the client bundle.
- Demo accounts are shared and public, so reviewers should not enter confidential content.
- Known residual risks are listed in README → Tradeoffs and known limitations.

## Future improvements

- Transfer of ownership.
- Content merging or real-time collaboration (Yjs) instead of conflict-and-reload.
- Version history.
- Rate limiting on sharing, plus a uniform response for unknown recipients (removes email existence probing).
