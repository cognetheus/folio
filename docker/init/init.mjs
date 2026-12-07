#!/usr/bin/env node
/**
 * One-shot initialiser for the local Docker stack (compose service "init").
 *
 *   1. Waits until Postgres accepts connections and GoTrue has created auth.users.
 *   2. Applies supabase/migrations/*.sql in filename order, each in its own
 *      transaction, recording applied versions in
 *      supabase_migrations.schema_migrations (the table the Supabase CLI uses).
 *   3. Asks PostgREST to reload its schema cache and waits until the API sees the tables.
 *   4. Runs scripts/provision-demo.mjs (idempotent demo users + sample documents).
 *
 * Safe to run on every `docker compose up`: applied migrations are skipped and
 * provisioning never duplicates users or documents.
 */
import { readdir, readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATIONS_DIR = path.join(ROOT, "supabase/migrations");

const {
  DATABASE_URL,
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_PUBLISHABLE_KEY,
} = process.env;

for (const [name, value] of Object.entries({
  DATABASE_URL,
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_PUBLISHABLE_KEY,
})) {
  if (!value) {
    console.error(`[init] missing required env ${name}`);
    process.exit(1);
  }
}

const log = (msg) => console.log(`[init] ${msg}`);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/** Retries fn until it returns a truthy value or the deadline passes. */
async function waitFor(label, fn, { timeoutMs = 120_000, intervalMs = 1_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      if (await fn()) {
        log(`ready: ${label}`);
        return;
      }
    } catch (err) {
      lastError = err;
    }
    await delay(intervalMs);
  }
  throw new Error(`timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ""}`);
}

async function withClient(fn) {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

async function migrate() {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  await withClient(async (client) => {
    // Serialise concurrent initialisers (e.g. two `up` invocations).
    await client.query("select pg_advisory_lock(hashtext('folio_migrations'))");
    try {
      await client.query(`
        create schema if not exists supabase_migrations;
        create table if not exists supabase_migrations.schema_migrations (
          version text primary key,
          statements text[],
          name text
        );
      `);
      const { rows } = await client.query("select version from supabase_migrations.schema_migrations");
      const applied = new Set(rows.map((r) => r.version));

      for (const file of files) {
        const match = /^(\d+)_?(.*)\.sql$/.exec(file);
        if (!match) {
          log(`skip ${file} (name is not <version>_<name>.sql)`);
          continue;
        }
        const [, version, name] = match;
        if (applied.has(version)) {
          log(`migration ${file}: already applied`);
          continue;
        }
        const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
        await client.query("begin");
        try {
          await client.query(sql);
          await client.query(
            "insert into supabase_migrations.schema_migrations (version, statements, name) values ($1, $2, $3)",
            [version, [sql], name],
          );
          await client.query("commit");
          log(`migration ${file}: applied`);
        } catch (err) {
          await client.query("rollback").catch(() => {});
          throw new Error(`migration ${file} failed: ${err.message}`);
        }
      }
      await client.query("notify pgrst, 'reload schema'");
      log("requested PostgREST schema reload");
    } finally {
      await client.query("select pg_advisory_unlock(hashtext('folio_migrations'))").catch(() => {});
    }
  });
}

function runProvisioning() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, "scripts/provision-demo.mjs")], {
      stdio: "inherit",
      env: process.env,
    });
    child.on("error", reject);
    child.on("exit", (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`provision-demo exited with ${signal ?? code}`)),
    );
  });
}

const serviceHeaders = {
  apikey: SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
};

try {
  await waitFor("postgres", () => withClient((c) => c.query("select 1").then(() => true)));
  // GoTrue runs its own migrations on boot; our migration adds a trigger on auth.users.
  await waitFor("auth.users (GoTrue migrations)", () =>
    withClient((c) =>
      c.query("select to_regclass('auth.users') is not null as ok").then((r) => r.rows[0].ok),
    ),
  );
  await waitFor("gateway -> auth", async () => (await fetch(`${SUPABASE_URL}/auth/v1/health`)).ok);
  await waitFor("gateway -> rest", async () =>
    (await fetch(`${SUPABASE_URL}/rest/v1/`, { headers: serviceHeaders })).ok,
  );

  await migrate();

  // NOTIFY is asynchronous: wait until PostgREST actually serves the new tables.
  await waitFor(
    "PostgREST schema cache",
    async () =>
      (await fetch(`${SUPABASE_URL}/rest/v1/documents?select=id&limit=1`, { headers: serviceHeaders })).ok,
    { timeoutMs: 60_000 },
  );

  log("provisioning demo users and sample documents");
  await runProvisioning();
  log("done");
} catch (err) {
  console.error(`[init] FAILED: ${err.message}`);
  process.exit(1);
}
