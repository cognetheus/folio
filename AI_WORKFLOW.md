# AI workflow

This is a factual record of how AI tools were used to build Folio, and of what was verified, changed or rejected along the way. Times are CST on 2026-12-07. The development window started at 03:38.

## Tools and configuration

| Tool | Used for |
| --- | --- |
| ChatGPT | Discovery, product scoping, architecture discussion, and preparing the execution prompt and its addenda (Docker, branding, custom domain, README requirements, time limit). |
| Claude Code (VS Code extension) | All implementation, testing, deployment and documentation in this repository. |

- **Model:** Claude Opus 5.5 (`claude-opus-5-5`).
- **Mode:** the session ran with "ultracode" enabled, which favours multi-agent execution and verification. The exact reasoning-effort setting is not visible from inside the session.

### Skills, plugins and tools actually invoked

| Skill or tool | How it was used |
| --- | --- |
| `frontend-design` skill | Invoked by the lead (03:47) to set the design direction and tokens, and by the UI agent before building the login, workspace and share dialog. |
| `code-review` skill (high effort) | Run by the lead at 04:31 over `src`, `supabase`, `scripts` and `docker` before release. Ten findings; dispositions below. |
| `superpowers:test-driven-development` skill | Invoked by the test agent. The tests characterize code that already existed, so they passed on first run. The agent reported that honestly instead of claiming red-green. |
| Playwright MCP plugin | The lead's interactive browser checks: sign-in, editor, persistence, share dialog on Docker. |
| `@playwright/test` | The automated browser journey against local dev, Docker and production. |
| Supabase CLI 3.5.0 | `link`, `db push`, `migration list`, `config diff` and `config push`, and `projects api-keys --reveal` to get the admin key for the provisioning run only. |
| Netlify CLI 27.23.0 | Site creation, env vars, deploys, custom domain, TLS certificate. |
| Docker / Compose | Building and verifying the self-contained local stack. |
| Kokoro-82M (open-weight TTS), Playwright page video, FFmpeg | The walkthrough video. The narration is **AI-generated with a synthetic voice** (Kokoro British English voice `bm_george`), not a recording or clone of Hassan Ali's voice. The script is `scripts/record-demo.mjs`; the narration text is `docs/DEMO_NARRATION.md`. |
| GitHub over SSH, `git` | Conventional, incremental commits pushed to `cognetheus/folio`. |
| Next.js bundled docs (`node_modules/next/dist/docs`) | API verification for Next.js 16 (`proxy.ts`, async params, `serverActions.bodySizeLimit`). |

## Agents and responsibilities

| Agent | Scope | Outcome |
| --- | --- | --- |
| Lead (main session) | Architecture and contracts (`docs/CONTRACTS.md`), SQL schema, RLS, RPCs, server actions and queries, provisioning script, Supabase and Netlify setup, integration, bug fixes, deployment, documentation | Owned final engineering judgement and all integration |
| B: editor | Tiptap editor, toolbar, title, autosave engine, editor route | Delivered in about 5 minutes; typecheck and lint clean; autosave logic exercised with a scripted fake |
| C: product UI | Login, workspace, sidebar, share dialog, import button, attribution, loading, error and not-found pages | Delivered in about 4 minutes; typecheck and lint clean |
| Infra | Dockerfile, `compose.yaml`, gateway, init runner, `docs/DOCKER.md` | Verified a fresh-volume launch, RLS through the stack, and persistence |
| Tests | Vitest unit and authorization integration suites, Playwright specs | 53 unit + 24 integration passing at delivery; no SQL bugs found |
| Reviewer (read-only) | Independent adversarial security and data-integrity review | No authorization bypass; 9 lower-severity findings (below) |

Agents worked in parallel on disjoint files, against shared contracts the lead had written first. The lead integrated their work, ran it in a real browser, and fixed defects the agents couldn't see.

## Where AI materially accelerated the work

- Parallel delivery of the editor, UI, Docker stack and tests while the lead set up Supabase, Netlify and the domain.
- Exhaustive authorization tests with real sessions (T02–T16 plus negative cases), written in one pass.
- An adversarial review that probed the live API with the public key and found issues the implementers hadn't considered.
- A self-hosted Supabase stack assembled from the official compose reference, with every image checked as multi-arch.

