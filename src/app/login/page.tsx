import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { CognetheusAttribution } from "@/components/attribution";
import { Wordmark } from "@/components/wordmark";
import { CredentialsForm } from "@/features/auth/components/credentials-form";
import { DemoAccountSignIn } from "@/features/auth/components/demo-account-sign-in";
import { DEMO_USERS } from "@/features/auth/demo-users";
import { getViewer } from "@/features/documents/queries";

export const metadata: Metadata = { title: "Sign in", alternates: { canonical: "/login" } };

export default async function LoginPage() {
  if (await getViewer()) redirect("/");

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-12 px-5 py-12 sm:px-8 md:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-16">
        <section aria-labelledby="folio-title" className="flex flex-col lg:pt-6">
          <h1 id="folio-title" className="leading-[0.85]">
            <Wordmark priority className="block h-[clamp(5.5rem,14vw,8.5rem)] -ml-2" />
          </h1>
          <p className="mt-6 max-w-[26ch] font-serif text-2xl leading-snug text-ink sm:text-[1.75rem]">
            Write, format and share documents with your team.
          </p>
          <p className="mt-4 max-w-[48ch] text-ink-muted">
            Draft in a clean editor, bring in plain text files, and share by email as an editor or
            a viewer. Pick a demo account to see the workspace from each side of a share.
          </p>
        </section>

        <div className="space-y-8">
          <section
            aria-labelledby="demo-accounts"
            className="rounded-lg border border-line bg-surface p-5 shadow-page sm:p-6"
          >
            <h2 id="demo-accounts" className="text-base font-semibold text-ink">
              Demo accounts
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Each account sees a different part of the same shared document.
            </p>
            <ul className="mt-5 divide-y divide-line">
              {DEMO_USERS.map((user) => (
                <DemoAccountSignIn
                  key={user.key}
                  userKey={user.key}
                  displayName={user.displayName}
                  email={user.email}
                  password={user.password}
                  blurb={user.blurb}
                />
              ))}
            </ul>
            <p className="mt-5 flex gap-2 rounded-md bg-sunk px-3 py-2.5 text-sm text-ink-muted">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-faint" />
              <span>
                These are shared public demo accounts. Anyone can read what you write here, so
                don&apos;t enter confidential content.
              </span>
            </p>
          </section>

          <section aria-labelledby="email-sign-in" className="px-1">
            <h2 id="email-sign-in" className="text-base font-semibold text-ink">
              Sign in with email
            </h2>
            <p className="mt-1 mb-4 text-sm text-ink-muted">
              Use any of the credentials above. Registration is closed.
            </p>
            <CredentialsForm />
          </section>
        </div>
      </main>
      <footer className="mx-auto w-full max-w-6xl border-t border-line px-5 py-5 sm:px-8">
        <CognetheusAttribution />
      </footer>
    </div>
  );
}
