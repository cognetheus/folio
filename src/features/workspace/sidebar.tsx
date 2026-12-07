import Link from "next/link";
import clsx from "clsx";
import { FileText, LogOut, Users, UserRound } from "lucide-react";
import { signOutAction } from "@/features/auth/actions";
import type { CurrentUser, DocumentFilter } from "@/features/documents/types";
import { ImportButton } from "@/features/imports/import-button";
import { CognetheusAttribution } from "@/components/attribution";
import { buttonClass } from "@/components/button-styles";
import { PendingLink } from "@/components/pending-link";
import { Wordmark } from "@/components/wordmark";
import { NewDocumentButton } from "./new-document-button";
import { WORKSPACE_VIEWS, viewHref } from "./views";

const ICONS: Record<DocumentFilter, typeof FileText> = {
  all: FileText,
  owned: UserRound,
  shared: Users,
};

/**
 * Workspace navigation. A left column from md up; on small screens it becomes a
 * top bar with the actions in a row and the views as tabs.
 */
export function Sidebar({ viewer, view }: { viewer: CurrentUser; view: DocumentFilter }) {
  return (
    <aside className="border-b border-line bg-sunk md:sticky md:top-0 md:flex md:h-dvh md:w-64 md:shrink-0 md:flex-col md:border-r md:border-b-0">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 md:px-5 md:pt-6">
        <Link href="/" className="rounded-sm">
          <Wordmark priority className="h-11 -ml-1" />
          <span className="sr-only">, all documents</span>
        </Link>
        <form action={signOutAction} className="md:hidden">
          <button type="submit" className={buttonClass("ghost", "sm")}>
            <LogOut aria-hidden className="size-4" />
            Sign out
          </button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-2 px-4 pt-4 md:grid-cols-1 md:gap-3 md:px-5 md:pt-6">
        <NewDocumentButton />
        <ImportButton />
      </div>

      <nav aria-label="Documents" className="mt-3 md:mt-6 md:px-3">
        <ul className="flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] md:flex-col md:px-0">
          {WORKSPACE_VIEWS.map((item) => {
            const Icon = ICONS[item.value];
            const active = item.value === view;
            return (
              <li key={item.value} className="shrink-0">
                <PendingLink
                  href={viewHref(item.value)}
                  indicatorClassName="ml-auto max-sm:hidden"
                  aria-current={active ? "page" : undefined}
                  className={clsx(
                    "flex items-center gap-2.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm md:rounded-md md:border-b-0 md:py-2",
                    active
                      ? "border-accent font-medium text-accent md:bg-accent-soft"
                      : "border-transparent text-ink-muted hover:text-ink md:hover:bg-line/60",
                  )}
                >
                  {/* Icons are dropped on phones so all three views fit without scrolling. */}
                  <Icon aria-hidden className="size-4 max-sm:hidden" />
                  {item.label}
                </PendingLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-auto hidden border-t border-line px-5 py-5 md:block">
        <p className="truncate text-sm font-medium text-ink" title={viewer.displayName}>
          {viewer.displayName}
        </p>
        <p className="truncate text-xs text-ink-muted" title={viewer.email}>
          {viewer.email}
        </p>
        <form action={signOutAction} className="mt-3">
          <button type="submit" className={buttonClass("secondary", "sm", "w-full")}>
            <LogOut aria-hidden className="size-4" />
            Sign out
          </button>
        </form>
        <CognetheusAttribution className="mt-4" />
      </div>
    </aside>
  );
}
