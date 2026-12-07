"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteDocumentAction } from "@/features/documents/actions";
import { buttonClass } from "@/components/button-styles";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Spinner } from "@/components/spinner";
import { useToast } from "@/components/toast";

/** Owner-only delete behind an in-app confirmation dialog. */
export function DeleteDocumentButton({ documentId, title }: { documentId: string; title: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  function confirmDelete() {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    startTransition(async () => {
      const result = await deleteDocumentAction(documentId);
      inFlight.current = false;
      if (result.ok) {
        setOpen(false);
        toast("Document deleted", { variant: "success" });
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        disabled={pending}
        aria-haspopup="dialog"
        aria-label={`Delete “${title}”`}
        title="Delete"
        className={buttonClass("ghost", "sm", "w-8 px-0 hover:text-danger")}
      >
        {pending ? <Spinner /> : <Trash2 aria-hidden className="size-4" />}
      </button>
      <ConfirmDialog
        open={open}
        title={`Delete “${title}”?`}
        description="Anyone you shared it with loses access too. This can't be undone."
        confirmLabel={pending ? "Deleting" : "Delete document"}
        destructive
        pending={pending}
        error={error}
        onConfirm={confirmDelete}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
