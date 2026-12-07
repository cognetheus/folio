"use client";

import type { ReactNode } from "react";
import { AlertCircle, Check } from "lucide-react";
import type { SaveStatus as SaveStatusValue } from "./autosave";
import { useHydrated } from "./use-client-env";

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

export function ConflictBanner() {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-danger-soft px-4 py-2.5 text-sm text-ink sm:px-6"
    >
      <p className="min-w-0 flex-1">
        <span className="font-medium">This document changed elsewhere.</span>{" "}
        <span className="text-ink-muted">
          Autosave is paused and your recent edits are still on this page. Copy anything you need, then reload to get
          the latest version.
        </span>
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="shrink-0 rounded-md border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink hover:bg-sunk"
      >
        Reload
      </button>
    </div>
  );
}
