"use client";

import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Check } from "lucide-react";
import type { LabelledValue } from "./constants";
import { useDismiss } from "./use-dismiss";

interface ColorPickerProps {
  /** Accessible name of the trigger, e.g. "Text color". */
  label: string;
  title: string;
  icon: ReactNode;
  /** Current colour of the selection, or null for default/none. */
  value: string | null;
  colors: readonly LabelledValue[];
  /** Label of the "no colour" choice, e.g. "Default" or "None". */
  clearLabel: string;
  disabled?: boolean;
  /** "text" previews the swatch as a letter colour, "highlight" as a fill. */
  kind: "text" | "highlight";
  onSelect: (color: string | null) => void;
}

export function ColorPicker({ label, title, icon, value, colors, clearLabel, disabled, kind, onSelect }: ColorPickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const dismiss = useCallback((reason: "escape" | "outside") => {
    setOpen(false);
    if (reason === "escape") triggerRef.current?.focus();
  }, []);
  useDismiss(rootRef, open, dismiss);

  const choose = (color: string | null) => {
    setOpen(false);
    onSelect(color);
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        title={title}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        className={clsx(
          "inline-flex h-8 w-8 flex-col items-center justify-center gap-[3px] rounded-md transition-colors",
          "disabled:cursor-default disabled:text-ink-faint disabled:opacity-60",
          open ? "bg-sunk text-ink" : "text-ink-muted enabled:hover:bg-sunk enabled:hover:text-ink",
        )}
      >
        {icon}
        <span
          aria-hidden
          className="h-[3px] w-4 rounded-full"
          style={{ background: value ?? (kind === "text" ? "var(--color-ink)" : "transparent"), boxShadow: value ? undefined : "inset 0 0 0 1px var(--color-line-strong)" }}
        />
      </button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label={label}
          className="absolute left-0 top-full z-30 mt-1 w-44 rounded-lg border border-line bg-surface p-2 shadow-lg"
        >
          <button
            type="button"
            aria-pressed={value === null}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(null)}
            className="mb-2 flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm text-ink hover:bg-sunk"
          >
            <span aria-hidden className="size-4 rounded-sm border border-line-strong bg-surface" />
            {clearLabel}
            {value === null && <Check aria-hidden size={14} className="ml-auto text-accent" />}
          </button>
          <div className="grid grid-cols-4 gap-1.5">
            {colors.map((color) => {
              const active = value === color.value;
              return (
                <button
                  key={color.value}
                  type="button"
                  aria-label={color.label}
                  title={color.label}
                  aria-pressed={active}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(color.value)}
                  className={clsx(
                    "inline-flex h-8 items-center justify-center rounded-md border text-sm font-semibold",
                    active ? "border-accent ring-2 ring-accent/30" : "border-line hover:border-line-strong",
                  )}
                  style={kind === "text" ? { color: color.value } : { background: color.value, color: "var(--color-ink)" }}
                >
                  {active ? <Check aria-hidden size={14} /> : <span aria-hidden>A</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
