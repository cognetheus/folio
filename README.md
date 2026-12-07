<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-horizontal-dark.svg">
    <img src="public/brand/logo-horizontal-light.svg" alt="Folio" width="300">
  </picture>
</p>

<h3 align="center">Write. Share. Collaborate.</h3>

<p align="center">
  A lightweight document workspace: rich-text editing, plain-text import and owner-controlled sharing, with access enforced by the database.
</p>

<p align="center">
  <a href="https://folio.cognetheus.dev"><strong>Live app</strong></a> ·
  <a href="https://github.com/cognetheus/folio"><strong>Repository</strong></a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="AI_WORKFLOW.md">AI workflow</a> ·
  <a href="SUBMISSION.md">Submission</a>
</p>

<p align="center">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3FCF8E?logo=supabase&logoColor=white">
  <img alt="Tiptap 3" src="https://img.shields.io/badge/Tiptap-3-111337">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white">
  <img alt="Vitest" src="https://img.shields.io/badge/Vitest-tested-6E9F18?logo=vitest&logoColor=white">
  <img alt="Playwright" src="https://img.shields.io/badge/Playwright-e2e-2EAD33?logo=playwright&logoColor=white">
  <img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white">
  <img alt="Netlify" src="https://img.shields.io/badge/Netlify-hosted-00C7B7?logo=netlify&logoColor=white">
</p>

<p align="center">Developed by <a href="https://cognetheus.dev">Cognetheus</a></p>

---

## Contents

