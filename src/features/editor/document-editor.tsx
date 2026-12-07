"use client";

import Link from "next/link";
import { ArrowLeft, Eye } from "lucide-react";
import { EditorContent, useEditor } from "@tiptap/react";
import { documentExtensions } from "./extensions";
import { Placeholder } from "@tiptap/extensions";
import type { CurrentUser, DocumentRecord } from "@/features/documents/types";
import { ShareDialog } from "@/features/sharing/share-dialog";
import { ExportMenu } from "@/features/exports/export-menu";
import { EditorToolbar } from "./editor-toolbar";
import { OwnerTitle, SharedTitle } from "./document-title";
import { ConflictBanner, SaveStatus } from "./save-status";
import { useAutosave } from "./use-autosave";

interface DocumentEditorProps {
  document: DocumentRecord;
  viewer: CurrentUser;
}

export function DocumentEditor({ document: doc, viewer }: DocumentEditorProps) {
  // The database enforces roles; the UI mirrors them so viewers are not invited to type.
  const readOnly = doc.role === "viewer";
  const editor = useEditor({
    extensions: [
      ...documentExtensions,
      Placeholder.configure({ placeholder: readOnly ? "This document is empty." : "Start writing…" }),
    ],
    content: doc.content,
    editable: !readOnly,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "folio-prose min-h-[60vh]",
        "aria-label": "Document content",
        "aria-multiline": "true",
        "aria-readonly": readOnly ? "true" : "false",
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
    enabled: !readOnly,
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
            <SharedTitle title={doc.title} ownerName={doc.ownerName} role={doc.role} />
          )}

          {readOnly ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-sunk px-2 py-1 text-xs font-medium text-ink-muted sm:px-2.5">
              <Eye aria-hidden className="size-3.5" />
              {/* The notice row below repeats this in full on narrow screens. */}
              <span className="max-sm:sr-only">View only</span>
            </span>
          ) : (
            <SaveStatus status={status} onRetry={retry} />
          )}

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ExportMenu editor={editor} title={doc.title} />
            <ShareDialog
              documentId={doc.id}
              isOwner={doc.isOwner}
              ownerName={doc.ownerName}
              ownerEmail={doc.ownerEmail}
              currentUserId={viewer.id}
              role={doc.role}
            />
          </div>
        </div>
        {readOnly ? (
          <p className="border-t border-line px-4 py-2 text-xs text-ink-muted sm:px-6 sm:text-sm">
            You have view-only access. You can read and export this document; ask {doc.ownerName} if you need to
            edit it.
          </p>
        ) : (
          <EditorToolbar editor={editor} />
        )}
        {!readOnly && (status.kind === "conflict" || status.kind === "forbidden") && (
          <ConflictBanner kind={status.kind} editor={editor} title={doc.title} />
        )}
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
