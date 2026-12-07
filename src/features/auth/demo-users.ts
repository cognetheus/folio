import { DEMO_IDENTITIES, type DemoUserKey } from "./demo-identities";

/**
 * Fictional, intentionally public demonstration accounts.
 * They are not infrastructure credentials. Do not enter confidential content.
 * Passwords are shown on the login page by design; keep this module out of client components.
 */
const PASSWORDS: Record<DemoUserKey, string> = {
  alice: "FolioDemo-Alice-2026!",
  bob: "FolioDemo-Bob-2026!",
  charlie: "FolioDemo-Charlie-2026!",
};

export const DEMO_USERS = DEMO_IDENTITIES.map((identity) => ({
  ...identity,
  password: PASSWORDS[identity.key],
}));

export type { DemoUserKey };
