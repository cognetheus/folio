"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { renameDocumentAction } from "@/features/documents/actions";
import type { DocumentRole } from "@/features/documents/types";

/** Mirrors TITLE_MAX in @/features/documents/validation (kept local to avoid bundling zod). */
const TITLE_MAX = 200;

function validateTitle(value: string): string | null {
  if (value.length === 0) return "Title cannot be empty.";
  if (value.length > TITLE_MAX) return `Title must be at most ${TITLE_MAX} characters.`;
  return null;
}

interface OwnerTitleProps {
  documentId: string;
  initialTitle: string;
}

/** Editable title for the owner. Commits on blur or Enter, Escape reverts. */
export function OwnerTitle({ documentId, initialTitle }: OwnerTitleProps) {
  const [title, setTitle] = useState(initialTitle);
  const [draft, setDraft] = useState(initialTitle);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const skipCommit = useRef(false);
  const errorId = useId();

  const commit = async () => {
    if (skipCommit.current) {
      skipCommit.current = false;
      return;
    }
    const next = draft.trim();
    if (next === title) {
      setDraft(title);
      return;
    }
    const problem = validateTitle(next);
    if (problem) {
      setError(problem);
      setDraft(title);
      return;
    }

    setPending(true);
    setDraft(next);
    let result: Awaited<ReturnType<typeof renameDocumentAction>>;
    try {
      result = await renameDocumentAction(documentId, next);
    } catch {
      result = { ok: false, code: "unknown", error: "Could not reach the server." };
    }
    setPending(false);

    if (result.ok) {
      setTitle(result.data.title);
      setDraft(result.data.title);
      setError(null);
      window.document.title = `${result.data.title} · Folio`;
    } else {
      setError(result.error);
      setDraft(title);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      skipCommit.current = true;
      setDraft(title);
      setError(null);
      event.currentTarget.blur();
    }
  };

  return (
    <div className="relative min-w-0 flex-1">
      <input
        type="text"
        aria-label="Document title"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        value={draft}
        maxLength={TITLE_MAX}
        disabled={pending}
        spellCheck={false}
        onChange={(event) => {
          setDraft(event.target.value);
          if (error) setError(null);
        }}
        onBlur={() => void commit()}
        onKeyDown={onKeyDown}
        className="w-full min-w-0 truncate rounded-md border border-transparent bg-transparent px-2 py-1 font-serif text-lg text-ink hover:border-line focus:border-line-strong focus:bg-surface disabled:text-ink-muted"
      />
      {error && (
        <p
          id={errorId}
          role="alert"
          className="absolute left-2 top-full z-20 mt-1 rounded-sm border border-danger/20 bg-danger-soft px-2 py-1 text-xs text-danger shadow-pop"
        >
          {error}
        </p>
      )}
    </div>
  );
}

/** Read-only title for collaborators, with who shared it and what the reader may do. */
export function SharedTitle({ title, ownerName, role }: { title: string; ownerName: string; role: DocumentRole }) {
  const ability = role === "viewer" ? "You can view and export" : "Can edit";
  return (
    <div className="min-w-0 flex-1 px-2">
      <h1 className="truncate font-serif text-lg text-ink" title={title}>
        {title}
      </h1>
      <p className="truncate text-xs text-ink-muted" title={`Shared by ${ownerName}. ${ability}.`}>
        Shared by {ownerName}
        <span aria-hidden> · </span>
        <span className="sr-only">. </span>
        {ability}
      </p>
    </div>
  );
}
