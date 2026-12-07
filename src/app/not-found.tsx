import Link from "next/link";
import { buttonClass } from "@/components/button-styles";
import { Wordmark } from "@/components/wordmark";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-16">
      <Link href="/" className="self-start rounded-sm">
        <Wordmark className="text-3xl" />
        <span className="sr-only">, all documents</span>
      </Link>
      <h1 className="mt-8 font-serif text-2xl font-medium text-ink">Page not found</h1>
      <p className="mt-2 text-ink-muted">
        This page doesn&apos;t exist, or it belongs to a document you don&apos;t have access to.
      </p>
      <div className="mt-6">
        <Link href="/" className={buttonClass("primary")}>
          Go to all documents
        </Link>
      </div>
    </main>
  );
}
