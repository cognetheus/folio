# Folio: submission manifest

Folio is a lightweight collaborative document editor built for the Ajaia Full Stack Product Engineer assignment. It covers rich-text editing, file import and export, page setup, and role-based asynchronous sharing enforced by Postgres. This page is self-contained: everything a reviewer needs is here, and the other documents go deeper.

## Live deployment and reviewer access

| | |
| --- | --- |
| **Live app (verified)** | https://folio.cognetheus.dev |
| Fallback (verified, same Netlify site) | https://folio-cognetheus.netlify.app |
| Repository | https://github.com/cognetheus/folio |
| Deployed commit | `f85fb4b` (application code; later commits change only docs, tests and the recording script) |
| Walkthrough video | `media/folio-product-walkthrough.mp4` in the submission package (4:01, 1920×1080, narrated). **Hosted link not yet available:** upload is a manual step (see below) |
| Google Drive submission folder | **Not uploaded.** The only Drive connector available during the build was signed in to a different person's account, so nothing was uploaded and no link is claimed. The complete package is prepared locally for a manual upload. |

| Demo account | Email | Password | Starting state |
| --- | --- | --- | --- |
| Alice | `alice@folio.example` | `FolioDemo-Alice-2026!` | Owns "Q3 Launch Plan (shared with Bob)", shared with Bob as **Editor** |
| Bob | `bob@folio.example` | `FolioDemo-Bob-2026!` | Editor on Alice's plan; owns a private note |
| Charlie | `charlie@folio.example` | `FolioDemo-Charlie-2026!` | No access to anyone's documents |

Use the one-click **Sign in as …** buttons on the login page. These are shared public demo accounts, so don't enter confidential content.

## Details

| | |
| --- | --- |
| Assignment | Ajaia Full Stack Product Engineer |
| Candidate | Hassan Ali (Cognetheus) |
| Product | Folio: Write. Share. Collaborate. |
| Developer website | https://cognetheus.dev |

## Quick evaluation (about 5 minutes)

1. **Edit.** Sign in as **Alice** and click **New document**. The editor is focused, so you can type straight away; rename the document in the title field. Try Heading 1 from the **Text style** dropdown, bold, italic, underline, strikethrough, lists, font, size, colour, highlight and alignment. Add a link with Cmd/Ctrl+K: `javascript:` is refused, and `example.com` becomes `https://example.com`. Wait for **Saved**, then reload: everything persists.
2. **Page setup.** Click **Page setup** and choose **Landscape**, Letter, wider margins or a border, then **Apply**. The page is redrawn at its real size and saves with the document. Reload, or open it as a collaborator: the layout is the same.
3. **Import.** In the workspace click **Import file** and choose a `.txt`, `.md` or `.docx` file. It opens as a new editable document with its headings, emphasis, lists and links. An `.html` file, an empty file or a corrupted `.docx` is rejected with a clear message.
4. **Export.** In a document open **Export**: Plain text, Markdown, Microsoft Word (.docx) or PDF (print / save as PDF). The Word file and the print view use the document's page size and orientation.
5. **Share with roles.** Click **Share**, add `charlie@folio.example` as **Viewer** and Bob as **Editor**. Only the owner sees sharing controls.
6. **As Bob** (editor): the document is under **Shared with me**. He can edit and it saves, but he can't rename or re-share it.
7. **As Charlie** (viewer): the document opens read-only with no toolbar and no save indicator. Opening a document that wasn't shared with him (copy its URL from Alice's session) shows "Document unavailable".
8. **Live downgrade.** With Bob's editor open, Alice changes Bob to **Viewer**. Bob's next save is refused, his text stays on screen so he can copy or download it, and leaving through the back link asks for confirmation first.

## Run locally (Docker, no accounts or keys)

```bash
git clone https://github.com/cognetheus/folio.git
cd folio
docker compose up --build
# open http://localhost:3000. Stop with `docker compose down`.
# `docker compose down -v` also deletes all local data.
```

The `init` service applies all 7 migrations in `supabase/migrations/` and provisions the three demo users and the seed documents. It is idempotent and exits 0. The stack is self-contained (Postgres, GoTrue, PostgREST, an nginx gateway and the Next.js app), so it needs no Supabase account and no secrets. See [docs/DOCKER.md](docs/DOCKER.md).

## Working functionality (verified)

