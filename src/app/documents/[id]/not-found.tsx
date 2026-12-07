import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function DocumentNotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper px-5 py-16">
      <div className="w-full max-w-md rounded-lg border border-line bg-surface px-6 py-8 text-center shadow-page sm:px-10">
        <h1 className="font-serif text-2xl text-ink">Document unavailable</h1>
        <p className="mt-3 text-ink-muted">This document doesn&apos;t exist or you don&apos;t have access to it.</p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
        >
          <ArrowLeft aria-hidden size={16} />
          Back to documents
        </Link>
      </div>
    </main>
  );
}
