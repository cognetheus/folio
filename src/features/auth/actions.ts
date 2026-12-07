"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DEMO_USERS } from "./demo-users";

export type SignInState = { error: string | null };

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  password: z.string().min(1, "Enter your password."),
});

async function signIn(email: string, password: string): Promise<SignInState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: error.status === 400 ? "Incorrect email or password." : "Sign-in failed. Please try again." };
  }
  redirect("/");
}

/** Form action for the email/password form (useActionState). */
export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  return signIn(parsed.data.email, parsed.data.password);
}

/** One-click demo sign-in. Creates a real Supabase Auth session for the chosen demo account. */
export async function signInDemoAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const user = DEMO_USERS.find((u) => u.key === formData.get("user"));
  if (!user) return { error: "Unknown demo account." };
  return signIn(user.email, user.password);
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  // Local scope: demo accounts are shared, so never end other reviewers' sessions.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
