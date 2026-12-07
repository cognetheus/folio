"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Lock, UserPlus, Users, X } from "lucide-react";
import { DEMO_IDENTITIES as DEMO_USERS } from "@/features/auth/demo-identities";
import type { ActionResult, Collaborator, DocumentRole, ShareRole } from "@/features/documents/types";
import {
  listCollaboratorsAction,
  revokeShareAction,
  shareDocumentAction,
  updateShareRoleAction,
} from "@/features/sharing/actions";
import { Avatar } from "@/components/avatar";
import { buttonClass } from "@/components/button-styles";
import { FormMessage } from "@/components/form-message";
import { Spinner } from "@/components/spinner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useToast } from "@/components/toast";

type Message = { tone: "error" | "success"; text: string };

const ROLE_OPTIONS: { value: ShareRole; label: string; description: string }[] = [
  { value: "editor", label: "Editor", description: "Can view and edit" },
  { value: "viewer", label: "Viewer", description: "Can view and export, cannot edit" },
];

const roleLabel = (role: ShareRole) => (role === "viewer" ? "Viewer" : "Editor");
const roleAbility = (role: ShareRole) => (role === "viewer" ? "view" : "edit");

const selectClass =
  "h-9 shrink-0 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink focus-visible:border-accent disabled:opacity-60";

function errorText(result: Extract<ActionResult<unknown>, { ok: false }>): string {
  if (result.code === "forbidden") return "Only the owner can share this document.";
  if (result.code === "invalid_recipient") return result.error || "No Folio user has that email address.";
  if (result.code === "invalid_role") return "Choose either Editor or Viewer.";
  return result.error;
}

/**
 * Self-contained share control: a trigger button plus a modal dialog.
 * Owners add people with a role, change roles and remove access.
 * Collaborators get a read-only list of who has access and their own role.
 */
