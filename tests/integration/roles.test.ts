/**
 * Share roles (editor / viewer) and nested content validation, against the hosted Supabase project.
 *
 * Real password sessions with the publishable key only, so every call goes through RLS and the
 * SECURITY DEFINER RPCs exactly as the app does. A fresh "[test]" document owned by Alice is created
 * for this file and deleted afterwards (deletion cascades its shares); the demo seeds are not touched.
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

type DocRow = { id: string; owner_id: string; title: string; content: unknown; version: number };
type ShareRow = { document_id: string; recipient_id: string; granted_by: string; role: string };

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

const paragraphDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const textWithMarks = (marks: unknown[]) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "marked", marks }] }],
});

function nestedBlockquotes(depth: number) {
  let node: Record<string, unknown> = { type: "paragraph", content: [{ type: "text", text: "deep" }] };
  for (let i = 0; i < depth; i++) node = { type: "blockquote", content: [node] };
  return { type: "doc", content: [node] };
}

/** Everything the editor can produce: headings 1-3, all marks, both lists, hard break, code, quote, rule. */
const VALID_RICH = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Roles test" }] },
    { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Level three" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Line one" },
        { type: "hardBreak" },
        { type: "text", marks: [{ type: "bold" }, { type: "italic" }], text: "bold italic" },
        { type: "text", marks: [{ type: "underline" }, { type: "strike" }], text: " underline strike" },
        { type: "text", marks: [{ type: "code" }], text: " code" },
        {
          type: "text",
          marks: [
            {
              type: "link",
              attrs: { href: "https://example.com", target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null },
            },
          ],
          text: " link",
        },
      ],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Outer" }] },
            {
              type: "orderedList",
              attrs: { start: 3, type: null },
              content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Inner" }] }] }],
            },
          ],
        },
      ],
    },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Quote" }] }] },
    { type: "codeBlock", attrs: { language: null }, content: [{ type: "text", text: "const a = 1;" }] },
    { type: "horizontalRule" },
    { type: "paragraph" },
  ],
};

