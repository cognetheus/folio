import Link from "next/link";
import type { DocumentFilter } from "@/features/documents/types";
import { buttonClass } from "@/components/button-styles";
import { NewDocumentButton } from "./new-document-button";

const COPY: Record<DocumentFilter, { title: string; body: string }> = {
  all: {
    title: "No documents yet",
    body: "Create a document or import a .txt file to get started.",
  },
  owned: {
    title: "You haven't created any documents",
    body: "Documents you create or import appear here.",
  },
  shared: {
    title: "No documents shared with you yet",
    body: "When someone shares a document with your email, it appears here and you can edit it.",
  },
};

export function EmptyState({ view }: { view: DocumentFilter }) {
  const copy = COPY[view];
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-12 text-center">
      <h2 className="font-serif text-xl font-medium text-ink">{copy.title}</h2>
      <p className="mx-auto mt-2 max-w-[44ch] text-sm text-ink-muted">{copy.body}</p>
      <div className="mt-6 flex justify-center">
        {view === "shared" ? (
          <Link href="/?view=owned" className={buttonClass("secondary")}>
            View your documents
          </Link>
        ) : (
          <NewDocumentButton label="Create your first document" />
        )}
      </div>
    </div>
  );
}
