"use client";

import { type ReactNode, type RefObject, useCallback, useEffect, useId, useRef, useState } from "react";
import { buttonClass } from "@/components/button-styles";
import { Spinner } from "@/components/spinner";

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: ReactNode;
  /** Optional extra detail, e.g. a list of what will be lost. */
  consequences?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Styles Confirm as a danger action and puts initial focus on Cancel. */
  destructive?: boolean;
  /** Disables both actions, shows a spinner on Confirm and blocks Escape. */
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  /** Where focus goes on close if the element that opened the dialog no longer exists. */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
};

const dangerSolid = "bg-danger text-white hover:bg-danger/90";

/**
 * Accessible confirmation built on the native modal <dialog>: the browser provides the
 * focus trap, inert background and top-layer stacking (it also works inside another dialog).
 */
export function ConfirmDialog({
  open,
  title,
  description,
  consequences,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
  pending = false,
  error = null,
  onConfirm,
  onCancel,
  fallbackFocusRef,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  // Latest values for native event handlers without re-binding.
  const state = useRef({ open, pending, onCancel, fallbackFocusRef });
  useEffect(() => {
    state.current = { open, pending, onCancel, fallbackFocusRef };
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      (destructive ? cancelRef : confirmRef).current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
    // `destructive` only matters at open time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Close if unmounted while open, so the page never stays inert.
  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      aria-busy={pending || undefined}
      onCancel={(event) => {
        // Escape: never dismiss mid-action. React propagates cancel/close through the
        // component tree, so stop them reaching an enclosing dialog's handlers.
        event.preventDefault();
        event.stopPropagation();
        if (!state.current.pending) state.current.onCancel();
      }}
      onClose={(event) => {
        event.stopPropagation();
        // Browsers usually restore focus themselves; make sure it lands on the opener.
        const opener = openerRef.current;
        openerRef.current = null;
        if (document.activeElement === document.body || !document.activeElement) {
          if (opener?.isConnected) opener.focus();
          else state.current.fallbackFocusRef?.current?.focus();
        }
        // Closed by something other than our `open` prop (e.g. form method=dialog).
        if (state.current.open) state.current.onCancel();
      }}
      onClick={(event) => event.stopPropagation()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-ink/30"
    >
      <div className="p-5 sm:p-6">
        <h2 id={titleId} className="font-serif text-xl font-medium text-balance">
          {title}
        </h2>
        <div id={descId} className="mt-2 text-sm text-ink-muted">
          {description}
        </div>
        {consequences ? <div className="mt-3 text-sm text-ink-muted">{consequences}</div> : null}
        {error ? (
          <p role="alert" className="mt-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={pending}
            className={buttonClass("secondary")}
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={pending}
            aria-disabled={pending || undefined}
            className={buttonClass("primary", "md", destructive ? dangerSolid : undefined)}
          >
            {pending ? <Spinner /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

export type ConfirmOptions = Omit<ConfirmDialogProps, "open" | "pending" | "error" | "onConfirm" | "onCancel">;

/**
 * Promise-based confirmation for simple, synchronous decisions.
 * Render `dialog` somewhere in the component; `await confirm({...})` resolves true or false.
 */
export function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolverRef.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  // Resolve a dangling promise if the owner unmounts.
  useEffect(() => () => resolverRef.current?.(false), []);

  const dialog = (
    <ConfirmDialog
      open={options !== null}
      title={options?.title ?? ""}
      description={options?.description ?? null}
      consequences={options?.consequences}
      confirmLabel={options?.confirmLabel ?? "Confirm"}
      cancelLabel={options?.cancelLabel}
      destructive={options?.destructive}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  );

  return { confirm, dialog };
}
