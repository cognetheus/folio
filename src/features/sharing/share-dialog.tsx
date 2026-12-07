"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Lock, UserPlus, Users, X } from "lucide-react";
import { DEMO_IDENTITIES as DEMO_USERS } from "@/features/auth/demo-identities";
import type { ActionResult, Collaborator } from "@/features/documents/types";
import {
  listCollaboratorsAction,
  revokeShareAction,
  shareDocumentAction,
} from "@/features/sharing/actions";
import { Avatar } from "@/components/avatar";
import { buttonClass } from "@/components/button-styles";
import { FormMessage } from "@/components/form-message";
import { Spinner } from "@/components/spinner";

type Message = { tone: "error" | "success"; text: string };

function errorText(result: Extract<ActionResult<unknown>, { ok: false }>): string {
  if (result.code === "forbidden") return "Only the owner can share this document.";
  if (result.code === "invalid_recipient") return result.error || "No Folio user has that email address.";
  return result.error;
}

/**
 * Self-contained share control: a trigger button plus a modal dialog.
 * Owners can add and remove collaborators; collaborators see who has access.
 */
export function ShareDialog({
  documentId,
  isOwner,
  ownerName,
  ownerEmail,
}: {
  documentId: string;
  isOwner: boolean;
  ownerName: string;
  ownerEmail: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descId = useId();
  const emailId = useId();
  const messageId = useId();

  const [collaborators, setCollaborators] = useState<Collaborator[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [sharing, startSharing] = useTransition();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<Message | null>(null);

  const ownerKey = ownerEmail.toLowerCase();
  const sharedEmails = new Set((collaborators ?? []).map((c) => c.email.toLowerCase()));
  const suggestions = DEMO_USERS.filter(
    (u) => u.email.toLowerCase() !== ownerKey && !sharedEmails.has(u.email.toLowerCase()),
  );

  function load() {
    setLoadError(null);
    startLoading(async () => {
      const result = await listCollaboratorsAction(documentId);
      if (result.ok) setCollaborators(result.data);
      else setLoadError(errorText(result));
    });
  }

  function open() {
    setMessage(null);
    dialogRef.current?.showModal();
    if (isOwner) inputRef.current?.focus();
    load();
  }

  function close() {
    dialogRef.current?.close();
  }

  function share(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipient = email.trim().toLowerCase();
    if (!recipient) {
      setMessage({ tone: "error", text: "Enter the email address of a Folio user." });
      inputRef.current?.focus();
      return;
    }
    if (recipient === ownerKey) {
      setMessage({ tone: "error", text: "You already own this document." });
      return;
    }
    setMessage(null);
    startSharing(async () => {
      const result = await shareDocumentAction(documentId, recipient);
      if (!result.ok) {
        setMessage({ tone: "error", text: errorText(result) });
        return;
      }
      setCollaborators(result.data);
      setEmail("");
      const person = result.data.find((c) => c.email.toLowerCase() === recipient);
      setMessage({ tone: "success", text: `${person?.displayName ?? recipient} can now edit this document.` });
    });
  }

  function remove(collaborator: Collaborator) {
    setMessage(null);
    setRemovingId(collaborator.id);
    startSharing(async () => {
      const result = await revokeShareAction(documentId, collaborator.id);
      setRemovingId(null);
      if (!result.ok) {
        setMessage({ tone: "error", text: errorText(result) });
        return;
      }
      setCollaborators(result.data);
      setMessage({ tone: "success", text: `${collaborator.displayName} no longer has access.` });
    });
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        className={buttonClass(isOwner ? "primary" : "secondary")}
      >
        {isOwner ? <UserPlus aria-hidden className="size-4" /> : <Users aria-hidden className="size-4" />}
        {isOwner ? "Share" : "Shared"}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClose={() => triggerRef.current?.focus()}
        onClick={(event) => {
          if (event.target === dialogRef.current) close();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-ink/30"
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId} className="font-serif text-xl font-medium">
              Share document
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className={buttonClass("ghost", "sm", "-mt-1 -mr-2 w-8 px-0")}
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <p id={descId} className="mt-1 text-sm text-ink-muted">
            Collaborators can view and edit. Only the owner can rename or share.
          </p>

          {isOwner ? (
            <form onSubmit={share} className="mt-5" noValidate>
              <label htmlFor={emailId} className="block text-sm font-medium">
                Add people by email
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  ref={inputRef}
                  id={emailId}
                  type="email"
                  autoComplete="off"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby={message ? messageId : undefined}
                  className="h-9 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-3 text-sm placeholder:text-ink-faint focus-visible:border-accent"
                />
                <button type="submit" disabled={sharing} className={buttonClass("primary")}>
                  {sharing && removingId === null && <Spinner />}
                  Share
                </button>
              </div>
              {suggestions.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-ink-faint">Demo accounts:</span>
                  {suggestions.map((u) => (
                    <button
                      key={u.key}
                      type="button"
                      onClick={() => {
                        setEmail(u.email);
                        setMessage(null);
                        inputRef.current?.focus();
                      }}
                      className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-muted hover:border-line-strong hover:bg-sunk hover:text-ink"
                    >
                      {u.displayName}
                    </button>
                  ))}
                </div>
              )}
            </form>
          ) : (
            <p className="mt-5 flex items-center gap-2 rounded-md bg-sunk px-3 py-2.5 text-sm text-ink-muted">
              <Lock aria-hidden className="size-4 shrink-0 text-ink-faint" />
              Only the owner can share this document.
            </p>
          )}

          {message && (
            <FormMessage tone={message.tone} id={messageId} className="mt-3">
              {message.text}
            </FormMessage>
          )}

          <h3 className="mt-6 text-sm font-medium">People with access</h3>
          <ul className="mt-2 divide-y divide-line border-y border-line" aria-busy={loading}>
            <li className="flex items-center gap-3 py-2.5">
              <Avatar name={ownerName} className="size-8 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{ownerName}</p>
                <p className="truncate text-xs text-ink-muted">{ownerEmail}</p>
              </div>
              <span className="text-xs text-ink-muted">Owner</span>
            </li>
            {loading && collaborators === null && (
              <li className="flex items-center gap-2 py-3 text-sm text-ink-muted" role="status">
                <Spinner /> Loading collaborators
              </li>
            )}
            {collaborators?.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={c.displayName} className="size-8 text-sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.displayName}</p>
                  <p className="truncate text-xs text-ink-muted">{c.email}</p>
                </div>
                {isOwner ? (
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    disabled={sharing}
                    aria-label={`Remove ${c.displayName}`}
                    className={buttonClass("danger", "sm")}
                  >
                    {removingId === c.id && <Spinner />}
                    Remove
                  </button>
                ) : (
                  <span className="text-xs text-ink-muted">Can edit</span>
                )}
              </li>
            ))}
            {collaborators?.length === 0 && !loading && (
              <li className="py-3 text-sm text-ink-muted">
                {isOwner ? "Not shared with anyone yet." : "No collaborators."}
              </li>
            )}
          </ul>
          {loadError && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <FormMessage tone="error">{loadError}</FormMessage>
              <button type="button" onClick={load} className={buttonClass("secondary", "sm")}>
                Try again
              </button>
            </div>
          )}

          <div className="mt-6 flex justify-end">
            <button type="button" onClick={close} className={buttonClass("secondary")}>
              Done
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
