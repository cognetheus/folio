#!/usr/bin/env node
/**
 * Idempotently provisions the Folio demo accounts and sample documents.
 *
 * Required environment (never commit these values):
 *   SUPABASE_URL                Supabase API base URL (hosted project or local gateway)
 *   SUPABASE_SERVICE_ROLE_KEY   Admin key (legacy service_role JWT or sb_secret_ key).
 *                               Used only by this script, never by the application.
 *   SUPABASE_PUBLISHABLE_KEY    Publishable/anon key, used to verify demo sign-in.
 *
 * Behaviour:
 *   - Creates alice/bob/charlie as confirmed users if missing (Auth Admin API).
 *   - Existing users are verified by signing in; a password is only reset if sign-in fails.
 *   - Seeds one sample document per demo owner, once. Reviewer-created documents are never touched.
 *   - Shares Alice's sample document with Bob. Charlie gets no access.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
const publishableKey =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.SUPABASE_ANON_KEY;

if (!url || !adminKey || !publishableKey) {
  console.error("Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY or SUPABASE_PUBLISHABLE_KEY.");
  process.exit(1);
}

const DEMO_USERS = [
  { key: "alice", email: "alice@folio.example", password: "FolioDemo-Alice-2026!", displayName: "Alice Morgan" },
  { key: "bob", email: "bob@folio.example", password: "FolioDemo-Bob-2026!", displayName: "Bob Chen" },
  { key: "charlie", email: "charlie@folio.example", password: "FolioDemo-Charlie-2026!", displayName: "Charlie Rivera" },
];

const SEED_DOCS = {
  alice: {
    title: "Q3 Launch Plan (shared with Bob)",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Q3 Launch Plan" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "This sample document is owned by " },
            { type: "text", marks: [{ type: "bold" }], text: "Alice" },
            { type: "text", text: " and shared with " },
            { type: "text", marks: [{ type: "italic" }], text: "Bob" },
            { type: "text", text: ". Charlie " },
            { type: "text", marks: [{ type: "underline" }], text: "cannot" },
            { type: "text", text: " open it." },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Goals" }] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Ship the editor beta to ten design partners" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Collect feedback on sharing" }] }] },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Next steps" }] },
        {
          type: "orderedList",
          attrs: { start: 1 },
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Bob reviews the timeline" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Alice confirms the launch date" }] }] },
          ],
        },
      ],
    },
    shareWith: ["bob"],
  },
  bob: {
    title: "Bob's research notes",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Interview notes" }] },
        { type: "paragraph", content: [{ type: "text", text: "A private document owned by Bob. Alice and Charlie cannot see it." }] },
      ],
    },
    shareWith: [],
  },
};

const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUserByEmail(email) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function canSignIn(email, password) {
  const client = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  await client.auth.signOut({ scope: "local" }).catch(() => {});
  return !error;
}

async function ensureUser(u) {
  let user = await findUserByEmail(u.email);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: u.email,
      password: u.password,
      email_confirm: true,
      user_metadata: { display_name: u.displayName },
    });
    if (error) throw new Error(`createUser ${u.email} failed: ${error.message}`);
    user = data.user;
    console.log(`created   ${u.email}`);
  } else if (await canSignIn(u.email, u.password)) {
    console.log(`verified  ${u.email}`);
  } else {
    // Demo credentials are locked by the guard_demo_credentials trigger, so never reset the password here.
    // The most likely cause is an unconfirmed email; confirm it and verify again.
    if (!user.email_confirmed_at) {
      const { error } = await admin.auth.admin.updateUserById(user.id, { email_confirm: true });
      if (error) throw new Error(`confirm ${u.email} failed: ${error.message}`);
    }
    if (!(await canSignIn(u.email, u.password))) {
      throw new Error(
        `${u.email} exists but cannot sign in with the documented password. Demo credentials are locked by ` +
          `private.guard_demo_credentials; repair it deliberately in SQL with ` +
          `set local folio.allow_demo_credential_change = 'on'.`,
      );
    }
    console.log(`repaired  ${u.email} (email confirmed)`);
  }
  // Profile row is created by the auth trigger; make sure the display name is right.
  const { error: profileError } = await admin
    .from("profiles")
    .upsert({ id: user.id, email: u.email, display_name: u.displayName }, { onConflict: "id" });
  if (profileError) throw new Error(`profile upsert ${u.email} failed: ${profileError.message}`);
  return user.id;
}

async function ensureSeedDocument(ownerId, seed, ids) {
  const { data: existing, error } = await admin
    .from("documents")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("title", seed.title)
    .limit(1);
  if (error) throw new Error(`seed lookup failed: ${error.message}`);
  let docId = existing?.[0]?.id;
  if (!docId) {
    const { data, error: insertError } = await admin
      .from("documents")
      .insert({ owner_id: ownerId, title: seed.title, content: seed.content })
      .select("id")
      .single();
    if (insertError) throw new Error(`seed insert failed: ${insertError.message}`);
    docId = data.id;
    console.log(`seeded    "${seed.title}"`);

    // Shares are only created alongside a freshly seeded document, so a revocation made by a reviewer is respected.
    for (const key of seed.shareWith) {
      const { error: shareError } = await admin
        .from("document_shares")
        .upsert(
          { document_id: docId, recipient_id: ids[key], granted_by: ownerId },
          { onConflict: "document_id,recipient_id", ignoreDuplicates: true },
        );
      if (shareError) throw new Error(`seed share failed: ${shareError.message}`);
      console.log(`shared    "${seed.title}" -> ${key}`);
    }
  } else {
    console.log(`exists    "${seed.title}"`);
  }
}

const ids = {};
for (const u of DEMO_USERS) ids[u.key] = await ensureUser(u);
for (const [key, seed] of Object.entries(SEED_DOCS)) await ensureSeedDocument(ids[key], seed, ids);
console.log("Demo provisioning complete.");
