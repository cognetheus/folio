"use client";

import Link from "next/link";
import { ArrowLeft, Eye } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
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
import type { PageSettings } from "@/features/documents/page-settings";
import { PageCanvas } from "./page-setup/page-canvas";
import { PageSetupButton } from "./page-setup/page-setup-dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";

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
        class: "folio-prose min-h-[60vh] outline-none",
        "aria-label": "Document content",
        "aria-multiline": "true",
        "aria-readonly": readOnly ? "true" : "false",
        role: "textbox",
        spellcheck: "true",
      },
    },
  });

  // Focus the editor once on open so typing goes straight into the document. Viewers, touch
  // devices (no surprise keyboard) and anything the user already focused are left alone.
  const autofocused = useRef(false);
  useEffect(() => {
    if (!editor || editor.isDestroyed || readOnly || autofocused.current) return;
    autofocused.current = true;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const active = window.document.activeElement;
    if (active && active !== window.document.body) return;
    editor.commands.focus(editor.isEmpty ? "start" : "end");
  }, [editor, readOnly]);

  // The whole page is a writing surface: clicking empty space below the content continues writing at the end.
  const onCanvasMouseDown = (event: MouseEvent<HTMLElement>) => {
    if (readOnly || !editor || editor.isDestroyed) return;
    if (event.target instanceof Element && event.target.closest(".ProseMirror")) return;
    event.preventDefault();
    editor.commands.focus("end");
  };

  // Page settings live in state so the dialog keeps a stable value; they save with the content.
  const [pageSettings, setPageSettingsState] = useState<PageSettings>(doc.pageSettings);
  const { status, retry, setPageSettings, hasUnsavedWork } = useAutosave({
    documentId: doc.id,
    version: doc.version,
    updatedAt: doc.updatedAt,
    editor,
    enabled: !readOnly,
    pageSettings: doc.pageSettings,
  });
  const applyPageSettings = (settings: PageSettings) => {
    setPageSettingsState(settings);
    setPageSettings(settings);
  };
  const saveRefused = status.kind === "conflict" || status.kind === "forbidden" || status.kind === "error";

  // Leaving with edits the server refused would discard them silently (beforeunload covers only tab close
  // and reload), so in-app navigation back to the list asks first.
  const router = useRouter();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const onBackClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (readOnly || !saveRefused || !hasUnsavedWork()) return;
    event.preventDefault();
    setConfirmLeave(true);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-sm">
        <div className="flex items-center gap-2 px-3 pb-1 pt-2.5 sm:gap-3 sm:px-4">
          <Link
            href="/"
            onClick={onBackClick}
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
            {!readOnly && (
              <PageSetupButton
                settings={pageSettings}
                onChange={applyPageSettings}
                disabled={status.kind === "conflict" || status.kind === "forbidden"}
              />
            )}
            <ExportMenu editor={editor} title={doc.title} pageSettings={pageSettings} />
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

      <main className="flex-1 px-0 py-0 sm:px-6 sm:py-10" onMouseDown={onCanvasMouseDown}>
        {/* Real page size on larger screens; on phones the page reflows to the screen width. */}
        <PageCanvas
          settings={pageSettings}
          className={`max-sm:min-h-0! max-sm:w-full! max-sm:px-5! max-sm:py-8! max-sm:shadow-none! max-sm:ring-0! sm:rounded-sm ${readOnly ? "" : "cursor-text"}`}
        >
          {editor ? <EditorContent editor={editor} /> : <EditorSkeleton />}
        </PageCanvas>
      </main>

      <ConfirmDialog
        open={confirmLeave}
        title="Leave without saving?"
        description="Your latest edits were not saved. Copy or download them first if you want to keep them."
        confirmLabel="Leave without saving"
        cancelLabel="Stay"
        destructive
        onConfirm={() => {
          setConfirmLeave(false);
          router.push("/");
        }}
        onCancel={() => setConfirmLeave(false)}
      />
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
