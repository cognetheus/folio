"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteDocumentAction } from "@/features/documents/actions";
import { buttonClass } from "@/components/button-styles";
import { Spinner } from "@/components/spinner";

/** Owner-only delete with a confirmation prompt. */
export function DeleteDocumentButton({ documentId, title }: { documentId: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove() {
    if (!window.confirm(`Delete “${title}”? Collaborators lose access too. This can't be undone.`)) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteDocumentAction(documentId);
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <span className="inline-flex items-center gap-2">
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`Delete “${title}”`}
        title="Delete"
        className={buttonClass("ghost", "sm", "w-8 px-0 hover:text-danger")}
      >
        {pending ? <Spinner /> : <Trash2 aria-hidden className="size-4" />}
      </button>
    </span>
  );
}
