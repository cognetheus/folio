import { PendingLink } from "@/components/pending-link";
import type { DocumentSummary } from "@/features/documents/types";
import { Avatar } from "@/components/avatar";
import { formatAbsolute, formatRelative } from "@/components/relative-time";
import { DeleteDocumentButton } from "./delete-document-button";

const ROW_GRID = "md:grid md:grid-cols-[minmax(0,1fr)_16rem_9rem_2.5rem] md:items-center md:gap-4";

/** Documents as rows: title, ownership, last modified, owner actions. */
export function DocumentList({ documents }: { documents: DocumentSummary[] }) {
  return (
    <div>
      <div
        aria-hidden
        className={`hidden border-b border-line pb-2 text-xs font-medium text-ink-faint ${ROW_GRID}`}
      >
        <span>Title</span>
        <span>Owner</span>
        <span>Last modified</span>
        <span />
      </div>
      <ul className="divide-y divide-line border-b border-line">
        {documents.map((doc) => (
          <li key={doc.id} className={`group relative py-3.5 ${ROW_GRID}`}>
            <div className="min-w-0 pr-10 md:pr-0">
              <PendingLink
                href={`/documents/${doc.id}`}
                pendingLabel="Opening document"
                className="flex min-w-0 items-center gap-2 rounded-sm font-serif text-[1.0625rem] font-medium text-ink hover:text-accent hover:underline hover:decoration-accent/40 hover:underline-offset-4"
              >
                <span className="truncate">{doc.title}</span>
              </PendingLink>
            </div>

            <div className="mt-1 flex items-center gap-2 text-sm text-ink-muted md:mt-0">
              {doc.isOwner ? (
                <span>You</span>
              ) : (
                <>
                  <Avatar name={doc.ownerName} />
                  <span className="min-w-0 truncate" title={doc.ownerEmail}>
                    Shared by {doc.ownerName}
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-1.5 py-px text-xs ${
                      doc.role === "viewer"
                        ? "border-line bg-sunk text-ink-muted"
                        : "border-accent/20 bg-accent-soft text-accent"
                    }`}
                  >
                    <span className="sr-only">, your role: </span>
                    {doc.role === "viewer" ? "Viewer" : "Editor"}
                  </span>
                </>
              )}
            </div>

            <div className="mt-0.5 text-sm text-ink-muted md:mt-0">
              <span className="sr-only">Last modified </span>
              <time dateTime={doc.updatedAt} title={formatAbsolute(doc.updatedAt)}>
                {formatRelative(doc.updatedAt)}
              </time>
            </div>

            <div className="absolute top-3 right-0 md:static md:flex md:justify-end">
              {doc.isOwner && <DeleteDocumentButton documentId={doc.id} title={doc.title} />}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
