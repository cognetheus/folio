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
- 03:58 Commits switched to Conventional Commits (human request).
- 04:00 Brand kit integrated (logos, favicons, OG image, palette #4F46E5 / #7C3AED / #EEF2FF / #111337 / #525B72).
- 04:01–04:03 Security review fixes: demo credential guard trigger, narrower profile policy, editor-schema validation on save and load, links disabled, autosave dispose snapshot, HttpOnly cookies, local-scope sign-out, 1.7 MB app content limit.
- 04:04 Netlify site renamed `folio-cognetheus`; custom domain `folio.cognetheus.dev` (Hostinger CNAME added by the human); Supabase `site_url` and redirect URLs set; canonical metadata.
- 04:07 TLS certificate issued (Let's Encrypt, valid to 2027-03-07); HTTP redirects to HTTPS.
- 04:05 Docker stack committed (Postgres 17, GoTrue, PostgREST, nginx gateway, init, app).
- 04:10 Regression found by e2e: ProseMirror null-prototype `attrs` couldn't cross the React server/client boundary, so headings and lists failed to save and reload. Fixed on both paths, with a unit test.
- 04:18 Proxy no longer redirects static assets (web manifest). Test cleanup switched to local-scope sign-out; it had been killing concurrent e2e sessions.
- 04:22 Final verification: e2e 4/4 on Docker (fresh volume) and on https://folio.cognetheus.dev.
- 04:23 Docker persistence verified (down/up keeps 3 users, 12 docs, 7 shares, formatted content; init idempotent).
- 04:25 Production screenshots captured.

## Requirement status

All mandatory requirements are verified except the walkthrough video, which is a human action. See the README traceability table.

## Intentional scope cuts

Real-time editing, comments, history, roles, Markdown/DOCX import, search.

## Verification log

- `supabase db push --remote` applied `20261207094500_folio_core.sql`; `migration list` shows local = remote.
- `node scripts/provision-demo.mjs` (hosted): first run created 3 users + 2 seed docs + 1 share; second run verified all and created nothing.
- Signup probe returned HTTP 400 (closed); Alice password grant returned 200.
- Shell deploy: `/api/health` 200, `/` 307 to `/login`.
- Local dev with Playwright MCP: Alice demo sign-in → workspace → editor; seed formatting rendered; new document → bold text → autosave "Saved" → reload → `<p><strong>Bold words</strong></p>`.
- Fixed: `Intl.DateTimeFormat` crash (`dateStyle` + `timeZoneName`).
- Quality suite at 04:28: lint 0 problems, typecheck 0 errors, unit 61 passed, integration 24 passed, `next build` succeeded.
- Hosted cleanup: deleted leftover manual test document; only seed documents remain.

## Deferred final deliverable (registered 04:31)

Narrated product walkthrough video (Playwright page recording of production, AI narration, FFmpeg merge) to `media/folio-product-walkthrough.mp4`.
Starts only after the release readiness gate passes: code frozen, all agents finished, tests/typecheck/lint/build green, production deploy verified over HTTPS.

## Pre-release code review (04:31, code-review skill, high)

Findings being addressed: provisioning repair blocked by the demo-credential guard; a lost save response causing a false conflict; stale version after browser Back; expired session shown as a generic error; imports under 512 KB exceeding the JSON size limit; profile email not following auth email changes; trigger robustness; seed matching by title; title truncation splitting surrogate pairs. Accepted: the workspace list is capped at 200 documents (documented).

## Review fixes and re-verification (04:35–04:45)

- 04:36 Migration `20261207104000_save_retry_and_profile_sync.sql` pushed to hosted (dry run first; one migration applied).
- 04:38 Unit 67 passed, integration 25 passed (new T15b retried-save test), lint and typecheck clean.
- 04:39 Hosted provisioning re-run: all users verified, nothing created.
- 04:40 Netlify production deploy of the fixes (clean worktree).
- 04:43 Docker `folio-verify`: init applied the new migration on the existing volume (needed `--force-recreate init app`; documented). e2e 4/4 on Docker; e2e 4/4 on https://folio.cognetheus.dev.

## Walkthrough video (04:46–05:03)

- Release gate passed at 04:45: review fixes deployed, unit 67, integration 25, lint and typecheck clean, e2e 4/4 on production and Docker.
- Kokoro needs Python 3.11 (3.13 has no wheel); installed in a scratch virtualenv. A dry run with macOS `say` verified the recorder end to end.
- Final take: Kokoro `am_michael`, 231 s of narration; Playwright recording of production; FFmpeg merge. The output was trimmed because Playwright left a 30 s frozen tail.
- Output: 4:02, 1920x1080, H.264/AAC, about 7 MB. Frames at the chapter boundaries checked for sync. The documents created during recording were deleted (2 per take).
- The video is not committed (`/media` is ignored); it is copied to `submission/media/` and the human's Desktop. Not uploaded anywhere.