export function ShareDialog({
  documentId,
  isOwner,
  ownerName,
  ownerEmail,
  currentUserId,
  role,
}: {
  documentId: string;
  isOwner: boolean;
  ownerName: string;
  ownerEmail: string;
  /** The signed-in user, used to mark "you" in the list. */
  currentUserId?: string;
  /** The signed-in user's role on this document. */
  role?: DocumentRole;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descId = useId();
  const emailId = useId();
  const messageId = useId();
  const roleId = useId();
  const roleHintId = useId();

  const [collaborators, setCollaborators] = useState<Collaborator[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [sharing, startSharing] = useTransition();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [newRole, setNewRole] = useState<ShareRole>("editor");
  const [roleChangingId, setRoleChangingId] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<Collaborator | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const { toast } = useToast();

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
      const result = await shareDocumentAction(documentId, recipient, newRole);
      if (!result.ok) {
        setMessage({ tone: "error", text: errorText(result) });
        if (result.code !== "invalid_recipient" && result.code !== "invalid_role") {
          toast("Could not share the document", { variant: "error" });
        }
        return;
      }
      setCollaborators(result.data);
      setEmail("");
      const person = result.data.find((c) => c.email.toLowerCase() === recipient);
      const granted = `${person?.displayName ?? recipient} can now ${roleAbility(person?.role ?? newRole)} this document.`;
      setMessage({ tone: "success", text: granted });
      toast(granted, { variant: "success" });
    });
  }

  function changeRole(collaborator: Collaborator, next: ShareRole) {
    // Not disabled while pending, so keyboard focus stays on the select; extra changes are ignored.
    if (next === collaborator.role || sharing) return;
    setMessage(null);
    setRoleChangingId(collaborator.id);
    // Optimistic: show the new role at once, roll back if the database refuses.
    setCollaborators((list) => list?.map((c) => (c.id === collaborator.id ? { ...c, role: next } : c)) ?? list);
    startSharing(async () => {
      const result = await updateShareRoleAction(documentId, collaborator.id, next);
      setRoleChangingId(null);
      if (!result.ok) {
        setCollaborators((list) =>
          list?.map((c) => (c.id === collaborator.id ? { ...c, role: collaborator.role } : c)) ?? list,
        );
        setMessage({ tone: "error", text: `Could not change ${collaborator.displayName}'s role. ${errorText(result)}` });
        toast(`Could not change ${collaborator.displayName}'s role`, { variant: "error" });
        return;
      }
      setCollaborators(result.data);
      const updated = `${collaborator.displayName} is now ${next === "editor" ? "an editor" : "a viewer"}.`;
      setMessage({ tone: "success", text: updated });
      toast(updated, { variant: "success" });
    });
  }

  function remove(collaborator: Collaborator) {
    if (removingId) return;
    setMessage(null);
    setRemoveError(null);
    setRemovingId(collaborator.id);
    startSharing(async () => {
      const result = await revokeShareAction(documentId, collaborator.id);
      setRemovingId(null);
      if (!result.ok) {
        // Shown inside the confirmation, which stays open so the owner can retry or cancel.
        setRemoveError(errorText(result));
        toast(`Could not remove ${collaborator.displayName}'s access`, { variant: "error" });
        return;
      }
      setPendingRemoval(null);
      setCollaborators(result.data);
      const removed = `${collaborator.displayName} no longer has access.`;
      setMessage({ tone: "success", text: removed });
      toast(removed, { variant: "success" });
      // The removed row (and its focused button) is gone; keep focus inside the dialog.
      inputRef.current?.focus();
    });
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        className={buttonClass(isOwner ? "primary" : "secondary", "md", "max-sm:w-9 max-sm:px-0")}
      >
        {isOwner ? <UserPlus aria-hidden className="size-4" /> : <Users aria-hidden className="size-4" />}
        {/* Icon-only on narrow screens; the text stays as the accessible name. */}
        <span className="max-sm:sr-only">{isOwner ? "Share" : role === "viewer" ? "Access" : "Shared"}</span>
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
            {isOwner
              ? "Choose what each person can do. Only you can rename, share or delete this document."
              : "People who can open this document. Only the owner can rename or share it."}
          </p>

          {isOwner ? (
            <form onSubmit={share} className="mt-5" noValidate>
              <label htmlFor={emailId} className="block text-sm font-medium">
                Add people by email
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2 sm:flex-nowrap">
                <input
                  ref={inputRef}
                  id={emailId}
                  type="email"
                  autoComplete="off"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby={message ? messageId : undefined}
                  className="h-9 min-w-0 flex-1 basis-full rounded-md border border-line-strong bg-surface px-3 text-sm placeholder:text-ink-faint focus-visible:border-accent sm:basis-auto"
                />
                <select
                  id={roleId}
                  aria-label="Role for new collaborator"
                  aria-describedby={roleHintId}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as ShareRole)}
                  className={`${selectClass} flex-1 sm:flex-none`}
                >
                  {ROLE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <button type="submit" disabled={sharing} className={buttonClass("primary")}>
                  {sharing && removingId === null && roleChangingId === null && <Spinner />}
                  Share
                </button>
              </div>
              <p id={roleHintId} className="mt-1.5 text-xs text-ink-muted">
                {ROLE_OPTIONS.map((o, i) => (
                  <span key={o.value}>
                    {i > 0 && " "}
                    <span className="font-medium text-ink">{o.label}:</span> {o.description.toLowerCase()}.
                  </span>
                ))}
              </p>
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
              <span>
                {role === "viewer"
                  ? "You can view and export this document."
                  : role === "editor"
                    ? "You can view and edit this document."
                    : "You have access to this document."}{" "}
                Only the owner manages access.
              </span>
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
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                <Avatar name={c.displayName} className="size-8 text-sm" />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium">
                    {c.displayName}
                    {c.id === currentUserId && <span className="font-normal text-ink-muted"> (you)</span>}
                  </p>
                  <p className="truncate text-xs text-ink-muted">{c.email}</p>
                </div>
                {isOwner ? (
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    {roleChangingId === c.id && <Spinner />}
                    <select
                      aria-label={`Role for ${c.email}`}
                      value={c.role}
                      aria-busy={roleChangingId === c.id}
                      onChange={(e) => changeRole(c, e.target.value as ShareRole)}
                      className={`${selectClass} h-8`}
                    >
                      {ROLE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setRemoveError(null);
                        setPendingRemoval(c);
                      }}
                      aria-haspopup="dialog"
                      disabled={sharing}
                      aria-label={`Remove ${c.displayName}`}
                      className={buttonClass("danger", "sm")}
                    >
                      {removingId === c.id && <Spinner />}
                      Remove
                    </button>
                  </div>
                ) : (
                  <span className="shrink-0 text-xs text-ink-muted">{roleLabel(c.role)}</span>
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
          <ConfirmDialog
            open={pendingRemoval !== null}
            title={`Remove ${pendingRemoval?.displayName ?? "this person"}'s access?`}
            description={`${pendingRemoval?.email ?? "They"} will no longer be able to open this document. You can share it with them again later.`}
            confirmLabel={removingId ? "Removing" : "Remove access"}
            destructive
            pending={removingId !== null}
            error={removeError}
            onConfirm={() => pendingRemoval && remove(pendingRemoval)}
            onCancel={() => setPendingRemoval(null)}
            fallbackFocusRef={inputRef}
          />
        </div>
      </dialog>
    </>
  );
}
