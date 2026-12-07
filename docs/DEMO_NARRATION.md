# Folio walkthrough narration

The narration for `media/folio-product-walkthrough.mp4`. The voice is synthetic: text-to-speech generated from this file, not a recording of Hassan Ali. Each `##` section is one chapter. `npm run demo:record` records the matching chapter of the production app and holds it at least as long as its narration.

The text is written to be spoken, so some names are spelled the way they should sound.

## intro

This is Folio, a lightweight document workspace built for the Ajaia full stack assignment by Hassan Ali. Folio lets you write rich text documents, import plain text files, and share them with other people, with every access rule enforced by the database. This narration is AI generated, and everything you are about to see is the live production deployment at folio dot cognetheus dot dev.

## workspace

Reviewers sign in with one click, as one of three demo accounts. These are real Supabase Auth sessions held in HTTP-only cookies, and public sign up is closed. Alice lands in her workspace. Documents she owns and documents shared with her are listed separately, so ownership is always clear.

## editor

Alice creates a new document and names it Folio, Product Planning Demo. The editor is built on Tiptap. She adds a heading, then bold, italic and underlined text, a bulleted list and a numbered list. Folio saves automatically, shortly after typing stops, and the status in the header moves from saving to saved. After a reload, the document comes back exactly as written, because the content is stored as structured JSON and checked against the editor schema on the server.

## import

Next, importing. Alice uploads a plain text file called Team Meeting Notes. The file is checked in the browser and again on the server: UTF 8 only, up to 512 kilobytes, and never interpreted as HTML. Blank lines become paragraphs, and the file name becomes the title. The text opens as a new document that she owns.

## share

Now sharing. Alice opens the share dialog on her planning document and adds Bob by email. Only the owner can share, rename, remove access or delete a document.

## collaborate

Bob signs in. The document appears under Shared with me, labelled with its owner. He can't rename it or share it again, but he can edit it. He adds a line, Reviewed by Bob, ready for the next iteration, and it saves. Every save carries the version it was based on, so a stale edit is rejected as a conflict instead of silently overwriting someone else's work.

## denied

Charlie has no access. Even with the exact address, he sees Document unavailable. Row level security in Postgres returns nothing, so Folio doesn't even confirm that the document exists.

## architecture

Under the hood, Folio is a Next JS 16 App Router application. Every Supabase call happens on the server, in server components and server actions, so the browser never holds a database key. Reads go through row level security policies, and every write goes through a database function that checks who is calling. The same build runs on Netlify against hosted Supabase, or locally with a single docker compose up, which starts Postgres, authentication, the API, migrations and demo data.

## workflow

Folio was built with Claude Code in a time boxed session, with parallel agents for the editor, the interface, Docker and tests, followed by an independent security review and a code review. Their findings, the suggestions that were rejected, and the reasons are written up in the AI workflow document. The deliberate tradeoffs are asynchronous collaboration instead of real time editing, a single collaborator role, and plain text import only.

## closing

Folio is live at folio dot cognetheus dot dev, and the source is on GitHub at cognetheus slash folio. Thanks for watching.
