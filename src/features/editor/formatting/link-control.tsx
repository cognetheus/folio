"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Editor } from "@tiptap/react";
import clsx from "clsx";
import { ExternalLink, Link2 } from "lucide-react";
import { isSafeHref, normalizeLinkInput } from "./validation";
import { useDismiss } from "./use-dismiss";

interface LinkControlProps {
  editor: Editor | null;
  title: string;
  isActive: boolean;
  disabled: boolean;
}

interface OpenState {
  /** href of the link under the selection, when editing an existing link. */
  existingHref: string | null;
  /** True when nothing is selected, so the link text has to be inserted. */
  needsText: boolean;
}

function editorDom(editor: Editor): HTMLElement | null {
  try {
    return editor.view.dom;
  } catch {
    return null; // not mounted yet
  }
}

/** Toolbar "Link" button plus an in-app popover; also opens with Ctrl/Cmd+K. */
export function LinkControl({ editor, title, isActive, disabled }: LinkControlProps) {
  const [openState, setOpenState] = useState<OpenState | null>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const ids = { panel: useId(), url: useId(), text: useId(), error: useId() };

  const openPopover = useCallback(() => {
    if (!editor || editor.isDestroyed || !editor.isEditable) return;
    const href = editor.getAttributes("link").href as unknown;
    const existingHref = editor.isActive("link") && typeof href === "string" ? href : null;
    setOpenState({ existingHref, needsText: !existingHref && editor.state.selection.empty });
    setUrl(existingHref ?? "");
    setText("");
    setError(null);
  }, [editor]);

  const close = useCallback(
    (refocusEditor: boolean) => {
      setOpenState(null);
      if (refocusEditor && editor && !editor.isDestroyed) editor.commands.focus();
    },
    [editor],
  );

  const dismiss = useCallback((reason: "escape" | "outside") => close(reason === "escape"), [close]);
  useDismiss(rootRef, openState !== null, dismiss);

  useEffect(() => {
    if (openState) urlRef.current?.select();
  }, [openState]);

  // Ctrl/Cmd+K inside the document opens the popover.
  useEffect(() => {
    if (!editor) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const dom = editorDom(editor);
      if (!dom || !(event.target instanceof Node) || !dom.contains(event.target)) return;
      event.preventDefault();
      openPopover();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editor, openPopover]);

  const apply = (event: FormEvent) => {
    event.preventDefault();
    if (!editor || editor.isDestroyed || !openState) return;
    const result = normalizeLinkInput(url);
    if (!result.ok) {
      setError(result.error);
      urlRef.current?.focus();
      return;
    }
    const { href } = result;
    if (openState.existingHref) {
      editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    } else if (openState.needsText) {
      const label = text.trim() || href.replace(/^mailto:/i, "");
      editor
        .chain()
        .focus()
        .insertContent({ type: "text", text: label, marks: [{ type: "link", attrs: { href } }] })
        .unsetMark("link")
        .run();
    } else {
      editor.chain().focus().setLink({ href }).run();
    }
    setOpenState(null);
  };

  const remove = () => {
    if (!editor || editor.isDestroyed) return;
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setOpenState(null);
  };

  const open = openState !== null;
  const inputClass =
    "h-8 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25";

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-label="Link"
        title={title}
        aria-pressed={isActive}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? ids.panel : undefined}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (open ? close(true) : openPopover())}
        className={clsx(
          "inline-flex size-8 items-center justify-center rounded-md transition-colors",
          "disabled:cursor-default disabled:text-ink-faint disabled:opacity-60",
          isActive || open ? "bg-accent-soft text-accent" : "text-ink-muted enabled:hover:bg-sunk enabled:hover:text-ink",
        )}
      >
        <Link2 aria-hidden size={17} />
      </button>
      {openState && (
        <div
          id={ids.panel}
          role="dialog"
          aria-label={openState.existingHref ? "Edit link" : "Insert link"}
          className="absolute left-0 top-full z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-surface p-3 shadow-lg"
        >
          <form onSubmit={apply} noValidate className="space-y-2">
            {openState.needsText && (
              <div className="space-y-1">
                <label htmlFor={ids.text} className="block text-xs font-medium text-ink-muted">
                  Text to display
                </label>
                <input
                  id={ids.text}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="Defaults to the link"
                  className={inputClass}
                />
              </div>
            )}
            <div className="space-y-1">
              <label htmlFor={ids.url} className="block text-xs font-medium text-ink-muted">
                Link
              </label>
              <input
                id={ids.url}
                ref={urlRef}
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="https://example.com"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? ids.error : undefined}
                className={clsx(inputClass, error && "border-danger focus:border-danger focus:ring-danger/25")}
              />
              <p id={ids.error} role="alert" className="min-h-0 text-xs text-danger empty:hidden">
                {error ?? ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                className="h-8 rounded-md bg-accent px-3 text-sm font-medium text-white hover:bg-accent-hover"
              >
                Apply
              </button>
              {openState.existingHref && (
                <button
                  type="button"
                  onClick={remove}
                  className="h-8 rounded-md px-3 text-sm text-ink-muted hover:bg-sunk hover:text-ink"
                >
                  Remove link
                </button>
              )}
              {openState.existingHref && isSafeHref(openState.existingHref) && (
                <a
                  href={openState.existingHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-accent hover:bg-accent-soft"
                >
                  Open link
                  <ExternalLink aria-hidden size={14} />
                </a>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