## Suggestions and defaults that were changed or rejected

| Item | Source | What happened and why |
| --- | --- | --- |
| `cacheComponents: true` in `next.config.ts` | create-next-app default | Disabled. Every authenticated page reads cookies, and the classic dynamic model was simpler and lower-risk within the timebox. |
| `NEXT_PUBLIC_SUPABASE_*` variables in the browser (suggested in the prompt) | Prompt | Changed. All Supabase calls are server-side, so the same image works in Docker and on Netlify without build-time keys, and sessions can be HttpOnly. `NEXT_PUBLIC_*` names are still accepted as fallbacks. |
| `[auth.email] enable_signup = false` | Lead's first config draft | Rejected after `supabase config diff` and the CLI's deprecation notice showed the key was being renamed to `auth.email.enabled`. That suggested it toggles the whole email provider, which would have disabled password sign-in. Only `auth.enable_signup = false` was pushed; signup returns 400 and Alice still signs in (200). |
| Secret key from `supabase projects api-keys` | CLI output | The first attempt failed with "Invalid API key" because the key was masked. Re-run with `--reveal`. The key was used only as an environment variable for one provisioning process and never written to the repository or Netlify. |
| Demo passwords imported into the client share dialog | UI agent | The agent flagged it. The lead split the module: `demo-identities.ts` (no passwords, client-safe) and `demo-users.ts` (server). |
| `Intl.DateTimeFormat` with `dateStyle` + `timeZoneName` | UI agent | Crashed the workspace at runtime; found by the lead in the browser. Fixed. |
| Default (global) `signOut()` | Implementation and tests | The reviewer showed it ends every session on shared demo accounts. Changed to local scope in the app, the provisioning script and the test cleanup. A later e2e failure on production turned out to be exactly this: a concurrent run's cleanup signed out the browser session. |
| Server-side content validation via `Node.fromJSON(...).toJSON()` | Lead's fix for a reviewer finding | Caused a regression: ProseMirror `attrs` are null-prototype objects that React can't serialize across the server/client boundary. Headings and lists then failed to save and reload. The Playwright journey caught it; the fix and a unit test assert plain-object output. |
| Netlify site name `folio` | Requested | Taken globally (422). The human chose `folio-cognetheus`. |
| Logo text and "Folio" wordmark set in Literata | UI agent | Replaced by the supplied brand-kit SVG logos and palette when the brand kit arrived. |

## Security review findings and their disposition

The independent reviewer found no authorization bypass. Direct table writes, cross-user RPCs and anonymous access were all refused. Other findings:

| Finding | Disposition |
| --- | --- |
| Anyone signed in as a demo user could change its password and lock others out | **Fixed.** A trigger on `auth.users` blocks credential changes for demo accounts. Verified: `updateUser` is refused and the original password still works. |
| Global sign-out ends other reviewers' sessions | **Fixed.** Local scope everywhere. |
| Edits lost if you navigate away during an in-flight save | **Fixed.** The autosaver snapshots content on dispose. |
| Only the top level of content was validated, so unknown nodes or `javascript:` links could be stored and the editor would silently blank the page | **Fixed in the app layer.** Schema validation on save; the editor refuses to open invalid content; links disabled. Database-level nested validation is documented as remaining. |
| Collaborators of the same document could see each other's profiles | **Fixed.** The policy was narrowed to owner/collaborator pairs. |
| App and database measured the 2 MB size limit differently | **Fixed.** The app limit is now 1.7 MB, leaving margin. |
| Session cookie readable by JavaScript | **Fixed.** HttpOnly and SameSite=Lax; Secure in production. |
| Sharing reveals whether an email belongs to a user | **Accepted and documented.** Low impact with public demo accounts. |
| A lost save response can show a conflict against your own write | **Fixed later** (see the code review below). |

## Pre-release code review (code-review skill) and dispositions

