"use client";

import { useState, useTransition } from "react";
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

  function create() {
    setError(null);
    startTransition(async () => {
      const result = await createDocumentAction();
      if (result.ok) {
        router.push(`/documents/${result.data.id}`);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={create}
        disabled={pending}
        className={buttonClass(variant, "md", "w-full")}
      >
        {pending ? <Spinner /> : <Plus aria-hidden className="size-4" />}
        {pending ? "Creating" : label}
      </button>
      {error && <FormMessage tone="error" className="mt-2">{error}</FormMessage>}
    </div>
  );
}
