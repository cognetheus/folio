"use client";

import { useActionState } from "react";
import { signInDemoAction, type SignInState } from "@/features/auth/actions";
import type { DemoUserKey } from "@/features/auth/demo-identities";
import { Avatar } from "@/components/avatar";
import { buttonClass } from "@/components/button-styles";
import { FormMessage } from "@/components/form-message";
import { Spinner } from "@/components/spinner";

const initialState: SignInState = { error: null };

/** One demo account row with a one-click sign-in button. */
export function DemoAccountSignIn({
  userKey,
  displayName,
  email,
  password,
  blurb,
}: {
  userKey: DemoUserKey;
  displayName: string;
  email: string;
  password: string;
  blurb: string;
}) {
  const [state, formAction, pending] = useActionState(signInDemoAction, initialState);
  const firstName = displayName.split(" ")[0];
  const errorId = `demo-${userKey}-error`;

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <Avatar name={displayName} className="mt-0.5 size-8 text-sm" />
          <div className="min-w-0">
            <p className="font-medium text-ink">{displayName}</p>
            <p className="text-sm text-ink-muted">{blurb}</p>
            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-2 text-xs text-ink-faint">
              <dt>Email</dt>
              <dd className="break-all text-ink-muted">{email}</dd>
              <dt>Password</dt>
              <dd className="break-all text-ink-muted">{password}</dd>
            </dl>
          </div>
        </div>
        <form action={formAction} className="shrink-0 sm:pt-0.5">
          <input type="hidden" name="user" value={userKey} />
          <button
            type="submit"
            disabled={pending}
            aria-describedby={state.error ? errorId : undefined}
            className={buttonClass("secondary", "md", "w-full sm:w-auto")}
          >
            {pending && <Spinner />}
            {pending ? "Signing in" : `Sign in as ${firstName}`}
          </button>
        </form>
      </div>
      {state.error && (
        <FormMessage tone="error" id={errorId} className="mt-2 sm:pl-11">
          {state.error}
        </FormMessage>
      )}
    </li>
  );
}
