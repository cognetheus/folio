"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { buttonClass } from "@/components/button-styles";
import { Wordmark } from "@/components/wordmark";

export default function WorkspaceError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-16">
      <Wordmark className="text-3xl" />
      <h1 className="mt-8 font-serif text-2xl font-medium text-ink">This page couldn&apos;t load</h1>
      <p className="mt-2 text-ink-muted">
        Folio couldn&apos;t reach your documents. Check your connection and try again.
      </p>
      {digest && <p className="mt-2 text-xs text-ink-faint">Reference: {digest}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={() => retry()} className={buttonClass("primary")}>
          <RotateCw aria-hidden className="size-4" />
          Try again
        </button>
        <Link href="/" className={buttonClass("secondary")}>
          Go to all documents
        </Link>
      </div>
    </main>
  );
}
