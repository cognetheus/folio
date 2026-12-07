/**
 * Fictional, intentionally public demonstration accounts.
 * They are not infrastructure credentials. Do not enter confidential content.
 */
export const DEMO_USERS = [
  {
    key: "alice",
    displayName: "Alice Morgan",
    email: "alice@folio.example",
    password: "FolioDemo-Alice-2026!",
    blurb: "Owns the sample document and shares it with Bob.",
  },
  {
    key: "bob",
    displayName: "Bob Chen",
    email: "bob@folio.example",
    password: "FolioDemo-Bob-2026!",
    blurb: "Collaborator: can edit what Alice shares with him.",
  },
  {
    key: "charlie",
    displayName: "Charlie Rivera",
    email: "charlie@folio.example",
    password: "FolioDemo-Charlie-2026!",
    blurb: "Outsider: has no access to Alice's document.",
  },
] as const;

export type DemoUserKey = (typeof DEMO_USERS)[number]["key"];