| Finding | Disposition |
| --- | --- |
| The provisioning script's repair path reset demo passwords, which the new credential guard now blocks | **Fixed.** It confirms the email and re-verifies sign-in; otherwise it stops with a clear message. |
| A save whose response was lost was retried with the old version and reported as a conflict | **Fixed in SQL.** `save_document` returns the current row when the stored content already equals the submitted content. Integration test T15b. |
| Browser Back could restore an editor holding an old version, so the next save conflicted | **Fixed.** On open, the editor checks the server version and reloads if it is stale and nothing has been typed. |
| An expired session surfaced as "Something went wrong" (anon has no EXECUTE grant) | **Fixed.** Permission-denied-for-function and JWT errors map to `not_authenticated`. Unit tests added. |
| A `.txt` under 512 KB made of many short lines could exceed the content limit only after upload | **Fixed.** The generated JSON size is checked during import. Unit test added. |
| `profiles.email` did not follow an auth email change | **Fixed.** Trigger on `auth.users` email updates. |
| `handle_new_user` could fail on a display name over 120 characters or a user without an email | **Fixed.** |
| Title truncation could split an emoji | **Fixed.** Truncation by code point. Unit test added. |
| Provisioning matches seed documents by title | **Accepted and documented.** |
| The workspace lists at most 200 documents | **Accepted and documented.** |

## Second pass: hardening and stretch work (05:18–06:48 CST)

The second 90-minute pass started from a verified release: commit `89f7750`, tagged `release-v1`, with rollback deploy `6b168cef`. The lead wrote the role contract first (types, queries, server actions, `docs/CONTRACTS.md` v2), then ran agents in parallel on disjoint files. Requirements added during the pass (navigation performance, in-app dialogs, editor formatting, DOCX import) went to new agents instead of interrupting running ones.

| Agent | Scope | Skill invoked (confirmed in its transcript) | Outcome |
| --- | --- | --- | --- |
| A: data integrity | Roles migration, SQL nested-content validation, `seed_key`, provisioning, role integration tests | `supabase:supabase-postgres-best-practices` | Migration tested on Docker in a rolled-back transaction, then pushed to hosted. 0 of 14 local and 0 of 3 hosted documents failed the new validator. Roles suite: 30 tests (53 after page setup). |
| B: editor and files | Markdown import, `.md`/`.txt` export, hydration-safe import control, unsaved-work recovery | `superpowers:test-driven-development` | Red-green on the parser, which hung on a 512 KB adversarial input before the fix. Files e2e passed. |
| C: product UI | Role-aware share dialog, read-only viewer page, role badges, mobile fixes | `frontend-design:frontend-design` | Checked in a browser at 1440 px and 390 px as owner, editor and viewer. |
| E: formatting | Font, size, colour, highlight, alignment, strikethrough, safe links with an in-app popover | `frontend-design`, `superpowers:test-driven-development` | Off-list pasted values are stripped, not rejected, at the lead's request; 52 validation unit tests. |
| F: interaction | Confirm dialog, toasts, pending links, duplicate-click guard; replaced every `window.confirm` | `frontend-design:frontend-design` | No native dialogs remain (the `beforeunload` guard is intentionally kept). |
| G: Word import | DOCX import (mammoth → allowlisted HTML mapping → editor JSON), Markdown links and strikethrough | `superpowers:test-driven-development` | See README → File handling. |
| D1, D2 and verifiers | Independent review of `release-v1..HEAD`, role/dialog/duplicate-click e2e against production, a skeptical re-check of each finding | `superpowers:verification-before-completion` (QA) | See below. |
| H: editor UX | Editor autofocus, a page-wide writing surface, selection kept across toolbar use, every native `<select>` replaced with an accessible Radix dropdown | `frontend-design:frontend-design` | Typecheck, lint and 236 unit tests passed; formatting, journey and focus e2e passed 6/6. It left one failure: R19a. The lead traced it to Radix portalling the role list behind the modal `<dialog>` top layer and fixed it by rendering the list inside the dialog. J had flagged the same risk. |
| I: export | Radix export menu, Word (.docx) export with page size and orientation, print / save-as-PDF | `superpowers:test-driven-development` | 221 unit tests passing at hand-off, 18 of them for export. The unzipped DOCX XML is checked for `w:pgSz` (A4 portrait 11906×16838, landscape swapped with `orient="landscape"`). The export e2e passed 3/3 and inspected the downloaded files; PDF is honestly labelled as the browser's print dialog. |
| J: page setup | `page_settings` column and validator, 4-argument `save_document`, page setup dialog, page canvas, orientation | `supabase:supabase-postgres-best-practices` | Tested on Docker, then pushed to hosted with a dry run first. The 3-argument call from the already-deployed app still resolves and keeps the stored settings, so the deploy order didn't matter. Roles integration: 53 tests, including landscape round trips, editor reads, viewer `forbidden` and 9 invalid shapes. Orientation changes the real page dimensions, not a CSS rotation. |