describe.skipIf(!configured)("share roles and content validation (hosted Supabase, publishable key)", () => {
  let alice: SupabaseClient;
  let bob: SupabaseClient;
  let charlie: SupabaseClient;
  let aliceId: string;
  let bobId: string;
  let docId: string;
  const title = `[test] roles ${Date.now()}`;

  async function readAsAlice(): Promise<DocRow> {
    const { data, error } = await alice.from("documents").select("*").eq("id", docId).single();
    expect(error).toBeNull();
    return data as DocRow;
  }

  async function bobShares(): Promise<ShareRow[]> {
    const { data, error } = await alice
      .from("document_shares")
      .select("*")
      .eq("document_id", docId)
      .eq("recipient_id", bobId);
    expect(error).toBeNull();
    return data as ShareRow[];
  }

  async function shareWithBob(role: "editor" | "viewer") {
    const { data, error } = await alice.rpc("share_document", {
      p_document_id: docId,
      p_recipient_email: USERS.bob.email,
      p_role: role,
    });
    expect(error).toBeNull();
    expect((data as ShareRow).role).toBe(role);
  }

  beforeAll(async () => {
    [{ client: alice, id: aliceId }, { client: bob, id: bobId }, { client: charlie }] = await Promise.all([
      signIn("alice"),
      signIn("bob"),
      signIn("charlie"),
    ]);
    const { data, error } = await alice.rpc("create_document", { p_title: title, p_content: paragraphDoc("original") });
    if (error) throw new Error(`create_document failed: ${error.message}`);
    docId = (data as DocRow).id;
  });

  afterAll(async () => {
    if (!alice || !docId) return;
    const { error } = await alice.rpc("delete_document", { p_document_id: docId });
    expect(error).toBeNull();
    const { data } = await alice.from("documents").select("id").eq("id", docId);
    expect(data).toEqual([]);
    await Promise.all([alice, bob, charlie].map((c) => c.auth.signOut({ scope: "local" })));
  });

  // ---------------------------------------------------------------------------
  // Viewer
  // ---------------------------------------------------------------------------

  it("owner grants Bob viewer access", async () => {
    await shareWithBob("viewer");
    const shares = await bobShares();
    expect(shares).toHaveLength(1);
    expect(shares[0]).toMatchObject({ role: "viewer", granted_by: aliceId });
  });

  it("viewer can read the document and sees their own role", async () => {
    const { data, error } = await bob.from("documents").select("id, title, content").eq("id", docId).single();
    expect(error).toBeNull();
    expect(data).toMatchObject({ id: docId, title, content: paragraphDoc("original") });
    const share = await bob.from("document_shares").select("role").eq("document_id", docId).single();
    expect(share.data).toEqual({ role: "viewer" });
  });

  it("viewer save is forbidden (even an identical retry) and the content is unchanged", async () => {
    const before = await readAsAlice();
    const save = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: paragraphDoc("viewer was here"),
      p_expected_version: before.version,
    });
    expect(save.error?.message).toBe("forbidden");
    expect(save.error?.code).toBe("42501");
    expect(save.error?.details).toBe("You have view-only access to this document.");
    expect(save.data).toBeNull();

    // The idempotent-retry path must not let a viewer through either.
    const same = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: before.content,
      p_expected_version: before.version - 1,
    });
    expect(same.error?.message).toBe("forbidden");

    const after = await readAsAlice();
    expect(after.content).toEqual(before.content);
    expect(after.version).toBe(before.version);
  });

  it("viewer cannot rename, share, change roles, revoke or delete", async () => {
    const calls = await Promise.all([
      bob.rpc("rename_document", { p_document_id: docId, p_title: "Viewer rename" }),
      bob.rpc("share_document", { p_document_id: docId, p_recipient_email: USERS.charlie.email, p_role: "viewer" }),
      bob.rpc("set_share_role", { p_document_id: docId, p_recipient_id: bobId, p_role: "editor" }),
      bob.rpc("revoke_document_share", { p_document_id: docId, p_recipient_id: bobId }),
      bob.rpc("delete_document", { p_document_id: docId }),
    ]);
    for (const { error } of calls) expect(error?.message).toBe("forbidden");
    expect((await readAsAlice()).title).toBe(title);
    expect((await bobShares())[0].role).toBe("viewer");
  });

  it("viewer cannot write the shares table directly to upgrade themselves", async () => {
    const { error } = await bob
      .from("document_shares")
      .update({ role: "editor" })
      .eq("document_id", docId)
      .eq("recipient_id", bobId);
    expect(error).not.toBeNull();
    expect((await bobShares())[0].role).toBe("viewer");
  });

  // ---------------------------------------------------------------------------
  // Editor
  // ---------------------------------------------------------------------------

  it("re-sharing updates the role in place (still one row)", async () => {
    await shareWithBob("editor");
    const shares = await bobShares();
    expect(shares).toHaveLength(1);
    expect(shares[0].role).toBe("editor");
  });

  it("editor can save; version increments", async () => {
    const before = await readAsAlice();
    const { data, error } = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: paragraphDoc("edited by Bob"),
      p_expected_version: before.version,
    });
    expect(error).toBeNull();
    expect((data as DocRow).version).toBe(before.version + 1);
    expect((await readAsAlice()).content).toEqual(paragraphDoc("edited by Bob"));
  });

  it("editor cannot share, change roles, rename, revoke or delete", async () => {
    const calls = await Promise.all([
      bob.rpc("share_document", { p_document_id: docId, p_recipient_email: USERS.charlie.email, p_role: "editor" }),
      bob.rpc("set_share_role", { p_document_id: docId, p_recipient_id: bobId, p_role: "viewer" }),
      bob.rpc("rename_document", { p_document_id: docId, p_title: "Editor rename" }),
      bob.rpc("revoke_document_share", { p_document_id: docId, p_recipient_id: bobId }),
      bob.rpc("delete_document", { p_document_id: docId }),
    ]);
    for (const { error } of calls) expect(error?.message).toBe("forbidden");
    expect((await readAsAlice()).title).toBe(title);
    expect((await bobShares())[0].role).toBe("editor");
  });

  it("owner downgrades editor to viewer; the same session's next save is forbidden", async () => {
    const { data, error } = await alice.rpc("set_share_role", {
      p_document_id: docId,
      p_recipient_id: bobId,
      p_role: "viewer",
    });
    expect(error).toBeNull();
    expect((data as ShareRow).role).toBe("viewer");

    const before = await readAsAlice();
    const save = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: paragraphDoc("after downgrade"),
      p_expected_version: before.version,
    });
    expect(save.error?.message).toBe("forbidden");
    expect((await readAsAlice()).content).toEqual(before.content);
  });

  it("owner upgrades viewer back to editor with set_share_role", async () => {
    const { error } = await alice.rpc("set_share_role", { p_document_id: docId, p_recipient_id: bobId, p_role: "editor" });
    expect(error).toBeNull();
    expect((await bobShares())[0].role).toBe("editor");
  });

  it("invalid roles are rejected with invalid_role", async () => {
    const share = await alice.rpc("share_document", {
      p_document_id: docId,
      p_recipient_email: USERS.bob.email,
      p_role: "owner",
    });
    expect(share.error?.message).toBe("invalid_role");
    expect(share.error?.code).toBe("22023");
    const set = await alice.rpc("set_share_role", { p_document_id: docId, p_recipient_id: bobId, p_role: "admin" });
    expect(set.error?.message).toBe("invalid_role");
    expect((await bobShares())[0].role).toBe("editor");
  });

  it("share_document without p_role (previous app) still works and grants editor", async () => {
    const { data, error } = await alice.rpc("share_document", {
      p_document_id: docId,
      p_recipient_email: USERS.bob.email,
    });
    expect(error).toBeNull();
    expect((data as ShareRow).role).toBe("editor");
  });

  it("set_share_role on a person without a share is not_found", async () => {
    const unsharedProfileId = "00000000-0000-0000-0000-000000000000";
    const { error } = await alice.rpc("set_share_role", {
      p_document_id: docId,
      p_recipient_id: unsharedProfileId,
      p_role: "viewer",
    });
    expect(error?.message).toBe("not_found");
    expect(error?.code).toBe("P0002");
  });

  it("outsider (Charlie) gets not_found from every role-aware RPC and reads nothing", async () => {
    const calls = await Promise.all([
      charlie.rpc("save_document", { p_document_id: docId, p_content: paragraphDoc("charlie"), p_expected_version: 1 }),
      charlie.rpc("share_document", { p_document_id: docId, p_recipient_email: USERS.charlie.email, p_role: "viewer" }),
      charlie.rpc("set_share_role", { p_document_id: docId, p_recipient_id: bobId, p_role: "viewer" }),
    ]);
    for (const { error } of calls) expect(error?.message).toBe("not_found");
    const { data } = await charlie.from("documents").select("id").eq("id", docId);
    expect(data).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // Nested content validation (direct RPC, bypassing the app's own validation)
  // ---------------------------------------------------------------------------

  const INVALID: Array<[string, unknown]> = [
    ["unknown node type", { type: "doc", content: [{ type: "image", attrs: { src: "https://example.com/x.png" } }] }],
    ["unknown mark", textWithMarks([{ type: "subscript" }])],
    ["off-palette highlight colour", textWithMarks([{ type: "highlight", attrs: { color: "#123456" } }])],
    ["unlisted font family", textWithMarks([{ type: "textStyle", attrs: { fontFamily: "Comic Sans MS", fontSize: null, color: null } }])],
    ["unlisted font size", textWithMarks([{ type: "textStyle", attrs: { fontFamily: null, fontSize: "13px", color: null } }])],
    ["text colour as a CSS expression", textWithMarks([{ type: "textStyle", attrs: { fontFamily: null, fontSize: null, color: "red; background:url(x)" } }])],
    ["link opening in the same tab", textWithMarks([{ type: "link", attrs: { href: "https://example.com", target: "_self", rel: null, class: null } }])],
    ["unsupported text alignment", { type: "doc", content: [{ type: "paragraph", attrs: { textAlign: "start" }, content: [{ type: "text", text: "x" }] }] }],
    ["javascript: link href", textWithMarks([{ type: "link", attrs: { href: "javascript:alert(1)" } }])],
    ["data: link href", textWithMarks([{ type: "link", attrs: { href: "data:text/html,<script>alert(1)</script>" } }])],
    ["link with an onclick attribute", textWithMarks([{ type: "link", attrs: { href: "https://example.com", onclick: "x()" } }])],
    ["heading level 7", { type: "doc", content: [{ type: "heading", attrs: { level: 7 }, content: [{ type: "text", text: "h7" }] }] }],
    ["text node without text", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text" }] }] }],
    ["text node with children", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", content: [{ type: "text", text: "y" }] }] }] }],
    ["unknown attribute on a paragraph", { type: "doc", content: [{ type: "paragraph", attrs: { style: "color:red" } }] }],
    ["unknown property on a node", { type: "doc", content: [{ type: "paragraph", html: "<b>x</b>" }] }],
    ["list item outside a list", { type: "doc", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }],
    ["nested doc", { type: "doc", content: [{ type: "doc", content: [] }] }],
    ["excessive depth", nestedBlockquotes(60)],
  ];

  it.each(INVALID)("save_document rejects %s with invalid_content", async (_label, content) => {
    const before = await readAsAlice();
    const { data, error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: content,
      p_expected_version: before.version,
    });
    expect(error?.message).toBe("invalid_content");
    expect(error?.code).toBe("22023");
    expect(data).toBeNull();
    expect((await readAsAlice()).version).toBe(before.version);
  });

  it("create_document applies the same nested validation", async () => {
    const { data, error } = await alice.rpc("create_document", {
      p_title: "[test] invalid nested",
      p_content: textWithMarks([{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
    });
    expect(error?.message).toBe("invalid_content");
    expect(data).toBeNull();
  });

  it("valid rich content (headings, marks, link, nested lists, hard break, code, quote, rule) is accepted", async () => {
    const before = await readAsAlice();
    const { data, error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: VALID_RICH,
      p_expected_version: before.version,
    });
    expect(error).toBeNull();
    expect((data as DocRow).version).toBe(before.version + 1);
    expect((await readAsAlice()).content).toEqual(VALID_RICH);
  });

  it("allowlisted formatting (font, size, colour, highlight, alignment, strike, safe link) is accepted", async () => {
    const formatted = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [
            {
              type: "text",
              text: "styled",
              marks: [
                { type: "textStyle", attrs: { fontFamily: "Georgia, serif", fontSize: "18px", color: "#1d4ed8" } },
                { type: "highlight", attrs: { color: "#fef08a" } },
                { type: "strike" },
              ],
            },
            {
              type: "text",
              text: " link",
              marks: [{ type: "link", attrs: { href: "https://example.com", target: "_blank", rel: "noopener noreferrer nofollow", class: null } }],
            },
          ],
        },
        { type: "heading", attrs: { level: 2, textAlign: "right" }, content: [{ type: "text", text: "Aligned heading" }] },
      ],
    };
    const before = await readAsAlice();
    const { error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: formatted,
      p_expected_version: before.version,
    });
    expect(error).toBeNull();
    expect((await readAsAlice()).content).toEqual(formatted);
  });

  it("moderately deep content within the limit is accepted", async () => {
    const before = await readAsAlice();
    const { error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: nestedBlockquotes(20),
      p_expected_version: before.version,
    });
    expect(error).toBeNull();
  });
});

