"use client";

import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp } from "lucide-react";
import { importTextFileAction } from "@/features/imports/actions";
import { DOCX, IMPORT_ACCEPT, parseImportFile, precheckDocxFile } from "@/features/imports/parse-import";
import { buttonClass } from "@/components/button-styles";
import { FormMessage } from "@/components/form-message";
import { Spinner } from "@/components/spinner";
import { useToast } from "@/components/toast";
import { useHydrated } from "@/features/editor/use-client-env";

/**
 * Imports a .txt, Markdown or Word (.docx) file as a new document. Text formats are fully
 * parsed in the browser for instant feedback; Word files only get an extension/size pre-check
 * here and are converted on the server. Validates on the client for instant
 * feedback; the server validates again before creating the document.
 *
 * The control stays disabled ("Loading…") until the page is hydrated, so a file cannot be
 * chosen before the change handler exists. A file that was nevertheless selected before
 * hydration (e.g. by automation) is picked up once the component mounts.
 */
export function ImportButton({ className }: { className?: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const inputRef = useRef<HTMLInputElement>(null);
  const helpId = useId();
  const errorId = useId();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  const importFile = useCallback(
    (file: File) => {
      setError(null);
      startTransition(async () => {
        if (DOCX.test(file.name.trim())) {
          const precheck = precheckDocxFile(file.name, file.size);
          if (!precheck.ok) {
            setError(precheck.error);
            return;
          }
        } else {
          const parsed = parseImportFile(file.name, new Uint8Array(await file.arrayBuffer()));
          if (!parsed.ok) {
            setError(parsed.error);
            return;
          }
        }
        const formData = new FormData();
        formData.set("file", file);
        const result = await importTextFileAction(formData);
        if (result.ok) {
          const { title, warnings } = result.data;
          const message = `Imported ${title ?? file.name}`;
          toast(warnings?.length ? `${message} — ${warnings.join("; ")}` : message, { variant: "success" });
          router.push(`/documents/${result.data.id}`);
        } else {
          setError(result.error);
        }
      });
    },
    [router, toast],
  );

  // Never drop a selection made before hydration.
  useEffect(() => {
    const input = inputRef.current;
    const file = input?.files?.[0];
    if (!input || !file) return;
    input.value = "";
    importFile(file);
  }, [importFile]);

  function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow choosing the same file again
    if (!file) return;
    importFile(file);
  }

  const ready = hydrated && !pending;

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept={IMPORT_ACCEPT}
        onChange={onChange}
        disabled={!ready}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="import-file-input"
      />
      <button
        type="button"
        onClick={() => {
          if (ready) inputRef.current?.click();
        }}
        disabled={!ready}
        aria-disabled={!ready}
        aria-busy={!hydrated || pending}
        aria-describedby={error ? `${helpId} ${errorId}` : helpId}
        title="TXT, Markdown or Word (.docx)"
        className={buttonClass("secondary", "md", "w-full")}
      >
        {!hydrated || pending ? <Spinner /> : <FileUp aria-hidden className="size-4" />}
        {!hydrated ? "Loading…" : pending ? "Importing…" : "Import file"}
      </button>
      <p id={helpId} className="mt-1.5 text-xs text-ink-faint">
        TXT, Markdown or Word (.docx) — up to 512 KB for text, 4 MB for Word
      </p>
      {error && (
        <FormMessage tone="error" id={errorId} className="mt-1.5">
          {error}
        </FormMessage>
      )}
    </div>
  );
}