**Decisions made with evidence rather than by assumption:**
- **Navigation latency.** Before changing anything, the lead measured production: 1.8–2.3 s per navigation, 7.8 s sign-in. The cause was found, not guessed: Netlify functions run in us-east-2, Supabase in ap-southeast-2, and each page made 3–4 sequential trans-Pacific calls. The JWKS endpoint showed ES256 signing keys, so `getClaims()` could verify sessions locally. The measured result is in README → Performance.
- **Agent A drafted the formatting allowlist migration** while E was still building the editor. The lead checked it value-by-value against E's constants and pushed it.
- **Pasted formatting.** E's first design rejected off-list fonts and colours on save. The lead changed it to strip them, because text pasted from other sites would otherwise make a document impossible to save.
- **User enumeration.** A recommended against a uniform "shared" response, because the dialog would then report shares that never happened. Accepted and documented.
- **Images were deferred.** They need Storage buckets and role-aware policies in both the hosted and Docker stacks, which the remaining time couldn't verify safely.
- **Independent review (D1) found three real issues.** A skeptical verifier confirmed each one against the code:
  - **Medium:** unsaved edits could be lost when navigating in the app after a save was refused. Fixed; see the commit log.
  - **Low:** pasted ordered-list attributes were accepted by the editor but rejected by the database.
  - **Low:** C1 control characters in a link passed the client check but failed the database check.

  Both low findings were fixed with regression tests (`8116592`). No authorization bypass was found.
- **Production QA (D2)** ran `tests/e2e/roles.spec.ts` against https://folio.cognetheus.dev with 6 of 6 passing:
  - viewer share, editor save, and a live downgrade while the editor was open;
  - the in-app delete dialog (no native dialogs);
  - exactly one document from a triple-clicked "New document";
  - navigation feedback in 16 ms.

  The seed share was intact afterwards, and no test documents were left behind.
- **Two e2e failures were test bugs, not app bugs.** The lead reproduced both in the browser before changing the tests: a prompt-based link test superseded by the popover, and macOS `Home`/`End` keys that don't move the cursor in Chromium.

## Human decisions

Made by Hassan Ali during the session:
- The Netlify site is `folio-cognetheus`, with the canonical domain `folio.cognetheus.dev`. Hassan created the DNS CNAME at Hostinger.
- The brand kit (logos, favicons, OG image, palette) was supplied and placed in `public/`.
- Requirements added mid-session: Docker Compose, a hard 180-minute limit, a living README, Conventional Commits, and no co-author trailers.
- Instruction to decide autonomously without asking questions.

## Verification performed

Final code, observed 2026-12-07:
- Lint and typecheck: clean.
- Unit tests: 236 passed.
- Authorization integration tests: 78 passed, against hosted Supabase with real sessions.
- Playwright: 24/24 on local dev and 24/24 on production (https://folio.cognetheus.dev, deployed commit `f85fb4b`).
- Docker (port 3300, all 7 migrations applied by `init`, idempotent re-run): 21 passed, 1 not run.
  - `page-setup` failed on a size read during a re-render. It passed after a test fix.
  - `PERF-02` can't pass against Docker, because it counts documents through the hosted API while the app writes to its own database.
- Hosted: migrations are pushed with a dry run first, provisioning is idempotent, signup is closed, and the TLS certificate is valid.
- The walkthrough was recorded against production, and its duration and frames were checked with ffprobe.

## Remaining limitations

See README → Known limitations. **The human's final inspection of the application and of this document is pending at the time of writing.**
