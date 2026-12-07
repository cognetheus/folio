# Folio walkthrough narration

This is the narration for `media/folio-product-walkthrough.mp4`. Each `##` section is one chapter. `npm run demo:record` records the matching chapter of the production app and holds each chapter at least as long as its narration.

The narrator is a generic synthetic voice produced by text-to-speech (Kokoro, British English male voice `bm_george`). The disclosure is in the written materials ([VIDEO_DESCRIPTION.md](VIDEO_DESCRIPTION.md), [AI_WORKFLOW.md](../AI_WORKFLOW.md)), not in the narration.

The text is written to be spoken, so some names are spelled the way they should sound.

## intro

Folio is a lightweight collaborative document workspace, developed by Hassan Ali under Cognetheus. It focuses on a reliable document lifecycle: creating and editing rich text, storing it safely, and sharing it with exactly the right people.

## workspace

Reviewers sign in with one click, using public demo accounts backed by real Supabase sessions. Alice's workspace separates documents she owns from documents shared with her, and every row shows who owns it and what access you have.

## editor

Alice creates a new document and names it Folio, Product Planning Demo. The Tiptap editor supports headings, bold, italic and underline, lists, text colour and safe links, inserted from an in-app dialog. Page setup switches the page to landscape, with real page dimensions, margins and an optional border, saved with the document so every collaborator sees the same layout. Changes save automatically, and the header moves from saving to saved. After a refresh, everything returns exactly as written, because the document is stored as structured JSON that is validated on the server and again inside the database.

## files

Next, file handling. Alice imports a Markdown file of team meeting notes, and then a Word document. Headings, emphasis, lists and safe links become an editable Folio document, while raw HTML, scripts and images never reach the editor. Plain text works too, and any document can be exported as plain text, Markdown or a Word file that keeps its page size and orientation, or printed to PDF.

## sharing

Sharing is role based. Alice gives Bob editor access to the planning document, and gives Charlie viewer access to the meeting notes. Only the owner can manage access, and every permission is enforced by Postgres, not by the interface.

## editor-role

Bob finds the planning document under Shared with me. As an editor he can change the content, but he cannot rename it or share it again. He adds a line, Reviewed by Bob, ready for the next iteration, and it saves.

## viewer-role

Charlie opens the meeting notes as a viewer. The document is fully readable, the formatting tools are gone, and nothing pretends to save. A direct write to the API is refused as well.

## denied

The planning document was never shared with Charlie. Even with the exact address, Folio shows Document unavailable, without confirming that it exists. Every save also carries the version it started from, so a stale edit is rejected instead of silently overwriting newer work, and the editor keeps your unsaved text so you can copy or download it.

## architecture

Under the hood, Folio is a Next JS application where every Supabase call runs on the server, so the browser never holds a database key. Row level security governs reads, and every write goes through a database function that checks the caller's role. It runs on Netlify with hosted Supabase, or locally with a single docker compose command.

## workflow

Folio was built in two timeboxed passes with Claude Code. Parallel agents owned the database, the editor and the interface, while independent review agents challenged their work. Suggestions that did not hold up were changed or rejected, and the reasons are recorded in the AI workflow document. Real time co-editing was deliberately left out in favour of reliable asynchronous collaboration.

## closing

Folio. Write, share, collaborate. Live at folio dot cognetheus dot dev, with the source on GitHub.
