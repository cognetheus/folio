import clsx from "clsx";

const base =
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60";

const sizes = {
  sm: "h-8 px-2.5",
  md: "h-9 px-3.5",
} as const;

const variants = {
  primary: "bg-accent text-white hover:bg-accent-hover",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-sunk",
  ghost: "text-ink-muted hover:bg-sunk hover:text-ink",
  danger: "text-danger hover:bg-danger-soft",
} as const;

export type ButtonVariant = keyof typeof variants;

/** Class names for buttons and button-like links. */
export function buttonClass(
  variant: ButtonVariant = "secondary",
  size: keyof typeof sizes = "md",
  className?: string,
) {
  return clsx(base, sizes[size], variants[variant], className);
}
