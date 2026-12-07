"use client";

import { useActionState } from "react";
import { signInAction, type SignInState } from "@/features/auth/actions";
import { buttonClass } from "@/components/button-styles";
import { FormMessage } from "@/components/form-message";
import { Spinner } from "@/components/spinner";

const initialState: SignInState = { error: null };

const inputClass =
  "h-9 w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-faint focus-visible:border-accent";

/** Email and password sign-in for the demo credentials listed on the page. */
export function CredentialsForm() {
  const [state, formAction, pending] = useActionState(signInAction, initialState);

  return (
    <form action={formAction} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="email" className="block text-sm font-medium text-ink">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            className={inputClass}
            aria-describedby={state.error ? "credentials-error" : undefined}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="password" className="block text-sm font-medium text-ink">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
            aria-describedby={state.error ? "credentials-error" : undefined}
          />
        </div>
      </div>
      {state.error && (
        <FormMessage tone="error" id="credentials-error">
          {state.error}
        </FormMessage>
      )}
      <button type="submit" disabled={pending} className={buttonClass("primary", "md", "w-full sm:w-auto")}>
        {pending && <Spinner />}
        {pending ? "Signing in" : "Sign in"}
      </button>
    </form>
  );
}
