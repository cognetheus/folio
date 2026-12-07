import clsx from "clsx";

/** Small credit line. Folio is an independent build, not an official product of any client. */
export function CognetheusAttribution({ className }: { className?: string }) {
  return (
    <p className={clsx("text-xs text-ink-faint", className)}>
      Developed by{" "}
      <a
        href="https://cognetheus.dev"
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-sm font-medium text-ink-muted underline decoration-line-strong underline-offset-2 hover:text-ink hover:decoration-ink-muted"
      >
        Cognetheus
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  );
}
