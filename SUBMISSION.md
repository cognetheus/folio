# Folio: submission manifest

## Live deployment and reviewer access

| | |
| --- | --- |
| **Live app (verified)** | https://folio.cognetheus.dev |
| Fallback (verified) | https://folio-cognetheus.netlify.app |
| Repository | https://github.com/cognetheus/folio |
| Walkthrough video | `media/folio-product-walkthrough.mp4` in the submission package (4:02, AI-generated narration). Hosted link pending; see [WALKTHROUGH.txt](WALKTHROUGH.txt) |

| Demo account | Email | Password |
| --- | --- | --- |
| Alice (owner of "Q3 Launch Plan", shared with Bob) | `alice@folio.example` | `FolioDemo-Alice-2026!` |
| Bob (collaborator) | `bob@folio.example` | `FolioDemo-Bob-2026!` |
| Charlie (no access) | `charlie@folio.example` | `FolioDemo-Charlie-2026!` |

Use the one-click **Sign in as …** buttons on the login page. These are shared public demo accounts, so don't enter confidential content.

## Details

| | |
| --- | --- |
| Assignment | Ajaia Full Stack Product Engineer |
| Candidate | Hassan Ali |
| Product | Folio (Write. Share. Collaborate.) |
| Developer website | https://cognetheus.dev |

## Quick evaluation (about 5 minutes)

1. Sign in as **Alice**. Click **New document**, rename it, and type. Apply bold, italic, underline, Heading 1, and bulleted and numbered lists. Wait for **Saved**, then reload: everything persists.
2. Click **Import .txt** in the workspace and pick a UTF-8 `.txt` file. It opens as a new document. A `.md` or empty file is rejected.
3. In your document, click **Share**, choose Bob, and click **Share**.
4. Sign in as **Bob**. The document is under **Shared with me**; edit it and it saves. Bob can't rename or share it.
5. Sign in as **Charlie** and open the document URL. You get "Document unavailable" (database-enforced).

## Run locally (Docker, no accounts or keys)

```bash
git clone https://github.com/cognetheus/folio.git
cd folio
docker compose up --build
# open http://localhost:3000. Stop with `docker compose down`; `docker compose down -v` deletes all local data.
```

Migrations and the demo users are applied and provisioned automatically. See [docs/DOCKER.md](docs/DOCKER.md).

## Included files

| Path | Contents |
| --- | --- |
| `README.md` | Reviewer-first overview, requirement traceability, setup, tests, limitations |
| `ARCHITECTURE.md` | Architecture note with system and ER diagrams |
| `AI_WORKFLOW.md` | AI usage, agents, changed or rejected suggestions, verification |
| `SUBMISSION.md` | This manifest |
| `WALKTHROUGH.txt` | Walkthrough video details; hosted link pending |
| `media/folio-product-walkthrough.mp4` | Narrated product walkthrough (submission package only, not in Git) |
| `docs/WALKTHROUGH_SCRIPT.md`, `docs/DEMO_NARRATION.md` | Recording script; narration used for the video |
| `scripts/record-demo.mjs` | `npm run demo:record`: records, narrates and merges the walkthrough |
| `docs/DOCKER.md`, `docs/DEVELOPMENT_LOG.md`, `docs/CONTRACTS.md` | Docker guide, timestamped development ledger, agent contracts |
| `src/` | Next.js application (routes, feature modules, Supabase clients, proxy) |
| `supabase/migrations/`, `supabase/config.toml` | Schema, RLS, RPCs, hardening; hosted auth settings |
| `scripts/provision-demo.mjs` | Idempotent demo user and sample document provisioning |
| `tests/` | Unit, authorization integration and Playwright e2e tests |
| `Dockerfile`, `compose.yaml`, `.dockerignore`, `docker/` | Self-contained local stack |
| `netlify.toml`, `.env.example`, `package.json`, `package-lock.json` | Deployment and configuration |
| `screenshots/` | Real application screenshots |
| `public/` | Brand assets (logos, favicons, OG image) |

## Working functionality (verified)

- Demo sign-in with real Supabase Auth sessions; sign-up closed.
- Create, rename (owner), delete (owner); All, Owned and Shared views with ownership indicators.
- Tiptap rich text: bold, italic, underline, H1–H3, bulleted and numbered lists, undo/redo, shortcuts.
- Autosave with explicit save states, retries, an unsaved-changes guard, and optimistic concurrency (stale saves rejected).
- `.txt` import (UTF-8, 512 KB, validated in the browser and on the server).
- Sharing by email with revoke; collaborators can edit but not rename or share; outsiders are denied by RLS.
- Hosted deployment with a custom domain and HTTPS; Docker Compose with automatic initialization and persistence.

## Automated test results (observed 2026-12-07)

| Suite | Result |
| --- | --- |
| Lint / typecheck | Passed / passed |
| Unit (Vitest) | 67 passed |
| Authorization integration (Vitest, real sessions, hosted Supabase) | 25 passed |
| Production build | Succeeded |
| Playwright journey + import (4 tests) | 4/4 local dev · 4/4 Docker (fresh volume, and again after the review-fix migration) · 4/4 production (https://folio.cognetheus.dev, after the review fixes) |

## Known limitations

- Asynchronous collaboration only: concurrent edits are rejected with a conflict, not merged. No real-time editing, comments or history.
- One collaborator role (edit); no ownership transfer; `.txt` import only; links disabled.
- Demo accounts are shared by all reviewers.
- Sharing reveals whether an email belongs to a user.
- Nested content is validated in the app layer, not in SQL.
- Docker was verified on macOS arm64 only.

## Incomplete requirements

- **Walkthrough video hosting:** the video is recorded and included, but has not been uploaded to Drive, Loom or YouTube.
- **Google Drive upload:** not performed, because no authorized upload was done. The local submission package is prepared instead (see the final report).

## Highest-value improvements with another 2–4 hours

1. Add CI (lint, typecheck, unit tests, Docker e2e).
2. Merge-aware conflict resolution instead of reload-only.
3. Viewer and editor roles, plus ownership transfer.
4. Version history with restore.
5. Markdown import and export.
