"use client";

import clsx from "clsx";
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { Spinner } from "@/components/spinner";

/**
 * Fixed-size spinner slot that becomes visible while the enclosing <Link> navigates.
 * Must be rendered inside a next/link <Link>: useLinkStatus reads the nearest one.
 * It is always rendered and toggled by opacity, so it never shifts layout. While pending
 * it carries `data-link-pending`, which PendingLink uses to dim itself via :has().
 */
export function LinkPendingIndicator({ className, label = "Loading" }: { className?: string; label?: string }) {
  const { pending } = useLinkStatus();
  return (
    <span
      data-link-pending={pending || undefined}
      className={clsx("inline-flex size-4 shrink-0 items-center justify-center", className)}
    >
      <Spinner className={clsx("transition-opacity", pending ? "opacity-100" : "opacity-0")} />
      {pending ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}

export type PendingLinkProps = ComponentProps<typeof Link> & {
  /** Screen-reader text announced while the navigation is pending. */
  pendingLabel?: string;
  /** Extra classes for the spinner slot (e.g. to position it). */
  indicatorClassName?: string;
};

/**
 * next/link with immediate feedback during client navigation: a spinner appears after the
 * children and the link dims and shows a progress cursor until the route renders.
 */
export function PendingLink({ children, pendingLabel, indicatorClassName, className, ...props }: PendingLinkProps) {
  return (
    <Link
      {...props}
      className={clsx(className, "has-[[data-link-pending]]:cursor-progress has-[[data-link-pending]]:opacity-70")}
    >
      {children}
      <LinkPendingIndicator label={pendingLabel} className={indicatorClassName} />
    </Link>
  );
}