describe.skipIf(!configured)("page settings saved with the document (hosted Supabase, publishable key)", () => {
  let alice: SupabaseClient;
  let bob: SupabaseClient;
  let docId: string;

  const landscape = {
    size: "A4",
    orientation: "landscape",
    margins: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
    border: { style: "dashed", width: 2, color: "#4f46e5", inset: 8 },
    backgroundColor: "#fffbeb",
  };

  async function read(client: SupabaseClient) {
    const { data, error } = await client.from("documents").select("content, version, page_settings").eq("id", docId).single();
    expect(error).toBeNull();
    return data as { content: unknown; version: number; page_settings: unknown };
  }

  beforeAll(async () => {
    [{ client: alice }, { client: bob }] = await Promise.all([signIn("alice"), signIn("bob")]);
    const { data, error } = await alice.rpc("create_document", {
      p_title: `[test] page settings ${Date.now()}`,
      p_content: paragraphDoc("page"),
    });
    if (error) throw new Error(`create_document failed: ${error.message}`);
    docId = (data as DocRow).id;
  });

  afterAll(async () => {
    if (!alice || !docId) return;
    const { error } = await alice.rpc("delete_document", { p_document_id: docId });
    expect(error).toBeNull();
    await Promise.all([alice, bob].map((c) => c.auth.signOut({ scope: "local" })));
  });

  it("a new document has null page settings (defaults)", async () => {
    expect((await read(alice)).page_settings).toBeNull();
  });

  it("owner saves landscape page settings with content; both are stored in one version bump", async () => {
    const before = await read(alice);
    const { data, error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: paragraphDoc("landscape"),
      p_expected_version: before.version,
      p_page_settings: landscape,
    });
    expect(error).toBeNull();
    expect((data as { version: number }).version).toBe(before.version + 1);
    const after = await read(alice);
    expect(after.page_settings).toEqual(landscape);
    expect(after.content).toEqual(paragraphDoc("landscape"));
  });

  it("an identical retry (lost response) with the same page settings is accepted", async () => {
    const current = await read(alice);
    const { error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: current.content,
      p_expected_version: current.version - 1,
      p_page_settings: landscape,
    });
    expect(error).toBeNull();
  });

  it("a stale save with different page settings is a version_conflict", async () => {
    const current = await read(alice);
    const { error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: current.content,
      p_expected_version: current.version - 1,
      p_page_settings: { ...landscape, orientation: "portrait" },
    });
    expect(error?.message).toBe("version_conflict");
  });

  it("the 3-argument call (deployed app) keeps the stored page settings", async () => {
    const before = await read(alice);
    const { error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: paragraphDoc("legacy save"),
      p_expected_version: before.version,
    });
    expect(error).toBeNull();
    expect((await read(alice)).page_settings).toEqual(landscape);
  });

  it("editor reads landscape and can save page settings", async () => {
    const share = await alice.rpc("share_document", {
      p_document_id: docId,
      p_recipient_email: USERS.bob.email,
      p_role: "editor",
    });
    expect(share.error).toBeNull();
    const seen = await read(bob);
    expect((seen.page_settings as { orientation: string }).orientation).toBe("landscape");
    const next = { ...landscape, size: "Letter", orientation: "portrait" };
    const { error } = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: seen.content,
      p_expected_version: seen.version,
      p_page_settings: next,
    });
    expect(error).toBeNull();
    expect((await read(alice)).page_settings).toEqual(next);
  });

  it("viewer cannot save page settings (forbidden) and nothing changes", async () => {
    const role = await alice.rpc("share_document", {
      p_document_id: docId,
      p_recipient_email: USERS.bob.email,
      p_role: "viewer",
    });
    expect(role.error).toBeNull();
    const before = await read(alice);
    const { error } = await bob.rpc("save_document", {
      p_document_id: docId,
      p_content: before.content,
      p_expected_version: before.version,
      p_page_settings: landscape,
    });
    expect(error?.message).toBe("forbidden");
    const after = await read(alice);
    expect(after.page_settings).toEqual(before.page_settings);
    expect(after.version).toBe(before.version);
  });

  it.each([
    ["margins too large", { ...landscape, margins: { top: 90, right: 10, bottom: 10, left: 10 } }],
    ["margins leave no room", { ...landscape, size: "A5", orientation: "portrait", margins: { top: 10, right: 60, bottom: 10, left: 60 } }],
    ["unknown key", { ...landscape, columns: 2 }],
    ["missing key", { size: "A4", orientation: "portrait" }],
    ["unlisted border colour", { ...landscape, border: { ...landscape.border, color: "#123456" } }],
    ["unlisted background", { ...landscape, backgroundColor: "red" }],
    ["unknown size", { ...landscape, size: "B5" }],
    ["unknown orientation", { ...landscape, orientation: "sideways" }],
    ["not an object", [1, 2]],
  ])("invalid page settings (%s) are rejected with invalid_content", async (_label, settings) => {
    const before = await read(alice);
    const { error } = await alice.rpc("save_document", {
      p_document_id: docId,
      p_content: before.content,
      p_expected_version: before.version,
      p_page_settings: settings,
    });
    expect(error?.message).toBe("invalid_content");
    expect(error?.code).toBe("22023");
    expect((await read(alice)).version).toBe(before.version);
  });
});
