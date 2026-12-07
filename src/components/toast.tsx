"use client";

import clsx from "clsx";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

export type ToastVariant = "success" | "error" | "info";
export type ToastOptions = { variant?: ToastVariant };

type ToastItem = { id: number; message: string; variant: ToastVariant };
type ToastApi = { toast: (message: string, options?: ToastOptions) => void };

const DURATION_MS = 4000;
const MAX_VISIBLE = 3;

const noop: ToastApi = { toast: () => {} };
const ToastContext = createContext<ToastApi>(noop);

/** Returns `{ toast }`. Outside a ToastProvider it is a harmless no-op. */
export function useToast(): ToastApi {
  return useContext(ToastContext);
}

const icons = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
} as const;

const iconColor = {
  success: "text-success",
  error: "text-danger",
  info: "text-accent",
} as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, options?: ToastOptions) => {
    const id = ++nextId.current;
    setItems((current) => [...current, { id, message, variant: options?.variant ?? "info" }].slice(-MAX_VISIBLE));
  }, []);

  const api = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Always mounted so screen readers pick up additions. */}
      <div
        role="status"
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:items-end sm:p-6"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(DURATION_MS);

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onDismiss(item.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(1000, remaining.current - (Date.now() - started));
    };
  }, [paused, item.id, onDismiss]);

  const Icon = icons[item.variant];

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
      className="pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-lg border border-line bg-surface py-2.5 pr-2 pl-3 text-sm text-ink shadow-pop"
    >
      <Icon aria-hidden className={clsx("mt-0.5 size-4 shrink-0", iconColor[item.variant])} />
      <p className="min-w-0 flex-1 py-px break-words">
        {item.variant === "error" ? <span className="sr-only">Error: </span> : null}
        {item.message}
      </p>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Dismiss notification"
        className="-my-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-ink-faint hover:bg-sunk hover:text-ink"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}
