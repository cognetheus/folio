# Development log

Start: 2026-12-07 03:38 CST. Hard stop: 06:38 CST (180 min). Implementation freeze: 06:08 CST.

## Agent assignments

| Agent | Scope | Files |
| --- | --- | --- |
| Lead (Claude Code main session) | Architecture, contracts, schema/RLS/RPC migration, server actions, provisioning, Supabase + Netlify setup, integration, deploy, docs | `supabase/`, `src/lib/`, `src/features/*/actions.ts`, `queries.ts`, `scripts/`, `docs/` |
| B: editor | Tiptap editor, toolbar, autosave, title, editor route | `src/features/editor/`, `src/app/documents/[id]/` |
| C: product UI | Login, workspace, sidebar, share dialog, import button, attribution | `src/app/{page,login,...}`, `src/components/`, `src/features/{workspace,sharing/share-dialog,imports/import-button,auth/components}` |
| Infra | Docker Compose self-contained stack | `Dockerfile`, `compose.yaml`, `docker/`, `docs/DOCKER.md` |
| Tests | Vitest unit + authorization integration, Playwright e2e | `tests/`, `vitest.config.ts`, `playwright.config.ts` |
| Reviewer | Independent adversarial security review (read-only) | none |

## Decisions

- 03:40 Next.js 16.5 (create-next-app default). Disabled `cacheComponents` and kept the classic dynamic model, because auth-gated pages read cookies on every request.
- 03:43 All Supabase calls are server-side (Server Components + Server Actions). The browser never sees the Supabase URL or key, so one build works on Netlify and in Docker without build-time public env vars.
- 03:44 Security boundary in Postgres: read via RLS, every write through SECURITY DEFINER RPCs with explicit caller checks and `search_path = ''`. Clients have no INSERT/UPDATE/DELETE grants.
- 03:44 Optimistic concurrency via `documents.version` and `save_document(p_expected_version)`. Stale saves raise `version_conflict`.
- 03:45 `SUPABASE_DB_PASSWORD` was not present. Used the CLI's linked-project login role for `db push` and the CLI-revealed secret key only in the provisioning process (not persisted in the repo or on Netlify).
- 03:46 Collaborators can edit content but cannot rename (owner-only, documented).
- 03:50 Netlify site `folio-ajia` (team hassanistic). Shell deployed early to prove the pipeline.
- 03:51 Closed public signup on the hosted project (`supabase config push`, only `auth.enable_signup = false`).
- 03:53 Demo passwords are kept out of client bundles (`demo-identities.ts` vs `demo-users.ts`).

## Verification log

- `supabase db push --remote` applied `20261207094500_folio_core.sql`; `migration list` shows local = remote.
- `node scripts/provision-demo.mjs` (hosted): first run created 3 users + 2 seed docs + 1 share; second run verified all and created nothing.
- Signup probe returned HTTP 400 (closed); Alice password grant returned 200.
- Shell deploy: `/api/health` 200, `/` 307 to `/login`.
- Local dev with Playwright MCP: Alice demo sign-in → workspace → editor; seed formatting rendered; new document → bold text → autosave "Saved" → reload → `<p><strong>Bold words</strong></p>`.
- Fixed: `Intl.DateTimeFormat` crash (`dateStyle` + `timeZoneName`).
