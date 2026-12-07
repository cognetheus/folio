"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { createDocumentAction } from "@/features/documents/actions";
import { buttonClass, type ButtonVariant } from "@/components/button-styles";
import { FormMessage } from "@/components/form-message";
import { Spinner } from "@/components/spinner";

/** Creates an untitled document and opens it in the editor. */
export function NewDocumentButton({
  label = "New document",
  variant = "primary",
  className,
}: {
  label?: string;
  variant?: ButtonVariant;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Synchronous guard: state updates aren't visible to a second click in the same frame.
  const creating = useRef(false);
  const [busy, setBusy] = useState(false);

  function create() {
    if (creating.current) return;
    creating.current = true;
    setBusy(true);
    setError(null);
    startTransition(async () => {
      const result = await createDocumentAction();
      if (result.ok) {
        // Stay locked until the editor route replaces this component.
        router.push(`/documents/${result.data.id}`);
      } else {
        creating.current = false;
        setBusy(false);
        setError(result.error);
      }
    });
  }

  const showPending = pending || busy;

  return (
    <div className={className}>
      <button
        type="button"
        onClick={create}
        disabled={showPending}
        aria-busy={showPending || undefined}
        className={buttonClass(variant, "md", "w-full")}
      >
        {showPending ? <Spinner /> : <Plus aria-hidden className="size-4" />}
        {showPending ? "Creating…" : label}
      </button>
      {error && <FormMessage tone="error" className="mt-2">{error}</FormMessage>}
    </div>
  );
}