**Documents and editing**
- Demo sign-in with real Supabase Auth sessions; sign-up is closed.
- Create, rename (owner only), delete (owner only, in-app confirmation dialog).
- All, Owned by me and Shared with me views, showing the owner and your role.
- Tiptap v3 rich text:
  - bold, italic, underline, strikethrough, H1–H3, bulleted and numbered lists, quotes, code;
  - font family, size, text colour, highlight, alignment, clear formatting;
  - safe links (http, https, mailto) from an in-app dialog or Cmd/Ctrl+K.
- Accessible custom dropdowns (Radix) replace every native `<select>`. They keep the editor selection and return focus to the text.
- The editor is focused on open (not for viewers or on touch devices). Clicking anywhere on the page continues writing.

**Page setup**
- A4, A3, A5, Letter and Legal; portrait or landscape (the real dimensions are swapped, not a CSS rotation).
- Margin presets or custom margins (5–80 mm), an optional border, page background.
- New documents default to A4 portrait.
- Saved with the content in the same versioned `save_document` call, so collaborators see the same layout. Editors can change it; viewers can't.

**Import and export**
- Import `.txt`/`.md`/`.markdown` (UTF-8, 512 KB) and Word `.docx` (5 MB). Each file is validated in the browser, on the server and again in the database.
- DOCX import applies ZIP-bomb limits, maps only allowlisted elements, never fetches external resources, and drops images.
- Export to plain text, Markdown, Word `.docx` (with page size, orientation, margins and border), and PDF through the browser's print dialog.

**Sharing and authorization**
- The owner shares by email as **Editor** or **Viewer**, changes roles, and revokes access.
- Every rule is enforced in Postgres: RLS for reads; `SECURITY DEFINER` RPCs with role checks for every write.
- Direct table writes are revoked. A viewer's save is refused even when sent straight to the API.

**Reliability**
- Autosave about 800 ms after typing stops, with explicit Saving / Saved / Failed states and retries.
- Optimistic concurrency: a stale save is rejected, never silently overwritten.
- After a conflict or a downgrade, your text is kept for copy or download. Leaving through the in-app back link asks first, and closing or reloading the tab is guarded.
- Content is validated in SQL: node, mark and attribute allowlists, depth 40, 100,000 nodes, 2 MB.
- Pasted off-list formatting is stripped rather than blocking the save.
- In-app confirm dialogs and toasts (no native `alert`/`confirm`/`prompt`), and duplicate-click protection on create, delete, share and export.
- Navigation shows feedback within about 15 ms of a click.

**Deployment**
- Netlify with a custom domain and HTTPS, using hosted Supabase. Sessions are verified locally with `getClaims()` (ES256 JWKS).
- Docker Compose with automatic initialization and persistent volumes.

## Automated test results (observed 2026-12-07, final code)

| Suite | Command | Result |
| --- | --- | --- |
| Lint | `npm run lint` | Passed, 0 problems |
| Type check | `npm run typecheck` | Passed |
| Unit (Vitest, 13 files) | `npm run test:unit` | **236 passed** |
| Authorization integration (Vitest, real sessions, hosted Supabase) | `npm run test:integration` | **78 passed** (`authorization.test.ts`, `roles.test.ts`) |
| Playwright, local dev (9 spec files) | `npm run test:e2e` | **24/24 passed** |
| Playwright, production https://folio.cognetheus.dev (commit `f85fb4b`) | `E2E_BASE_URL=https://folio.cognetheus.dev npm run test:e2e` | **24/24 passed** |
| Playwright, Docker (port 3300) | `E2E_BASE_URL=http://localhost:3300 npm run test:e2e` | 21 passed, 1 not run, 2 failed. `page-setup` failed on a size read during a re-render; after a test fix it passed on rerun. `PERF-02` counts documents through the hosted API while the Docker app writes to its own database, so it can't pass there (test-environment mismatch). It passes on local and production. |
| Production build | `npm run build` (Netlify) | Succeeded; deploy live |

**What the browser suites cover:**
- the reviewer journey, plus formatting and links (including `javascript:` refused);
- editor focus and selection;
- page setup: landscape persists after reload;
- import of `.txt`, `.md` and `.docx`, with rejections;
- export: the downloaded `.txt`, `.md` and `.docx` files are opened and inspected, and the print view is checked;
- roles R19a–c: viewer read-only, editor saves, live downgrade;
- in-app delete dialog, duplicate-click prevention, navigation feedback time.

The integration tests exercise every authorization rule through the public key, as an attacker could. That includes page-settings authorization and 9 invalid page-settings shapes.

**Independent review:** a separate review agent examined the full diff, and a skeptical verifier confirmed three findings. All three are fixed: lost edits on in-app navigation after a refused save, pasted list attributes the database rejected, and C1 control characters in links. No authorization bypass was found.

