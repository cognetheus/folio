"use client";

import { useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Download, FileCode2, FileText, FileType2, Loader2, Printer } from "lucide-react";
import type { JSONContent } from "@/features/documents/types";
import type { PageSettings } from "@/features/documents/page-settings";
import { buttonClass } from "@/components/button-styles";
import { useToast } from "@/components/toast";
import { downloadBlob, downloadText } from "./download";
import { EXPORT_MIME_TYPES, exportFileName, toMarkdown, toPlainText } from "./serialize";

interface ExportMenuProps {
  editor: Editor | null;
  title: string;
  pageSettings?: PageSettings;
}

type Format = "txt" | "md" | "docx" | "pdf";

const ITEMS: { format: Format; label: string; icon: typeof FileText }[] = [
  { format: "txt", label: "Plain text (.txt)", icon: FileText },
  { format: "md", label: "Markdown (.md)", icon: FileCode2 },
  { format: "docx", label: "Microsoft Word (.docx)", icon: FileType2 },
  { format: "pdf", label: "PDF (print / save as PDF)", icon: Printer },
];

/**
 * Export the current document. Works for every role: it only reads the editor's content and builds the file in
 * the browser (no server round trip). The Word and print modules are loaded on demand.
 */
export function ExportMenu({ editor, title, pageSettings }: ExportMenuProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Format | null>(null);
  const pendingRef = useRef(false);

  async function run(format: Format) {
    if (pendingRef.current || !editor || editor.isDestroyed) return;
    pendingRef.current = true;
    setPending(format);
    try {
      const doc = JSON.parse(JSON.stringify(editor.getJSON())) as JSONContent;
      if (format === "pdf") {
        const { printDocument } = await import("./print");
        await printDocument(editor.getHTML(), { title, pageSettings });
        toast("Opened the print dialog — choose “Save as PDF” to create a PDF.", { variant: "info" });
      } else {
        const fileName = exportFileName(title, format);
        if (format === "docx") {
          const { toDocx } = await import("./docx");
          downloadBlob(fileName, await toDocx(doc, { title, pageSettings }));
        } else {
          const text = format === "md" ? toMarkdown(doc) : toPlainText(doc);
          downloadText(fileName, text, EXPORT_MIME_TYPES[format]);
        }
        toast(`Exported ${fileName}`, { variant: "success" });
      }
      setOpen(false);
    } catch {
      toast("Export failed. Please try again.", { variant: "error" });
    } finally {
      pendingRef.current = false;
      setPending(null);
    }
  }

  const itemClass =
    "flex w-full cursor-default select-none items-center gap-2 rounded-sm px-3 py-2 text-left text-sm text-ink outline-none data-[highlighted]:bg-sunk data-[disabled]:opacity-50";

  return (
    <DropdownMenu.Root open={open} onOpenChange={(next) => (pendingRef.current && !next ? undefined : setOpen(next))}>
      <DropdownMenu.Trigger asChild disabled={!editor}>
        <button type="button" aria-label="Export" className={buttonClass("ghost", "sm")}>
          <Download aria-hidden className="size-4" />
          <span className="max-sm:sr-only" aria-hidden>
            Export
          </span>
          <ChevronDown aria-hidden className="size-3.5" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          aria-busy={pending !== null}
          className="z-50 w-64 rounded-md border border-line bg-surface p-1 shadow-lg"
        >
          <DropdownMenu.Label className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-ink-muted">
            Download as
          </DropdownMenu.Label>
          {ITEMS.map(({ format, label, icon: Icon }) => (
            <DropdownMenu.Item
              key={format}
              className={itemClass}
              disabled={pending !== null && pending !== format}
              aria-disabled={pending !== null || undefined}
              onSelect={(event) => {
                // Keep the menu open while the file is being built; it closes on success.
                event.preventDefault();
                void run(format);
              }}
            >
              {pending === format ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <Icon aria-hidden className="size-4 text-ink-muted" />
              )}
              <span>{label}</span>
              {pending === format && <span className="sr-only">(preparing…)</span>}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
