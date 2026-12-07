"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import type { CurrentUser, DocumentRecord } from "@/features/documents/types";
import { ShareDialog } from "@/features/sharing/share-dialog";
import { EditorToolbar } from "./editor-toolbar";
import { OwnerTitle, SharedTitle } from "./document-title";
import { ConflictBanner, SaveStatus } from "./save-status";
import { useAutosave } from "./use-autosave";

interface DocumentEditorProps {
  document: DocumentRecord;
  viewer: CurrentUser;
}

export function DocumentEditor({ document: doc }: DocumentEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        // No link UI yet: keep pasted/typed links but don't navigate away on click while editing.
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Placeholder.configure({ placeholder: "Start writing…" }),
    ],
    content: doc.content,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "folio-prose min-h-[60vh]",
        "aria-label": "Document content",
        "aria-multiline": "true",
        role: "textbox",
        spellcheck: "true",
      },
    },
  });

  const { status, retry } = useAutosave({
    documentId: doc.id,
    version: doc.version,
    updatedAt: doc.updatedAt,
    editor,
  });

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-sm">
        <div className="flex items-center gap-2 px-3 pb-1 pt-2.5 sm:gap-3 sm:px-4">
          <Link
            href="/"
            aria-label="Back to documents"
            title="Back to documents"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-sunk hover:text-ink"
          >
            <ArrowLeft aria-hidden size={18} />
          </Link>

          {doc.isOwner ? (
            <OwnerTitle documentId={doc.id} initialTitle={doc.title} />
          ) : (
            <SharedTitle title={doc.title} ownerName={doc.ownerName} />
          )}

          <SaveStatus status={status} onRetry={retry} />

          <div className="shrink-0">
            <ShareDialog
              documentId={doc.id}
              isOwner={doc.isOwner}
              ownerName={doc.ownerName}
              ownerEmail={doc.ownerEmail}
            />
          </div>
        </div>
        <EditorToolbar editor={editor} />
        {status.kind === "conflict" && <ConflictBanner />}
      </header>

      <main className="flex-1 px-0 py-0 sm:px-6 sm:py-10">
        <article
          className="mx-auto w-full max-w-[816px] border-line bg-surface px-5 py-8 shadow-page sm:rounded-sm sm:border sm:px-12 sm:py-12 lg:px-16 lg:py-14"
        >
          {editor ? <EditorContent editor={editor} /> : <EditorSkeleton />}
        </article>
      </main>
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div aria-hidden className="min-h-[60vh] space-y-4" data-testid="editor-skeleton">
      <div className="h-4 w-11/12 rounded-sm bg-sunk" />
      <div className="h-4 w-full rounded-sm bg-sunk" />
      <div className="h-4 w-10/12 rounded-sm bg-sunk" />
      <div className="h-4 w-7/12 rounded-sm bg-sunk" />
    </div>
  );
}