## Known limitations

| Limitation | Type |
| --- | --- |
| Asynchronous collaboration only: concurrent edits are rejected with a conflict, not merged. No real-time co-editing, presence, comments or version history. | Intentional scope |
| PDF export uses the browser's print dialog ("Save as PDF"), not a generated file. Page borders may be clipped outside Chromium. | Intentional, labelled in the menu |
| Word export: numbered lists restart at 1, highlight becomes shading, the code language is dropped. | Known |
| No image insertion. It needs Storage policies that follow document roles in both stacks; deferred rather than shipped insecurely. | Deferred |
| On phones the page reflows to the screen width instead of showing the real page size; exports keep the real size. | Intentional |
| Browser Back (not the in-app back link) after a refused save leaves without asking. Tab close and reload are guarded. | Known |
| No ownership transfer. Demo accounts are shared by all reviewers. Sharing reveals whether an email belongs to a Folio user (only to a signed-in owner; sign-up is closed). | Accepted |
| Navigation takes about 0.8–1.3 s on production because Netlify functions run in us-east-2 and Supabase in ap-southeast-2. | Infrastructure |
| Docker was verified on macOS arm64 only. | Unverified on amd64 |

## Included files

| Path | Contents |
| --- | --- |
| `README.md` | Reviewer-first overview, requirement traceability, setup, tests, performance, limitations |
| `ARCHITECTURE.md` | System and ER diagrams, authorization matrix, validation, import/export, page setup |
| `AI_WORKFLOW.md` | How AI agents were used, what was changed or rejected, and verification |
| `SUBMISSION.md` | This manifest |
| `WALKTHROUGH.txt`, `docs/VIDEO_DESCRIPTION.md` | Walkthrough details and the synthetic-narration disclosure |
| `media/folio-product-walkthrough.mp4` | Narrated product walkthrough (in the submission package and Drive, not in Git) |
| `docs/DEMO_NARRATION.md`, `scripts/record-demo.mjs` | Narration text, and `npm run demo:record`, which records, narrates and merges the walkthrough |
| `docs/DOCKER.md`, `docs/CONTRACTS.md`, `docs/DEVELOPMENT_LOG.md` | Docker guide, interface contracts between agents, development ledger |
| `src/` | Next.js application (routes, feature modules, Supabase clients, proxy) |
| `supabase/migrations/` | Schema, RLS, RPCs, roles, SQL content and page-settings validation |
| `scripts/provision-demo.mjs` | Idempotent demo provisioning (seed documents matched by `seed_key`; never resets data) |
| `tests/` | Unit, integration and Playwright tests, plus import fixtures |
| `Dockerfile`, `compose.yaml`, `docker/` | Self-contained local stack |
| `netlify.toml`, `.env.example`, `package.json`, `package-lock.json` | Deployment and configuration (no secrets) |
| `screenshots/`, `public/` | Application screenshots; brand assets |

## Walkthrough video

- **File:** `media/folio-product-walkthrough.mp4`.
  - Length 4 min 01 s; 1920×1080, H.264 + AAC, 30 fps, about 8 MB.
  - SHA-256: `2a58da71808b04943de41a70e6585111a4f6bc9dbab26c837937dcaffc2eb65d`.
- **Recording:** recorded on 2026-12-07 from the live production app, in a single browser page, using only the public demo accounts. Documents created during the recording were deleted afterwards.
- **Chapters:**
  - introduction and the workspace;
  - rich-text editing, links and page setup (landscape);
  - Markdown and Word import, and the export menu;
  - role-based sharing: Bob as editor, Charlie as viewer;
  - Bob editing, Charlie's read-only view, and Charlie denied;
  - architecture, AI workflow, closing.
- **Hosted URL:** none yet; add it to `WALKTHROUGH.txt` after uploading.

The narration is a generic synthetic voice made with text-to-speech (Kokoro, British English voice `bm_george`). It is not a recording or clone of the developer's voice; see [docs/VIDEO_DESCRIPTION.md](docs/VIDEO_DESCRIPTION.md).

## Highest-value improvements with another 2–4 hours

1. CI pipeline (lint, typecheck, unit, Docker e2e) on every push.
2. Image insertion through Supabase Storage with role-aware signed URLs.
3. Merge-aware conflict resolution, then real-time co-editing (Yjs).
4. Version history with restore; ownership transfer.
5. Generated PDF export (server-side renderer) instead of the print dialog.