1. [Introduction](#introduction)
2. [Quick links](#quick-links)
3. [About the developer](#about-the-developer)
4. [Assignment requirements](#assignment-requirements)
5. [Reviewer quick start](#reviewer-quick-start)
6. [Features](#features)
7. [Screenshots](#screenshots)
8. [Technology stack](#technology-stack)
9. [Architecture](#architecture)
10. [Local development with Docker Compose](#local-development-with-docker-compose)
11. [Alternative local development](#alternative-local-development)
12. [Project structure](#project-structure)
13. [Data model and security](#data-model-and-security)
14. [File handling](#file-handling)
15. [Testing and quality assurance](#testing-and-quality-assurance)
16. [Deployment](#deployment)
17. [Product decisions and tradeoffs](#product-decisions-and-tradeoffs)
18. [AI-native engineering workflow](#ai-native-engineering-workflow)
19. [Known limitations](#known-limitations) and [Performance](#performance)
20. [What I would build next](#what-i-would-build-next)
21. [Submission deliverables](#submission-deliverables)
22. [Author](#author)

## Introduction

Folio is a lightweight collaborative document workspace built for the **Ajaia Full Stack Product Engineer** assignment. It is not an Ajaia product.

**Product vision:** a calm, dependable place to write and hand documents to teammates. You create a document, format it, and it saves itself. You import notes from a text file. You share the document with a colleague, who can open and edit it, while only you decide who has access.

**Deliberately constrained scope:**
- Collaboration is **asynchronous**: people take turns editing a document, and the database prevents silent overwrites.
- Real-time co-editing, comments, version history and AI writing features are out of scope.
- The scope went into correctness instead: database-enforced permissions, reliable saving, tests at the security boundary, and a reproducible local setup.

## Quick links

| Link | Status |
| --- | --- |
| Live application: https://folio.cognetheus.dev | **Verified.** HTTPS (Let's Encrypt), full browser test suite passing |
| Fallback deployment: https://folio-cognetheus.netlify.app | **Verified.** Same Netlify site |
| GitHub repository: https://github.com/cognetheus/folio | **Verified** |
| Walkthrough video | Recorded: 4 min 01 s, narrated by a synthetic voice, in the submission package as `media/folio-product-walkthrough.mp4`. Hosted link not yet available; see [WALKTHROUGH.txt](WALKTHROUGH.txt) |
| Google Drive submission folder | **Not uploaded.** Manual step; the package is prepared locally (see [SUBMISSION.md](SUBMISSION.md)) |
| Architecture: [ARCHITECTURE.md](ARCHITECTURE.md) | Available |
| AI workflow: [AI_WORKFLOW.md](AI_WORKFLOW.md) | Available |
| Submission manifest: [SUBMISSION.md](SUBMISSION.md) | Available |
| Developer portfolio: https://cognetheus.dev | External |

## About the developer

Hassan Ali is a full-stack and applied AI software engineer with 5 years of experience building web, mobile, cloud-native and AI-powered applications.

His work spans end-to-end product engineering, system architecture, cloud infrastructure, automation, AI integration and technical leadership. He focuses on building practical, maintainable systems that balance product requirements with engineering reliability.

Through Cognetheus, Hassan explores and builds solutions across software engineering, applied AI and cloud technologies.

<p>
  <a href="https://cognetheus.dev"><img src="https://img.shields.io/badge/Portfolio-4F46E5?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Portfolio"></a>
  <a href="https://cognetheus.dev/resume"><img src="https://img.shields.io/badge/Resume-7C3AED?style=for-the-badge&logo=readdotcv&logoColor=white" alt="Resume"></a>
  <a href="https://www.linkedin.com/in/cognetheus/"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"></a>
  <a href="https://github.com/cognetheus"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"></a>
</p>

## Assignment requirements

Status key: **Verified** means exercised by an automated test or a recorded manual check against a running deployment.

| Requirement | Implementation | Status | Evidence |
| --- | --- | --- | --- |
| Document creation | "New document" → `create_document` RPC (owner = caller) | Verified | e2e journey; integration T02 |
| Document renaming | Owner-only title field → `rename_document` RPC | Verified | e2e journey; integration T03, collaborator rename `forbidden` |
| Rich-text editing | Tiptap v3 editor with toolbar and shortcuts | Verified | e2e journey |
| Save and reopen | Debounced autosave + Cmd/Ctrl+S → `save_document`; reload restores content | Verified | e2e journey (reload); integration T04/T05 |
| Bold, italic, underline | StarterKit marks | Verified | e2e checks `<strong>`, `<em>`, `<u>` after reload |
| Headings | H1–H3 via the "Text style" dropdown | Verified | e2e checks `<h1>` after reload |
| Bulleted and numbered lists | StarterKit lists | Verified | e2e checks `ul > li`, `ol > li` after reload |
| File upload/import | `.txt`, `.md`, `.markdown` (512 KB) and Word `.docx` (5 MB, ZIP limits, allowlisted conversion) → new editable document; control disabled until the page is ready | Verified | e2e `files.spec.ts`, `import-formats.spec.ts` (8 cases incl. corrupted DOCX); unit tests |
| Document ownership | `documents.owner_id`; owner-only rename, sharing, role changes and deletion | Verified | integration tests (`authorization.test.ts`, `roles.test.ts`) |
| Sharing | Owner shares by email with a role → `share_document`; change role → `set_share_role`; revoke | Verified | e2e (Alice → Bob); integration T08, T13, T14, T16 and `roles.test.ts` |
| Owned vs shared documents | Workspace views and "Shared by …" indicator | Verified | e2e (Bob finds it under "Shared with me"); screenshots |
| Persistent storage | Supabase Postgres (hosted); named Docker volume (local) | Verified | reload checks; Docker down/up row counts unchanged |
| Validation and error handling | Zod at Server Actions, SQL checks, editor-schema validation, UI error states | Verified | unit and integration validation tests; e2e import errors |
| Automated testing | Vitest unit + integration (real sessions), Playwright e2e | Verified | see [Testing](#testing-and-quality-assurance) |
| Live deployment | Netlify + Supabase at https://folio.cognetheus.dev | Verified | e2e suite passed against the canonical URL |
| Architecture documentation | [ARCHITECTURE.md](ARCHITECTURE.md) | Verified | file present, diagrams match code |
| AI workflow documentation | [AI_WORKFLOW.md](AI_WORKFLOW.md) | Verified | file present |
| Walkthrough video | `npm run demo:record` ([scripts/record-demo.mjs](scripts/record-demo.mjs)), narration in [docs/DEMO_NARRATION.md](docs/DEMO_NARRATION.md) | Implemented; upload pending | 4:01 MP4 recorded from production (shows page setup, DOCX import, export, roles); checked with ffprobe and by inspecting sampled frames |
| **Stretch: viewer and editor roles** | `document_shares.role`; the database refuses saves from viewers, and a downgrade applies to an already open editor on its next save | Verified | `roles.test.ts` (53 tests, real sessions); `roles.spec.ts` R19a–c on production |
| Stretch: export | Plain text, Markdown, Word (`.docx`, honours page size, orientation and margins) and print / save as PDF | Verified | e2e `export-formats.spec.ts` opens the downloaded files (DOCX unzipped); unit tests check `w:pgSz` for portrait and landscape |
| Stretch: page setup | Per-document page size (A4, A3, A5, Letter, Legal), portrait/landscape, margins, border and background; saved with the content through `save_document`, so it shares the document's version and roles | Verified | `page-setup.spec.ts` (landscape persists after reload); `roles.test.ts` (editor can, viewer `forbidden`, 9 invalid shapes rejected) |
| Stretch: editor UX | Rich formatting (font, size, colour, highlight, alignment, strike, safe links with Cmd/Ctrl+K), autofocus, accessible custom dropdowns, in-app dialogs and toasts | Verified | `formatting.spec.ts`, `editor-focus.spec.ts`, `roles.spec.ts` (UX-01/02) |
| Stretch: unsaved-work recovery | After a conflict or a downgrade: copy or download your version; leaving with refused edits asks first | Verified | unit autosave tests; `roles.spec.ts` R19c |
| Docker Compose local setup | Self-contained Postgres + GoTrue + PostgREST + gateway + init + app | Verified | fresh-volume `up --build`; all 7 migrations applied by `init`; e2e 21 passed against Docker (see Testing); persistence check |

## Reviewer quick start

Open **https://folio.cognetheus.dev**. (Fallback: https://folio-cognetheus.netlify.app.)

| Account | Email | Password | Role |
| --- | --- | --- | --- |
| Alice | `alice@folio.example` | `FolioDemo-Alice-2026!` | Owns "Q3 Launch Plan" and has shared it with Bob |
| Bob | `bob@folio.example` | `FolioDemo-Bob-2026!` | Collaborator on Alice's plan; owns a private note |
| Charlie | `charlie@folio.example` | `FolioDemo-Charlie-2026!` | No access to Alice's or Bob's documents |

Click **Sign in as Alice** (or Bob or Charlie) on the login page. One click creates a real Supabase Auth session; nothing is simulated in the browser.

> These are shared, public, fictional demo accounts. Others can read what you write, so don't enter confidential content. Registration is closed.

**Five-minute evaluation:**

1. **Create and edit.** As Alice, click **New document**, type a title, and write a few lines. Apply bold, italic and underline (toolbar or Cmd/Ctrl+B/I/U), a heading (Text style → Heading 1), and a bulleted and a numbered list. The status moves from *Unsaved changes* to *Saving…* to *Saved*.
2. **Reopen.** Reload the page. The content and formatting are restored from the database.
3. **Import and export.** Go back to the workspace and click **Import file**. Choose a UTF-8 `.txt` or `.md` file (up to 512 KB); Markdown headings, emphasis and lists become formatting. It opens as a new document you own. Try an `.html` or an empty file to see validation. In any document, **Export** downloads Markdown or plain text.
4. **Share with a role.** Open your document and click **Share**. Pick **Bob Chen** (or type `bob@folio.example`), choose **Editor** or **Viewer**, and click **Share**. You can change his role or remove him later from the same dialog.
5. **Collaborate.** Sign out and click **Sign in as Bob**. Under **Shared with me**, open the document ("Shared by Alice Morgan"). As an editor he can edit and it saves; as a viewer he sees a read-only page with a **View only** badge and no formatting tools. Either way, the title is read-only for Bob and he can't share.
6. **Unauthorized access.** As Alice, copy a document URL (`/documents/<id>`). Sign in as **Charlie** and open it. You get "Document unavailable": the database returned no row, which is not the same as hidden UI. Direct API attempts are covered by `tests/integration/authorization.test.ts`.

## Features

**Document management**
- Create, rename (owner only) and delete (owner only, with confirmation) documents.
- Workspace views: **All documents**, **Owned by me**, **Shared with me**. Each row shows owner and last modified time (relative, with the exact time on hover).
- Loading skeletons, empty states with a next action, and error boundaries with retry.

**Rich-text editing**
- Tiptap v3: bold, italic, underline, paragraph, headings 1–3, bulleted and numbered lists, undo/redo.
- Keyboard shortcuts (Cmd/Ctrl+B/I/U/Z, Cmd/Ctrl+Shift+Z, Cmd/Ctrl+Alt+1–3, Cmd/Ctrl+Shift+7/8, Cmd/Ctrl+S).
- Font family, size, text colour, highlight, alignment, strikethrough, clear formatting, and safe links (http, https, mailto) from an in-app link dialog or Cmd/Ctrl+K. Off-list pasted formatting is stripped, not rejected.
- An accessible toolbar (`aria-pressed`, labels, shortcut hints) with Radix dropdowns (keyboard, typeahead, Escape) that keep your selection and return focus to the text.
- The editor is focused when a document opens (not for viewers or on touch devices), and clicking anywhere on the page continues writing.
- **Page setup:** A4, A3, A5, Letter or Legal; portrait or landscape; margin presets or custom margins; an optional border and page background. The page is drawn at its real size (landscape swaps the real dimensions; it is not a CSS rotation), saved with the document, and seen identically by collaborators. New documents default to A4 portrait.

**File handling**
- Import a UTF-8 `.txt`, `.md` or `.markdown` file (up to 512 KB) or a Word `.docx` file (up to 5 MB) as a new editable document. It's validated in the browser and again on the server. Markdown headings, emphasis, strikethrough, inline code, lists, blockquotes, code blocks, rules and safe links become formatting; raw HTML stays literal text. DOCX goes through mammoth, then an allowlist mapping; ZIP size and entry limits apply, external resources are never fetched, and images, scripts and `.doc`/`.docm` files are rejected or dropped.
- Export any document you can open as plain text, Markdown, Word (`.docx`, with the document's page size, orientation, margins and border) or PDF through the browser's print dialog ("Save as PDF"). Markdown can't represent underline, fonts, colours, highlight, alignment or page settings.
- The import control stays disabled ("Loading…") until the page is interactive, so a file chosen too early is never silently dropped.

**Collaboration and sharing (asynchronous)**
- The owner shares by email with a role: **Editor** (view and edit) or **Viewer** (view and export). Quick picks cover the demo users. The owner can change a collaborator's role or remove them.
- Only the owner can rename, share, change roles, revoke or delete. Viewers get a read-only page with no save indicator. If an owner downgrades an editor who has the document open, that editor's next save is refused and their unsaved text stays recoverable.
- Workspace rows show "Editor" or "Viewer" on documents shared with you.
- Sharing is asynchronous: there is no live co-editing or presence. Concurrent edits are protected by optimistic concurrency (see below).

**Authentication and authorization**
- Supabase Auth email and password sessions, with one-click demo sign-in. Registration is closed.
- Permissions are enforced by Postgres RLS and `SECURITY DEFINER` functions, not by the UI.

**Persistence**
- Documents are stored as Tiptap/ProseMirror JSON in Postgres `jsonb`, with formatting preserved exactly.
- Autosave about 800 ms after typing stops. Saves are serialized and retried, and "Saved" is shown only after the server confirms.

**Reliability and usability**
- **Optimistic concurrency:** a stale save is rejected (`version_conflict`). The editor keeps your text, lets you copy or download it, and reloads the latest version only after you confirm.
- A warning appears before you leave with unsaved changes, and in-app navigation flushes pending edits.
- **Responsive layout:** the sidebar collapses to a top bar on mobile. Focus is always visible, and reduced-motion preferences are respected.
- "Developed by Cognetheus" attribution on the login page and in the workspace.

## Screenshots

All screenshots are of the deployed application (https://folio.cognetheus.dev), captured by `tests/e2e/screenshots.spec.ts`.

| Sign in | Workspace |
| --- | --- |
| ![Login with demo accounts](screenshots/login.png) | ![Alice's workspace](screenshots/workspace.png) |

| Rich-text editor | Sharing dialog |
| --- | --- |
| ![Editor with headings, marks and lists](screenshots/editor.png) | ![Share dialog with owner and collaborator](screenshots/share-dialog.png) |

| Shared with me (Bob) | Imported .txt document |
| --- | --- |
| ![Bob's shared view](screenshots/shared-with-me.png) | ![Imported text file](screenshots/import.png) |

## Technology stack

| Area | Choice | Why |
| --- | --- | --- |
| Frontend | Next.js 16 App Router, React 19, Tailwind CSS 4, Lucide icons | One framework for UI and server code; design tokens from the Folio brand kit |
| Backend | Next.js Server Components, Server Actions and `proxy.ts` (session refresh) | No separate API service to build or deploy |
| Editor | Tiptap v3 (StarterKit) | Proven ProseMirror editor with a structured JSON model |
| Database | Supabase Postgres | Managed Postgres with migrations via the Supabase CLI |
| Authentication | Supabase Auth (`@supabase/ssr`, HttpOnly cookies) | Real sessions; admin API for idempotent demo provisioning |
| Authorization | Row-level security + `SECURITY DEFINER` RPCs | Rules live next to the data and hold for direct API calls too |
| Validation | Zod, SQL checks, ProseMirror schema check | Input is validated at every boundary |
| Testing | Vitest, Playwright | Unit and authorization integration tests plus a full browser journey |
| Containerization | Docker multi-stage build, Docker Compose (Postgres, GoTrue, PostgREST, nginx) | Zero-setup local environment with the same migrations and RLS |
| Deployment | Netlify (Next.js runtime) + Supabase cloud, custom domain with HTTPS | Free tier and git-free CLI deploys |

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React + Tiptap] -- "pages, Server Actions<br/>HttpOnly session cookie" --> N[Next.js app<br/>Server Components · Server Actions · proxy.ts]
  N -- "user JWT + publishable key" --> G{{Supabase API}}
  G -- /auth/v1 --> A[Auth / GoTrue]
  G -- /rest/v1 --> R[PostgREST]
  R --> P[(Postgres<br/>RLS + RPCs)]
  A --> P
```

- **Application structure:** a modular monolith. `src/app` holds routes; `src/features/*` holds domain modules (auth, documents, editor, sharing, imports, workspace); `src/lib` holds Supabase clients and env.
- **Data flow:** the browser talks only to Next.js. Server Components read through RLS with the user's session. Client components call Server Actions, which validate input and call Postgres RPCs. The browser never receives Supabase URLs or keys.
- **Database relationships:** `profiles` (1:1 with `auth.users`) own `documents`; `document_shares` links documents to recipient profiles.
- **Authentication:** Supabase Auth sessions in HttpOnly cookies, refreshed by `proxy.ts`, which also gates every non-public route.
- **Authorization:**
  - Clients have SELECT-only grants filtered by RLS.
  - All writes go through RPCs that check `auth.uid()`.
  - Inaccessible documents return `not_found`.
- **Document representation:** ProseMirror JSON in `jsonb`, normalized against the editor schema on save and load.
- **File import lifecycle:** browser pre-check → Server Action (size, extension, strict UTF-8) → text converted to paragraphs → `create_document` → the editor opens. The file itself is discarded.
- **Persistence and saving:** debounced, serialized autosave with version checks (`save_document(..., expected_version)`).
- **Hosted vs local:**
  - Hosted: Netlify plus Supabase cloud.
  - Local: Docker Compose runs the same app image against self-hosted GoTrue, PostgREST and Postgres behind an nginx gateway.

Full details, the ER diagram and rejected alternatives: [ARCHITECTURE.md](ARCHITECTURE.md).

## Local development with Docker Compose

The preferred local setup is **verified zero-configuration**: no Node.js, no Supabase account, no keys.

**Prerequisites:** Git, plus Docker Desktop or Docker Engine with Compose v2. Tested on Docker Engine 28.3.2 and Compose 2.38.2 on macOS arm64. Every image is published for amd64 and arm64; amd64 hosts were not tested.

```bash
git clone https://github.com/cognetheus/folio.git
cd folio
docker compose up --build
```

Open **http://localhost:3000** and use the demo accounts above.

**What starts:**

| Service | Image | Role |
| --- | --- | --- |
| `db` | `supabase/postgres:17.6.1.136` | Postgres with Supabase roles; named volume `folio_folio-db-data` |
| `auth` | `supabase/gotrue:v2.199.0` | Supabase Auth; sign-up disabled, no SMTP needed |
| `rest` | `postgrest/postgrest:v14.18` | Data API |
| `gateway` | `nginx:1.29-alpine` | Exposes `/auth/v1` and `/rest/v1` under one internal URL |
| `init` | built from `Dockerfile` (`init` target) | Applies `supabase/migrations/*.sql`, then provisions demo users and documents. Idempotent; exits 0. |
| `app` | built from `Dockerfile` (`runner` target) | Next.js standalone server, non-root, health-checked at `/api/health` |

**Automatic initialization:**
- Startup order comes from health checks: `db` → `auth`/`rest` → `gateway` → `init` (must complete) → `app`.
- Migrations are recorded in `supabase_migrations.schema_migrations` and never re-applied.
- Demo users and seed documents are created only when missing. Documents you create are never touched.

**Ports:** only `3000` is published (override with `FOLIO_PORT=3300`). Postgres and the gateway are internal.

**Environment:**
- Local-only keys and passwords are committed in `compose.yaml` and clearly labelled. They protect nothing and are never used in production.
- The app container gets only the anon key; the admin key goes only to `init`.

| Task | Command |
| --- | --- |
| Start in the background | `docker compose up --build -d` |
| Status | `docker compose ps` (`init` shows `Exited (0)`) |
| Logs | `docker compose logs -f app`, `docker compose logs init` |
| Stop (keeps data) | `docker compose stop` or `docker compose down` |
| Restart | `docker compose up -d` |
| **Reset all local data (destructive)** | `docker compose down -v`. This permanently deletes every local document and user. |

**Persistence:** data survives `stop`, `down`, restarts and image rebuilds. This was verified: row counts and formatted content were identical after `down` and `up`.

**Troubleshooting:**
- `all predefined address pools have been fully subnetted`: too many Docker networks exist. Run `docker network prune`, which removes only unused networks, or start with `docker compose -f compose.yaml -f docker/compose.subnet.yaml up --build`.
- Port 3000 is busy: start with `FOLIO_PORT=3300 docker compose up --build`.
- The app never starts: run `docker compose logs init`. The app waits for `init` to succeed.

More: [docs/DOCKER.md](docs/DOCKER.md).

## Alternative local development

Use this path to work on the code against your own free Supabase project.

```bash
git clone https://github.com/cognetheus/folio.git && cd folio
npm ci                                   # Node.js 22, npm 10+
cp .env.example .env.local               # set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push                     # applies supabase/migrations
SUPABASE_URL=https://<ref>.supabase.co \
SUPABASE_PUBLISHABLE_KEY=<publishable key> \
SUPABASE_SERVICE_ROLE_KEY=<secret key> \
node scripts/provision-demo.mjs          # idempotent; keep the secret key in your shell only
npm run dev                              # http://localhost:3000
```

To close public sign-up, run `npx supabase config push`. Edit `site_url` in `supabase/config.toml` first.

| Check | Command |
| --- | --- |
| Lint | `npm run lint` |
| Type check | `npm run typecheck` |
| Unit tests | `npm run test:unit` |
| Authorization integration tests (uses `.env.local`) | `npm run test:integration` |
| Production build | `npm run build` then `npm start` |
| Browser tests (app must be running) | `E2E_BASE_URL=http://localhost:3000 npm run test:e2e` |

## Project structure

```text
folio/
├── src/
│   ├── app/                  # routes: / (workspace), /login, /documents/[id], /api/health
│   ├── components/           # shared UI: logo, attribution, avatar, buttons
│   ├── features/
│   │   ├── auth/             # sign-in/out actions, demo identities, login components
│   │   ├── documents/        # types, queries, actions, validation, schema normalization
│   │   ├── editor/           # Tiptap editor, toolbar, title, autosave engine
│   │   ├── imports/          # .txt parsing and validation, import action and button
│   │   ├── sharing/          # share/revoke actions, share dialog
│   │   └── workspace/        # sidebar, document list, views, empty states
│   ├── lib/                  # env config, Supabase server and proxy clients
│   └── proxy.ts              # session refresh + route protection
├── supabase/
│   ├── migrations/           # schema, RLS, RPCs, hardening (single source of truth)
│   └── config.toml           # hosted auth settings (sign-up closed, URLs)
├── scripts/provision-demo.mjs  # idempotent demo users + seed documents
├── docker/                   # gateway (nginx), db init SQL, init runner
├── tests/                    # unit/, integration/, e2e/
├── screenshots/              # README screenshots (real app)
├── docs/                     # DOCKER.md, DEVELOPMENT_LOG.md, WALKTHROUGH_SCRIPT.md, DEMO_NARRATION.md, CONTRACTS.md
├── Dockerfile, compose.yaml, netlify.toml
└── README.md, ARCHITECTURE.md, AI_WORKFLOW.md, SUBMISSION.md, WALKTHROUGH.txt
```

## Data model and security

- **Users and profiles:** `auth.users` is managed by Supabase Auth. A trigger creates `public.profiles` (`id`, `email`, `display_name`).
- **Documents:** `id`, `owner_id`, `title` (1–200 characters), `content` (`jsonb`, `type = doc`, 2 MB max), `version`, and timestamps.
- **Document sharing:** `document_shares(document_id, recipient_id, granted_by, created_at)`. The primary key `(document_id, recipient_id)` prevents duplicates.

| Capability | Owner | Shared user | Unauthorized user |
| --- | --- | --- | --- |
| See in workspace / open | ✅ | ✅ | ❌ (`not_found`) |
| Edit and save content | ✅ | ✅ | ❌ |
| Rename | ✅ | ❌ `forbidden` | ❌ |
| Share or remove access | ✅ | ❌ `forbidden` | ❌ |
| Delete | ✅ | ❌ `forbidden` | ❌ |

- **Row-level security** is enabled on all three tables. Clients can only SELECT, filtered by policy. Every mutation goes through a `SECURITY DEFINER` function with an explicit `auth.uid()` check, `search_path = ''`, input validation, and EXECUTE granted only to `authenticated`.
- **Validation:** titles and content are checked in Zod, in SQL, and against the editor schema (unknown nodes and marks are rejected). Imports get a strict UTF-8 check.
- **Demo account limitations:**
  - The credentials are public.
  - A database trigger stops anyone changing a demo account's password or email.
  - Sign-out only ends your own session.
  - Reviewers share the same accounts, so they see each other's documents.
- **Concurrency:** every save sends the version it was based on. A stale version is rejected, so nothing is silently overwritten. There is no merging; reload to continue. A retried save whose response was lost is recognized (same content already stored) and is not reported as a conflict. An editor restored from the browser's back/forward cache checks the server version on open and reloads if it is stale.
- An independent security review was run during development; findings and fixes are in [AI_WORKFLOW.md](AI_WORKFLOW.md). This is a demo-grade deployment, not a production-certified system.

## File handling

| | |
| --- | --- |
| Supported | Plain text `.txt`, UTF-8 (a BOM is accepted) |
| Maximum size | 512 KB of text. A file made of very many short lines can still be refused if its document JSON would exceed the 1.7 MB content limit. |
| Behaviour | Creates a new document owned by you and opens it. Blank lines separate paragraphs; single newlines become line breaks. The title comes from the filename. |
| Validation | Extension, size, non-empty, strict UTF-8 decoding. Checked in the browser for instant feedback and again on the server. |
| Unsupported | `.md`, `.docx`, `.pdf`, `.html` and other formats are rejected with a clear message |
| Storage | No file storage. The text becomes editor JSON and the original file is discarded. HTML-looking text stays literal text. |

## Testing and quality assurance

Observed results from runs on 2026-12-07:

| Check | Command | Result |
| --- | --- | --- |
| Lint | `npm run lint` | Passed (0 errors, 0 warnings) |
| Type check | `npm run typecheck` | Passed (0 errors) |
| Unit tests | `npm run test:unit` | 236 passed (13 files) |
| Authorization integration tests (hosted Supabase, real sessions) | `npm run test:integration` | 78 passed (`authorization.test.ts`, `roles.test.ts`) |
| Production build | `npm run build` | Compiled successfully (routes `/`, `/login`, `/documents/[id]`, `/api/health`; proxy) |
| Browser suite, local dev (9 spec files) | `npm run test:e2e` | 24/24 passed |
| Browser suite, Docker (port 3300, all 7 migrations applied by `init`) | `E2E_BASE_URL=http://localhost:3300 npm run test:e2e` | 21 passed, 1 not run. `page-setup` failed on a size read during a re-render; after a test fix it passed on rerun. `PERF-02` counts documents through the hosted API while the app writes to the Docker database, so it can't pass against Docker (test-environment mismatch). It passes on local and production. |
| Browser suite, production (https://folio.cognetheus.dev, commit `f85fb4b`) | `E2E_BASE_URL=https://folio.cognetheus.dev npm run test:e2e` | 24/24 passed |
| Docker verification | `docker compose config`, `up --build -d`, `ps`, `logs init`, `down`, `up -d` | All services healthy, `init` exit 0, idempotent re-run, data persisted |
| Deployment smoke | `curl /api/health`, `/login` on both URLs; TLS certificate check | 200 and valid Let's Encrypt certificate; HTTP redirects to HTTPS |

**Coverage by requirement:**
- **Browser journey:** sign-in, create, rename, all formatting, save and reload, share, the collaborator's view and edit, the outsider denied by direct URL, import success, and two import rejections. It fails on any hydration error.
- **Integration tests:** every authorization rule (T02–T16), including duplicate shares, stale-save rejection, revocation, anonymous access and validation errors, using the public key exactly as an attacker could.
- **Unit tests:** import parsing and validation, and editor-schema normalization, including rejection of unknown nodes and `javascript:` links.

## Deployment

- **Hosting:** Netlify site `folio-cognetheus` with Netlify's Next.js runtime.
  - Canonical URL https://folio.cognetheus.dev (Hostinger DNS `CNAME folio → folio-cognetheus.netlify.app`).
  - Let's Encrypt certificate managed by Netlify; HTTP redirects to HTTPS.
  - Fallback https://folio-cognetheus.netlify.app.
- **Environment variables (Netlify):** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SITE_URL`. No secret, service-role or database credentials are stored on Netlify.
- **Hosted Supabase:** project `folio` (`kguxhvtwcviulfsczgjw`).
  - Schema via `npx supabase db push`.
  - Auth settings via `npx supabase config push`: sign-up disabled, `site_url` set to the canonical domain, redirect URLs for the fallback and localhost.
- **Deploying:** `npx netlify-cli deploy --build --prod` from a clean checkout of the commit being released. Netlify is not connected to GitHub; deploys are run from the CLI.
- **Verification after each deploy:**
  - `/api/health` returns `{"status":"ok"}`;
  - `/login` returns 200;
  - the Playwright journey passes against the production URL.

## Product decisions and tradeoffs

- **An existing editor (Tiptap), not a custom one:** a mature editing core and a structured JSON model, so the time went into persistence and permissions.
- **Asynchronous collaboration, not real-time sync:**
  - Real-time editing (CRDT or OT, WebSockets) is a large, separate system.
  - Optimistic concurrency gives safe sequential editing without silent overwrites.
- **Managed authentication and persistence (Supabase):** real sessions, RLS and an admin API for reproducible demo users, with no custom auth code.
- **Structured document storage:** JSON instead of HTML. It round-trips formatting exactly and avoids storing executable markup.
- **Modular monolith:** one Next.js app with feature modules. There's no separate backend, queue or cache because nothing needs one.
- **Server-only Supabase access:** the browser never talks to Supabase directly. Sessions can be HttpOnly, and the same image works on Netlify and in Docker without build-time keys.
- **Plain text import only:** it's the required format, and it can be validated rigorously. Markdown and DOCX were deliberately deferred.
- **Saving strategy:** autosave with serialized writes, retries and version checks. Explicit status states make failures visible instead of silently lost.
- **Docker reproducibility:**
  - Reviewers can run the whole stack, including Auth and RLS, with one command.
  - The same migrations run in both environments.
- **Timebox-driven prioritization:** correctness, security and reproducibility came before secondary features such as search, roles and history.

## AI-native engineering workflow

- **ChatGPT** was used for discovery, product scoping, architecture discussion and preparing the execution prompt.
- **Claude Code** did the implementation and verification as a multi-agent session:
  - a lead agent owned the architecture, schema, server actions, integration, deployment and documentation;
  - parallel agents built the editor, the product UI, the Docker stack and the test suites;
  - an independent read-only agent performed an adversarial security review.
- **Skills and tools used:**
  - the Frontend Design skill;
  - Superpowers test-driven development;
  - the Playwright MCP for browser checks;
  - the Supabase, Netlify, GitHub and Docker CLIs.
- **Generated work that was changed or rejected:** examples include Next.js defaults, a Supabase config key that would have disabled email login, and a schema-validation regression that broke headings and was caught by the e2e suite. All are documented with reasons.

Full log with evidence: [AI_WORKFLOW.md](AI_WORKFLOW.md).

## Known limitations

Resolved in the second pass (previously listed here): a single collaborator role, `.txt`-only import with no export, disabled links, seeds matched by title, nested content validated only in the app layer, and file selection before hydration being ignored.

| Limitation | Type | Why |
| --- | --- | --- |
| No real-time co-editing, presence, comments or history | Intentional exclusion | Asynchronous scope; see tradeoffs |
| Concurrent edits are rejected, not merged; your text is kept for copy or download, then you reload | Intentional | Correct and simple; merging needs CRDTs or OT |
| No ownership transfer | Intentional | Timebox |
| No image insertion | Deferred | It needs Supabase Storage in both the hosted and Docker stacks, with storage policies that follow document roles. It didn't fit the timebox safely. |
| PDF export uses the browser's print dialog ("Save as PDF"), not a generated file; page borders may be clipped outside Chromium | Intentional | No server-side PDF renderer in this timebox; labelled honestly in the menu |
| Word export: numbered lists restart at 1, highlights become shading, code language is dropped | Known | Mapping limits of the `docx` library in this timebox |
| On phones the page reflows to the screen width instead of showing the real page size | Intentional | A 210 mm page can't be read on a 390 px screen; exports still use the real size |
| Browser Back (not the in-app back link) after a refused save leaves without asking | Known | The in-app link asks first and tab close or reload is guarded; App Router history navigation can't be cancelled |
| Demo accounts are shared by all reviewers | Infrastructure | Public demo, no sign-up |
| Sharing reveals whether an email belongs to a Folio user | Accepted | Only a signed-in document owner can probe it, and sign-up is closed. A uniform "shared" response would make the dialog report shares that never happened. |
| The workspace lists the 200 most recently updated documents | Known | No pagination yet; far above demo usage |
| Navigation still takes about 0.8–1.3 s on production | Infrastructure | Netlify functions run in us-east-2 and the Supabase project in ap-southeast-2. A function with no database call (`/api/health`) already takes about 1 s. See [Performance](#performance). |
| A signed-out access token stays valid until it expires (up to one hour) | Accepted | Sessions are verified locally with `getClaims()`. Sign-out clears the cookie, so the token isn't sent again. |
| Walkthrough video is not yet uploaded to a public host | Pending | Upload is a human action; the MP4 is in the submission package |
| Docker not run on an amd64 host | Unverified | Images are multi-arch; only arm64 was tested |

## Performance

Measured with `node scripts/measure-navigation.mjs https://folio.cognetheus.dev 4`: Chromium, signed in as Alice, from a click until the destination is usable. Warm figures are medians of three runs after the first.

| Navigation | Before (release v1) | After (second pass) |
| --- | --- | --- |
| Workspace → document | 2331 ms | 1331 ms |
| Document → workspace | 1815 ms | 819 ms |
| Workspace view switch | 1766 ms | 1092 ms |
| Sign in → workspace (first load) | 7795 ms | 6065 ms |

Changes, all measured first:
- Sessions are verified locally with `getClaims()` (ES256 keys), so the proxy and each page no longer call the Auth server across the Pacific.
- The viewer comes from the verified token, which removes a per-request profile query.
- List queries never load document content.
- Links show pending feedback immediately (`useLinkStatus`).
- Actions in progress disable their buttons, and "New document" ignores repeated clicks.

Not changed: Netlify function region and cold starts. That is the remaining floor.

## What I would build next

With another 2–4 hours, in priority order:

1. Add a GitHub Actions workflow running lint, typecheck, unit tests and the Docker e2e journey on every push.
2. Merge-aware conflict handling: show both versions and let the user choose, instead of reload-only.
3. Viewer and editor roles, plus ownership transfer.
4. Version history: snapshot on save, with restore.
5. Markdown import and Markdown/PDF export.
6. Uniform sharing responses with rate limiting, and nested content validation in the database.
7. Search across titles and content.

## Submission deliverables

| Deliverable | Location |
| --- | --- |
| Source code | https://github.com/cognetheus/folio |
| README | [README.md](README.md) |
| Architecture note | [ARCHITECTURE.md](ARCHITECTURE.md) |
| AI workflow note | [AI_WORKFLOW.md](AI_WORKFLOW.md) |
| Submission manifest | [SUBMISSION.md](SUBMISSION.md) |
| Walkthrough link file | [WALKTHROUGH.txt](WALKTHROUGH.txt) |
| Screenshots | [screenshots/](screenshots/) |
| Live deployment | https://folio.cognetheus.dev |
| Docker configuration | [Dockerfile](Dockerfile), [compose.yaml](compose.yaml), [docker/](docker/), [docs/DOCKER.md](docs/DOCKER.md) |
| Google Drive folder | Not uploaded (manual step) |

## Author

**Hassan Ali**, Full-Stack & Applied AI Software Engineer, Cognetheus

- Portfolio: https://cognetheus.dev
- Resume: https://cognetheus.dev/resume
- LinkedIn: https://www.linkedin.com/in/cognetheus/
- GitHub: https://github.com/cognetheus

Developed by [Cognetheus](https://cognetheus.dev).
