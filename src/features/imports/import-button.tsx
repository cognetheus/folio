"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp } from "lucide-react";
import { importTextFileAction } from "@/features/imports/actions";
import { IMPORT_ACCEPT, parseTextImport } from "@/features/imports/text-import";
import { buttonClass } from "@/components/button-styles";
import { FormMessage } from "@/components/form-message";
import { Spinner } from "@/components/spinner";

/**
 * Imports a .txt file as a new document. Validates on the client for instant feedback;
 * the server validates again before creating the document.
 */
export function ImportButton({ className }: { className?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const helpId = useId();
  const errorId = useId();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow choosing the same file again
    if (!file) return;
    setError(null);
    startTransition(async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = parseTextImport(file.name, bytes);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      const formData = new FormData();
      formData.set("file", file);
      const result = await importTextFileAction(formData);
      if (result.ok) {
        router.push(`/documents/${result.data.id}`);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept={IMPORT_ACCEPT}
        onChange={onChange}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={pending}
        aria-describedby={error ? `${helpId} ${errorId}` : helpId}
        className={buttonClass("secondary", "md", "w-full")}
      >
        {pending ? <Spinner /> : <FileUp aria-hidden className="size-4" />}
        {pending ? "Importing" : "Import .txt"}
      </button>
      <p id={helpId} className="mt-1.5 text-xs text-ink-faint">
        Plain text (.txt), up to 512 KB
      </p>
      {error && (
        <FormMessage tone="error" id={errorId} className="mt-1.5">
          {error}
        </FormMessage>
      )}
    </div>
  );
}
