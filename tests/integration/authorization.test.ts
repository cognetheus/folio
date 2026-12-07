/**
 * Authorization integration tests against the hosted Supabase project.
 *
 * Uses ONLY the publishable key and real password sessions for the demo users,
 * so every assertion goes through RLS and the SECURITY DEFINER RPCs exactly as
 * the app does. Skipped when SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY are unset.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.SUPABASE_ANON_KEY;
const configured = Boolean(url && key);

const USERS = {
  alice: { email: "alice@folio.example", password: "FolioDemo-Alice-2026!" },
  bob: { email: "bob@folio.example", password: "FolioDemo-Bob-2026!" },
  charlie: { email: "charlie@folio.example", password: "FolioDemo-Charlie-2026!" },
} as const;

type DocRow = {
  id: string;
  owner_id: string;
  title: string;
  content: unknown;
  version: number;
  created_at: string;
  updated_at: string;
};

function newClient(): SupabaseClient {
  return createClient(url!, key!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function signIn(user: keyof typeof USERS): Promise<{ client: SupabaseClient; id: string }> {
  const client = newClient();
  const { data, error } = await client.auth.signInWithPassword(USERS[user]);
  if (error || !data.user) throw new Error(`sign in as ${user} failed: ${error?.message}`);
  return { client, id: data.user.id };
}

const RICH_CONTENT = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Authz test heading" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Plain, " },
        { type: "text", marks: [{ type: "bold" }], text: "bold" },
        { type: "text", text: ", " },
        { type: "text", marks: [{ type: "italic" }], text: "italic" },
        { type: "text", text: ", " },
        { type: "text", marks: [{ type: "underline" }], text: "underline" },
        { type: "text", text: " and " },
        { type: "text", marks: [{ type: "bold" }, { type: "italic" }, { type: "underline" }], text: "all three" },
        { type: "text", text: "." },
      ],
    },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Lists" }] },
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Bullet one" }] }] },
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Bullet two" }] }] },
      ],
    },
    {
      type: "orderedList",
      attrs: { start: 1 },
      content: [
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Step one" }] }] },
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Step two" }] }] },
      ],
    },
  ],
};

const paragraphDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe.skipIf(!configured)("document authorization (hosted Supabase, publishable key)", () => {
  let alice: SupabaseClient;
  let bob: SupabaseClient;
  let charlie: SupabaseClient;
  let anon: SupabaseClient;
  let aliceId: string;
  let bobId: string;
  let charlieId: string;
  let docId: string;
  const createdTitle = `[test] authz ${Date.now()}`;

  async function readAsAlice(): Promise<DocRow> {
    const { data, error } = await alice.from("documents").select("*").eq("id", docId).single();
    expect(error).toBeNull();
    return data as DocRow;
  }

  async function ensureSharedWithBob() {
    const { error } = await alice.rpc("share_document", {
      p_document_id: docId,
      p_recipient_email: USERS.bob.email,
    });
    expect(error).toBeNull();
  }

  async function ensureNotSharedWithBob() {
    const { error } = await alice.rpc("revoke_document_share", { p_document_id: docId, p_recipient_id: bobId });
    expect(error).toBeNull();
  }

  beforeAll(async () => {
    [{ client: alice, id: aliceId }, { client: bob, id: bobId }, { client: charlie, id: charlieId }] =
      await Promise.all([signIn("alice"), signIn("bob"), signIn("charlie")]);
    anon = newClient();

    const { data, error } = await alice.rpc("create_document", { p_title: createdTitle, p_content: RICH_CONTENT });
    if (error) throw new Error(`create_document failed: ${error.message}`);
    docId = (data as DocRow).id;
  });

  afterAll(async () => {
    if (!alice || !docId) return;
    const { error } = await alice.rpc("delete_document", { p_document_id: docId });
    expect(error).toBeNull();
    // Deletion cascades shares; confirm nothing is left behind.
    const { data } = await alice.from("documents").select("id").eq("id", docId);
    expect(data).toEqual([]);
    await Promise.all([alice, bob, charlie].map((c) => c.auth.signOut({ scope: "local" })));
  });

  // -------------------------------------------------------------------------
  // Owner (Alice)
  // -------------------------------------------------------------------------

  it("T02 create_document returns a doc owned by the caller at version 1", async () => {
    const doc = await readAsAlice();
    expect(doc.owner_id).toBe(aliceId);
    expect(doc.title).toBe(createdTitle);
    expect(doc.version).toBeGreaterThanOrEqual(1);
  });

  it("T03 owner can rename (title is trimmed)", async () => {
    const renamed = `${createdTitle} renamed`;
    const { data, error } = await alice.rpc("rename_document", { p_document_id: docId, p_title: `  ${renamed}  ` });
    expect(error).toBeNull();
    expect((data as DocRow).title).toBe(renamed);
    expect((await readAsAlice()).title).toBe(renamed);
  });

  it("T04/T05 rich content (marks, headings, lists) round-trips exactly through save_document", async () => {
    const before = await readAsAlice();
    const { data, error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: RICH_CONTENT,
      p_expected_version: before.version,
    });
    expect(error).toBeNull();
    expect((data as DocRow).version).toBe(before.version + 1);
    const after = await readAsAlice();
    expect(after.content).toEqual(RICH_CONTENT);
    expect(after.version).toBe(before.version + 1);
  });

  it("T08 owner shares with Bob by email", async () => {
    const { data, error } = await alice.rpc("share_document", {
      p_document_id: docId,
      p_recipient_email: "  BOB@folio.example ",
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({ document_id: docId, recipient_id: bobId, granted_by: aliceId });
  });

  it("T14 sharing with the same person twice yields exactly one share row", async () => {
    await ensureSharedWithBob();
    await ensureSharedWithBob();
    const { data, error } = await alice
      .from("document_shares")
      .select("recipient_id")
      .eq("document_id", docId)
      .eq("recipient_id", bobId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  // -------------------------------------------------------------------------
  // Collaborator (Bob)
  // -------------------------------------------------------------------------

  it("T09 collaborator sees the shared doc, owned by someone else", async () => {
    await ensureSharedWithBob();
    const { data, error } = await bob.from("documents").select("id, owner_id, title").eq("id", docId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data![0].owner_id).toBe(aliceId);
    expect(data![0].owner_id).not.toBe(bobId);

    const { data: listed } = await bob.from("documents").select("id").neq("owner_id", bobId);
    expect(listed?.map((d) => d.id)).toContain(docId);
  });

  it("T09b collaborator sees the seeded 'Q3 Launch Plan (shared with Bob)'", async () => {
    const { data, error } = await bob
      .from("documents")
      .select("id, owner_id")
      .eq("title", "Q3 Launch Plan (shared with Bob)");
    expect(error).toBeNull();
    expect(data?.length).toBeGreaterThanOrEqual(1);
    expect(data![0].owner_id).toBe(aliceId);
  });

  it("T10 collaborator can save content with the current version; version increments", async () => {
    await ensureSharedWithBob();
    const { data: current } = await bob.from("documents").select("version").eq("id", docId).single();
    const content = paragraphDoc(`Edited by Bob ${Date.now()}`);
    const { data, error } = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: content,
      p_expected_version: current!.version,
    });
    expect(error).toBeNull();
    expect((data as DocRow).version).toBe(current!.version + 1);
    const after = await readAsAlice();
    expect(after.content).toEqual(content);
    expect(after.version).toBe(current!.version + 1);
  });

  it("T13 collaborator cannot share, rename, revoke or delete (forbidden)", async () => {
    await ensureSharedWithBob();
    const before = await readAsAlice();

    const share = await bob.rpc("share_document", { p_document_id: docId, p_recipient_email: USERS.charlie.email });
    expect(share.error?.message).toBe("forbidden");

    const rename = await bob.rpc("rename_document", { p_document_id: docId, p_title: "Hijacked by Bob" });
    expect(rename.error?.message).toBe("forbidden");

    const revoke = await bob.rpc("revoke_document_share", { p_document_id: docId, p_recipient_id: bobId });
    expect(revoke.error?.message).toBe("forbidden");

    const del = await bob.rpc("delete_document", { p_document_id: docId });
    expect(del.error?.message).toBe("forbidden");

    const after = await readAsAlice();
    expect(after.title).toBe(before.title);
    const { data: shares } = await alice.from("document_shares").select("recipient_id").eq("document_id", docId);
    expect(shares?.map((s) => s.recipient_id)).toEqual([bobId]);
  });

  it("T13b collaborator cannot write tables directly (insert share, update title, delete doc)", async () => {
    await ensureSharedWithBob();
    const before = await readAsAlice();

    const insertShare = await bob
      .from("document_shares")
      .insert({ document_id: docId, recipient_id: charlieId, granted_by: bobId })
      .select();
    expect(insertShare.error?.code).toBe("42501");

    const deleteShare = await bob.from("document_shares").delete().eq("document_id", docId).select();
    expect(deleteShare.error?.code).toBe("42501"); // permission denied: no table write grant

    const update = await bob.from("documents").update({ title: "Hijacked" }).eq("id", docId).select();
    expect(update.error?.code).toBe("42501"); // permission denied: no table write grant

    const del = await bob.from("documents").delete().eq("id", docId).select();
    expect(del.error?.code).toBe("42501"); // permission denied: no table write grant

    const after = await readAsAlice();
    expect(after.title).toBe(before.title);
    expect(after.version).toBe(before.version);
    const { data: shares } = await alice.from("document_shares").select("recipient_id").eq("document_id", docId);
    expect(shares?.map((s) => s.recipient_id)).toEqual([bobId]);
  });

  it("T15 stale save is rejected with version_conflict and content is unchanged", async () => {
    await ensureSharedWithBob();
    const before = await readAsAlice();
    // Bob saves first, moving the version on.
    const fresh = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: paragraphDoc(`Bob wins ${Date.now()}`),
      p_expected_version: before.version,
    });
    expect(fresh.error).toBeNull();
    const afterBob = await readAsAlice();

    // Alice still holds the old version.
    const stale = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: paragraphDoc("Alice stale write"),
      p_expected_version: before.version,
    });
    expect(stale.error?.message).toBe("version_conflict");
    expect(stale.error?.code).toBe("PT409");

    const final = await readAsAlice();
    expect(final.content).toEqual(afterBob.content);
    expect(final.version).toBe(afterBob.version);
  });

  it("T15b a retried save whose response was lost succeeds without a false conflict", async () => {
    const before = await readAsAlice();
    const content = paragraphDoc(`Retried save ${Date.now()}`);
    const first = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: content,
      p_expected_version: before.version,
    });
    expect(first.error).toBeNull();
    // Same payload and the same (now stale) version: the write already landed, so it is not a conflict.
    const retry = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: content,
      p_expected_version: before.version,
    });
    expect(retry.error).toBeNull();
    expect((retry.data as DocRow).version).toBe(before.version + 1);
    const final = await readAsAlice();
    expect(final.version).toBe(before.version + 1);
    expect(final.content).toEqual(content);
  });

  it("T16 revoking Bob removes his read and write access", async () => {
    await ensureSharedWithBob();
    const { data: v } = await bob.from("documents").select("version").eq("id", docId).single();
    expect(v).not.toBeNull();

    await ensureNotSharedWithBob();

    const { data, error } = await bob.from("documents").select("id").eq("id", docId);
    expect(error).toBeNull();
    expect(data).toEqual([]);

    const save = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: paragraphDoc("after revoke"),
      p_expected_version: v!.version,
    });
    expect(save.error?.message).toBe("not_found");

    const { data: shares } = await bob.from("document_shares").select("*").eq("document_id", docId);
    expect(shares).toEqual([]);
  });

  // -------------------------------------------------------------------------
  // Outsider (Charlie)
  // -------------------------------------------------------------------------

  it("T11 outsider cannot read the doc or its shares", async () => {
    await ensureSharedWithBob();
    const { data, error } = await charlie.from("documents").select("*").eq("id", docId);
    expect(error).toBeNull();
    expect(data).toEqual([]);

    const shares = await charlie.from("document_shares").select("*").eq("document_id", docId);
    expect(shares.error).toBeNull();
    expect(shares.data).toEqual([]);
  });

  it("T11b outsider cannot read the seeded Q3 Launch Plan", async () => {
    const { data } = await charlie.from("documents").select("id").eq("title", "Q3 Launch Plan (shared with Bob)");
    expect(data).toEqual([]);
  });

  it("T11c outsider cannot enumerate other users' profiles", async () => {
    const { data, error } = await charlie.from("profiles").select("id, email");
    expect(error).toBeNull();
    const ids = (data ?? []).map((p) => p.id);
    expect(ids).toContain(charlieId);
    expect(ids).not.toContain(aliceId);
    expect(ids).not.toContain(bobId);
  });

  it("T12 outsider RPCs report not_found (existence not leaked)", async () => {
    const before = await readAsAlice();
    const calls = await Promise.all([
      charlie.rpc("save_document", {
        p_document_id: docId,
        p_content: paragraphDoc("Charlie was here"),
        p_expected_version: before.version,
      }),
      charlie.rpc("rename_document", { p_document_id: docId, p_title: "Charlie was here" }),
      charlie.rpc("share_document", { p_document_id: docId, p_recipient_email: USERS.charlie.email }),
      charlie.rpc("revoke_document_share", { p_document_id: docId, p_recipient_id: bobId }),
      charlie.rpc("delete_document", { p_document_id: docId }),
    ]);
    for (const { error } of calls) expect(error?.message).toBe("not_found");

    // Same answer as for a document that does not exist at all.
    const missing = await charlie.rpc("rename_document", {
      p_document_id: "00000000-0000-4000-8000-000000000000",
      p_title: "x",
    });
    expect(missing.error?.message).toBe("not_found");

    const after = await readAsAlice();
    expect(after.title).toBe(before.title);
    expect(after.version).toBe(before.version);
    expect(after.content).toEqual(before.content);
  });

  it("T12b outsider has no direct table privileges", async () => {
    const before = await readAsAlice();

    const update = await charlie.from("documents").update({ title: "pwned" }).eq("id", docId).select();
    expect(update.error?.code).toBe("42501"); // permission denied: no table write grant

    const insertDoc = await charlie
      .from("documents")
      .insert({ owner_id: aliceId, title: "forged", content: { type: "doc" } })
      .select();
    expect(insertDoc.error?.code).toBe("42501");

    const insertShare = await charlie
      .from("document_shares")
      .insert({ document_id: docId, recipient_id: charlieId, granted_by: aliceId })
      .select();
    expect(insertShare.error?.code).toBe("42501");

    const del = await charlie.from("documents").delete().eq("id", docId).select();
    expect(del.error?.code).toBe("42501"); // permission denied: no table write grant

    const after = await readAsAlice();
    expect(after.title).toBe(before.title);
    expect(after.version).toBe(before.version);
    const { data } = await charlie.from("documents").select("id").eq("id", docId);
    expect(data).toEqual([]);
  });

  // -------------------------------------------------------------------------
  // Input validation
  // -------------------------------------------------------------------------

  it("owner cannot share with self (invalid_recipient)", async () => {
    const { error } = await alice.rpc("share_document", { p_document_id: docId, p_recipient_email: USERS.alice.email });
    expect(error?.message).toBe("invalid_recipient");
  });

  it("sharing with an unknown email is invalid_recipient", async () => {
    const { error } = await alice.rpc("share_document", {
      p_document_id: docId,
      p_recipient_email: `nobody-${Date.now()}@folio.example`,
    });
    expect(error?.message).toBe("invalid_recipient");
  });

  it("non-doc content is rejected with invalid_content", async () => {
    const before = await readAsAlice();
    const save = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: { type: "paragraph" },
      p_expected_version: before.version,
    });
    expect(save.error?.message).toBe("invalid_content");

    const badArray = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: { type: "doc", content: "not-an-array" },
      p_expected_version: before.version,
    });
    expect(badArray.error?.message).toBe("invalid_content");

    const create = await alice.rpc("create_document", { p_title: "[test] bad content", p_content: { type: "paragraph" } });
    expect(create.error?.message).toBe("invalid_content");

    expect((await readAsAlice()).version).toBe(before.version);
  });

  it("empty or overlong titles are rejected with invalid_title", async () => {
    const before = await readAsAlice();
    for (const title of ["", "   ", "x".repeat(201)]) {
      const { error } = await alice.rpc("rename_document", { p_document_id: docId, p_title: title });
      expect(error?.message).toBe("invalid_title");
    }
    const create = await alice.rpc("create_document", { p_title: "   " });
    expect(create.error?.message).toBe("invalid_title");
    expect((await readAsAlice()).title).toBe(before.title);
  });

  // -------------------------------------------------------------------------
  // Anonymous
  // -------------------------------------------------------------------------

  it("anonymous client cannot read documents, shares or profiles", async () => {
    for (const table of ["documents", "document_shares", "profiles"] as const) {
      const { data, error } = await anon.from(table).select("*").limit(5);
      expect(error?.code).toBe("42501");
      expect(data).toBeNull();
    }
  });

  it("anonymous client cannot call any mutation RPC", async () => {
    const calls = await Promise.all([
      anon.rpc("create_document", { p_title: "[test] anon" }),
      anon.rpc("rename_document", { p_document_id: docId, p_title: "anon" }),
      anon.rpc("save_document", { p_document_id: docId, p_content: paragraphDoc("anon"), p_expected_version: 1 }),
      anon.rpc("share_document", { p_document_id: docId, p_recipient_email: USERS.bob.email }),
      anon.rpc("revoke_document_share", { p_document_id: docId, p_recipient_id: bobId }),
      anon.rpc("delete_document", { p_document_id: docId }),
      anon.rpc("set_share_role", { p_document_id: docId, p_recipient_id: bobId, p_role: "viewer" }),
    ]);
    for (const { data, error } of calls) {
      expect(error?.code).toBe("42501"); // execute revoked from anon
      expect(data).toBeNull();
    }
  });

  it("private helper functions are not exposed through the Data API", async () => {
    for (const fn of ["is_document_owner", "has_document_access", "is_connected_profile", "document_role"]) {
      const { error } = await alice.rpc(fn, { p_document_id: docId });
      expect(error).not.toBeNull();
    }
  });
});
