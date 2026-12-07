"use client";

import { useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import type { JSONContent } from "@/features/documents/types";
import { downloadText } from "@/features/exports/download";
import { exportFileName, toMarkdown } from "@/features/exports/serialize";
import { reloadDiscardingLocalEdits } from "./use-autosave";
import { AlertCircle, Check } from "lucide-react";
import type { SaveStatus as SaveStatusValue } from "./autosave";
import { useHydrated } from "./use-client-env";
import { ConfirmDialog } from "@/components/confirm-dialog";

const timeFormat: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

function formatSavedAt(date: Date): string {
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? date.toLocaleTimeString(undefined, timeFormat)
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

interface SaveStatusProps {
  status: SaveStatusValue;
  onRetry: () => void;
}

/**
 * Compact save-state indicator. Announces changes politely to assistive tech.
 * Conflicts are explained in a separate banner (see ConflictBanner).
 */
export function SaveStatus({ status, onRetry }: SaveStatusProps) {
  const hydrated = useHydrated();

  let content: ReactNode;
  switch (status.kind) {
    case "saved": {
      const when = hydrated && status.savedAt ? formatSavedAt(status.savedAt) : null;
      content = (
        <>
          <Check aria-hidden size={15} className="shrink-0 text-success" />
          <span className="max-sm:sr-only">
            Saved
            {when && <span className="text-ink-faint"> · {when}</span>}
          </span>
        </>
      );
      break;
    }
    case "dirty":
      content = (
        <>
          <Dot className="bg-ink-faint" />
          <span className="max-sm:sr-only">Unsaved changes</span>
        </>
      );
      break;
    case "saving":
      content = (
        <>
          <Dot className="bg-accent" />
          <span className="max-sm:sr-only">Saving…</span>
        </>
      );
      break;
    case "error":
      content = (
        <>
          <AlertCircle aria-hidden size={15} className="shrink-0 text-danger" />
          <span className="text-danger max-sm:sr-only" title={status.message}>
            Failed to save{status.retrying ? ", retrying" : ""}
          </span>
          <span className="sr-only">{status.message}</span>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-sm px-1.5 py-0.5 font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink"
          >
            Retry
          </button>
        </>
      );
      break;
    case "idle":
      // Read-only view: no save indicator at all.
      return null;
    case "forbidden":
    case "conflict":
      content = (
        <>
          <AlertCircle aria-hidden size={15} className="shrink-0 text-danger" />
          <span className="text-danger max-sm:sr-only">Not saved</span>
        </>
      );
      break;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm text-ink-muted"
    >
      {content}
    </div>
  );
}

function Dot({ className }: { className: string }) {
  return <span aria-hidden className={`size-2 shrink-0 rounded-full ${className}`} />;
}

const BANNER_COPY = {
  conflict: "This document was changed elsewhere. Your latest edits are not saved.",
  forbidden: "Your access changed to view only. Your latest edits are not saved.",
} as const;

interface ConflictBannerProps {
  kind: "conflict" | "forbidden";
  editor: Editor | null;
  title: string;
}

/**
 * Recovery UI after a version conflict or a lost edit permission. Autosave has stopped and
 * the local edits are still in the editor: copy or download them, or explicitly reload the
 * latest version (which discards them). There is no force-overwrite.
 */
export function ConflictBanner({ kind, editor, title }: ConflictBannerProps) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const [confirmingReload, setConfirmingReload] = useState(false);
  const [reloading, setReloading] = useState(false);

  function localMarkdown(): string | null {
    if (!editor || editor.isDestroyed) return null;
    return toMarkdown(JSON.parse(JSON.stringify(editor.getJSON())) as JSONContent);
  }

  async function copy() {
    const markdown = localMarkdown();
    if (markdown === null) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }

  function download() {
    const markdown = localMarkdown();
    if (markdown !== null) downloadText(exportFileName(title, "md"), markdown, "text/markdown");
  }

  function reload() {
    setReloading(true);
    reloadDiscardingLocalEdits();
  }

  const actionClass =
    "shrink-0 rounded-md border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink hover:bg-sunk disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <>
      <div
        role="alert"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-danger-soft px-4 py-2.5 text-sm text-ink sm:px-6"
      >
        <p className="min-w-0 flex-1">
          <span className="font-medium">{BANNER_COPY[kind]}</span>{" "}
          <span className="text-ink-muted">Autosave has stopped. Keep a copy of your version before reloading.</span>
          <span className="sr-only" aria-live="polite">
            {copied === "copied" ? "Copied your version to the clipboard." : copied === "failed" ? "Could not copy to the clipboard." : ""}
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void copy()} disabled={!editor} className={actionClass}>
            {copied === "copied" ? "Copied" : "Copy my version"}
          </button>
          <button type="button" onClick={download} disabled={!editor} className={actionClass}>
            Download my version
          </button>
          <button
            type="button"
            onClick={() => setConfirmingReload(true)}
            aria-haspopup="dialog"
            className={actionClass}
          >
            Reload latest
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmingReload}
        title="Discard your unsaved edits?"
        description="The latest saved version of this document will load. Your unsaved edits on this page are lost unless you copy or download them first."
        confirmLabel="Discard and reload"
        destructive
        pending={reloading}
        onConfirm={reload}
        onCancel={() => setConfirmingReload(false)}
      />
    </>
  );
}
