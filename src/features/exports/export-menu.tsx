"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { ChevronDown, Download } from "lucide-react";
import type { JSONContent } from "@/features/documents/types";
import { buttonClass } from "@/components/button-styles";
import { downloadText } from "./download";
import { exportFileName, toMarkdown, toPlainText } from "./serialize";

interface ExportMenuProps {
  editor: Editor | null;
  title: string;
}

/**
 * Download the current document as Markdown or plain text. Works for every role:
 * it only reads the editor's content and builds the file in the browser.
 */
export function ExportMenu({ editor, title }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function download(format: "md" | "txt") {
    if (!editor || editor.isDestroyed) return;
    const doc = JSON.parse(JSON.stringify(editor.getJSON())) as JSONContent;
    if (format === "md") downloadText(exportFileName(title, "md"), toMarkdown(doc), "text/markdown");
    else downloadText(exportFileName(title, "txt"), toPlainText(doc), "text/plain");
    setOpen(false);
    triggerRef.current?.focus();
  }

  const itemClass =
    "flex w-full items-center rounded-sm px-3 py-2 text-left text-sm text-ink hover:bg-sunk focus-visible:bg-sunk";

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={!editor}
        onClick={() => setOpen((value) => !value)}
        className={buttonClass("ghost", "sm")}
      >
        <Download aria-hidden className="size-4" />
        <span className="max-sm:sr-only">Export</span>
        <ChevronDown aria-hidden className="size-3.5" />
      </button>
      {open && (
        <ul
          id={menuId}
          aria-label="Export options"
          className="absolute right-0 z-20 mt-1 w-60 rounded-md border border-line bg-surface p-1 shadow-lg"
        >
          <li>
            <button type="button" className={itemClass} onClick={() => download("md")} autoFocus>
              Download as Markdown (.md)
            </button>
          </li>
          <li>
            <button type="button" className={itemClass} onClick={() => download("txt")}>
              Download as plain text (.txt)
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
