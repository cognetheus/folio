# Walkthrough recording script (3–5 minutes)

Before recording: open https://folio.cognetheus.dev in a fresh browser window. Prepare a small UTF-8 `.txt` file (for example `Team meeting notes.txt` with two or three paragraphs), and have the repository open in an editor.

## 0:00–0:30 Introduction and scope

- "This is Folio, a lightweight document workspace I built for the Ajaia assignment. You can create and format documents, import text files, and share them with other users. Permissions are enforced by the database."
- "I deliberately scoped it to asynchronous collaboration: people take turns editing, and the system prevents silent overwrites. Real-time co-editing, comments and history were out of scope."
- Show the login page: the three demo accounts, the public-demo notice, and the Developed by Cognetheus link.

## 0:30–1:30 Create, rename, format, save, reopen

- Click **Sign in as Alice**. Point out the workspace views: All, Owned by me, Shared with me.
- Click **New document**. Rename it to "Launch checklist".
- Type a heading line and set **Heading 1**. Add a paragraph with **bold**, *italic* and underlined words, then a bulleted list and a numbered list.
- Point at the save status as it goes Unsaved changes → Saving… → Saved. Mention the 800 ms debounce, serialized saves, and that "Saved" only appears after the server confirms.
- Reload the page to show that the formatting persists, because it's stored as structured Tiptap JSON.

## 1:30–2:00 Import a text file

- Go back to the workspace and click **Import .txt**. Choose the prepared file and show that it opens as a new document owned by Alice.
- Optionally, try a `.md` file to show the "Only .txt files are supported." error. Mention the 512 KB limit, strict UTF-8 validation on both browser and server, and that the text is never interpreted as HTML.

## 2:00–3:00 Share, collaborate, deny

- Open "Launch checklist" and click **Share**. Pick Bob, then click **Share**. Bob appears under "People with access".
- Sign out and sign in as **Bob**. Open **Shared with me** and show "Shared by Alice Morgan". Open the document; the title is read-only for Bob. Add a line and wait for Saved.
- Copy the URL. Sign out, sign in as **Charlie**, and paste the URL. Show "Document unavailable".
- "That isn't hidden UI. Postgres row-level security returned no row, and the mutation functions answer not_found. Bob also can't rename or share; that's enforced in SQL and covered by integration tests."

## 3:00–4:00 Architecture, tests, tradeoffs, AI workflow

- Show the architecture diagram in README or ARCHITECTURE.md:
  - Next.js Server Components and Server Actions;
  - the browser never talks to Supabase;
  - RLS for reads and `SECURITY DEFINER` RPCs for every write.
- Show `tests/integration/authorization.test.ts`: real Alice, Bob and Charlie sessions with the public key, covering sharing rules, stale-save rejection and revocation. Mention the Playwright journey, which passed against production and against Docker.
- Show `docker compose up --build`: Postgres, GoTrue, PostgREST and a gateway, plus an init job that runs the same migrations and seeds the demo users.
- **Tradeoffs:** concurrent edits are rejected rather than merged; there's a single collaborator role; import is `.txt` only.
- **AI workflow:**
  - ChatGPT was used for scoping and the prompt; Claude Code for implementation, with parallel agents for the editor, UI, Docker and tests plus an independent security reviewer.
  - Give one example of a change it caught: a schema-validation fix broke headings, the e2e suite caught it, and it was fixed with a regression test.
- Close: "With more time: roles, version history, merge-aware conflicts, and CI."
