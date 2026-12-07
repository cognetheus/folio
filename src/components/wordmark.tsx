import clsx from "clsx";

/** The Folio wordmark, set in Literata. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("font-serif font-medium tracking-[-0.03em] text-ink", className)}>
      Folio
    </span>
  );
}
