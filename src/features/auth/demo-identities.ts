/** Public identities of the fictional demo accounts (no passwords; safe for client bundles). */
export const DEMO_IDENTITIES = [
  {
    key: "alice",
    displayName: "Alice Morgan",
    email: "alice@folio.example",
    blurb: "Owns the sample document and shares it with Bob.",
  },
  {
    key: "bob",
    displayName: "Bob Chen",
    email: "bob@folio.example",
    blurb: "Collaborator: Alice shares her launch plan with him as an editor.",
  },
  {
    key: "charlie",
    displayName: "Charlie Rivera",
    email: "charlie@folio.example",
    blurb: "Outsider: has no access to Alice's document.",
  },
] as const;

export type DemoUserKey = (typeof DEMO_IDENTITIES)[number]["key"];
