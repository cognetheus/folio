import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getViewer, listDocuments } from "@/features/documents/queries";
import { CognetheusAttribution } from "@/components/attribution";
import { DocumentList } from "@/features/workspace/document-list";
import { EmptyState } from "@/features/workspace/empty-state";
import { Sidebar } from "@/features/workspace/sidebar";
import { WORKSPACE_VIEWS, parseView } from "@/features/workspace/views";

export const metadata: Metadata = { title: "Documents" };

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const view = parseView((await searchParams).view);
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const documents = await listDocuments(view);
  const meta = WORKSPACE_VIEWS.find((v) => v.value === view) ?? WORKSPACE_VIEWS[0];

  return (
    <div className="min-h-dvh md:flex">
      <Sidebar viewer={viewer} view={view} />
      <main className="min-w-0 flex-1 px-4 py-8 sm:px-8 md:px-12 md:py-12">
        <div className="mx-auto max-w-5xl">
          <header className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div>
              <h1 className="font-serif text-3xl font-medium tracking-[-0.01em] text-ink sm:text-4xl">
                {meta.label}
              </h1>
              <p className="mt-2 text-sm text-ink-muted">{meta.description}</p>
            </div>
            {documents.length > 0 && (
              <p className="text-sm text-ink-faint">
                {documents.length} {documents.length === 1 ? "document" : "documents"}
              </p>
            )}
          </header>

          {documents.length > 0 ? <DocumentList documents={documents} /> : <EmptyState view={view} />}

          <div className="mt-12 border-t border-line pt-5 md:hidden">
            <p className="text-sm text-ink-muted">
              Signed in as <span className="font-medium text-ink">{viewer.displayName}</span> ({viewer.email})
            </p>
            <CognetheusAttribution className="mt-2" />
          </div>
        </div>
      </main>
    </div>
  );
}
