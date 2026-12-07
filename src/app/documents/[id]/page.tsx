import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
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

  return <DocumentEditor document={doc} viewer={viewer} />;
}
