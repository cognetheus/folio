import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { normalizeContent } from "@/features/documents/content-schema";
import { getDocument, getViewer } from "@/features/documents/queries";
import { DocumentEditor } from "@/features/editor/document-editor";

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Deduplicates the lookup between generateMetadata and the page within one request. */
const loadDocument = cache(async (id: string) => (UUID.test(id) ? getDocument(id) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const doc = await loadDocument(id);
  return { title: doc?.title ?? "Document not found" };
}

export default async function DocumentPage({ params }: Props) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  // RLS returns no row for documents the viewer cannot access, so unauthorized
  // direct URLs land on the same not-found page as missing documents.
  const doc = await loadDocument(id);
  if (!doc) notFound();

  // Content written outside the app (e.g. a direct API call) might not match the editor
  // schema. Tiptap would silently show an empty page and the next autosave would
  // overwrite the stored content, so refuse to open it instead.
  const normalized = normalizeContent(doc.content);
  if (!normalized.ok) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-6">
        <h1 className="font-serif text-2xl text-ink">This document can&apos;t be opened</h1>
        <p className="text-ink-muted">
          It contains content Folio doesn&apos;t support. It has not been changed.
        </p>
        <Link href="/" className="text-accent underline underline-offset-4">
          Back to documents
        </Link>
      </main>
    );
  }

  return <DocumentEditor document={{ ...doc, content: normalized.content }} viewer={viewer} />;
}
