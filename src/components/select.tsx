"use client";

import type { CSSProperties } from "react";
import * as RadixSelect from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import clsx from "clsx";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  style?: CSSProperties;
  disabled?: boolean;
}

interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  ariaLabel: string;
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  title?: string;
  className?: string;
  triggerStyle?: CSSProperties;
  onCloseAutoFocus?: (event: Event) => void;
  /**
   * Where the list is rendered. Inside a modal <dialog> pass the dialog element: the dialog sits in the
   * browser's top layer, so a list portalled to <body> would render behind it.
   */
  container?: HTMLElement | null;
}

// Radix Select disallows "" as an item value; map it to a sentinel.
const EMPTY = "__default";
const toRadix = (value: string) => (value === "" ? EMPTY : value);
const fromRadix = (value: string) => (value === EMPTY ? "" : value);

export function Select({
  value,
  onValueChange,
  options,
  ariaLabel,
  placeholder,
  disabled,
  size = "md",
  title,
  className,
  triggerStyle,
  onCloseAutoFocus,
  container,
}: SelectProps) {
  const known = options.some((option) => option.value === value);
  return (
    <RadixSelect.Root
      value={known ? toRadix(value) : undefined}
      onValueChange={(next) => onValueChange(fromRadix(next))}
      disabled={disabled}
    >
      <RadixSelect.Trigger
        aria-label={ariaLabel}
        title={title}
        style={triggerStyle}
        className={clsx(
          "inline-flex shrink-0 items-center justify-between gap-1 rounded-md border text-ink outline-none transition-colors",
          "focus-visible:ring-2 focus-visible:ring-accent/40 data-[state=open]:bg-sunk",
          "disabled:cursor-default disabled:text-ink-faint",
          size === "sm"
            ? "h-8 border-transparent bg-transparent pl-2 pr-1 text-sm enabled:hover:bg-sunk"
            : "h-9 border-line bg-surface px-2.5 text-sm enabled:hover:border-ink-faint",
          className,
        )}
      >
        <span className="truncate">
          <RadixSelect.Value placeholder={placeholder} />
        </span>
        <RadixSelect.Icon className="shrink-0 text-ink-muted">
          <ChevronDown aria-hidden size={14} />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal container={container ?? undefined}>
        <RadixSelect.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={onCloseAutoFocus}
          className="z-50 max-h-[min(var(--radix-select-content-available-height),20rem)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-line bg-surface shadow-lg"
        >
          <RadixSelect.Viewport className="p-1">
            {options.map((option) => (
              <RadixSelect.Item
                key={option.value || EMPTY}
                value={toRadix(option.value)}
                disabled={option.disabled}
                className={clsx(
                  "relative flex cursor-default select-none flex-col rounded-md py-1.5 pl-7 pr-3 text-sm text-ink outline-none",
                  "data-[highlighted]:bg-accent-soft data-[highlighted]:text-accent data-[disabled]:text-ink-faint",
                )}
              >
                <RadixSelect.ItemIndicator className="absolute left-2 top-2 text-accent">
                  <Check aria-hidden size={14} />
                </RadixSelect.ItemIndicator>
                <RadixSelect.ItemText>
                  <span style={option.style}>{option.label}</span>
                </RadixSelect.ItemText>
                {option.description && (
                  <span className="text-xs text-ink-muted">{option.description}</span>
                )}
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
