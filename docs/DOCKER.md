# Running Folio with Docker

One command runs the full application with a self-contained, Supabase-compatible
backend. You do not need Node.js, a Supabase account or any keys.

```bash
docker compose up --build
```

Open http://localhost:3000 and sign in with a demo account:

| User    | Email                   | Password                  |
| ------- | ----------------------- | ------------------------- |
| Alice   | alice@folio.example     | `FolioDemo-Alice-2026!`   |
| Bob     | bob@folio.example       | `FolioDemo-Bob-2026!`     |
| Charlie | charlie@folio.example   | `FolioDemo-Charlie-2026!` |

Alice owns "Q3 Launch Plan" and has shared it with Bob. Bob owns a private note.
Charlie has no access to either.

The first build takes a few minutes: it downloads the images and runs `npm ci`
and `next build`. Later starts take seconds.

## What runs

| Service   | Image                          | Role                                                                                         |
| --------- | ------------------------------ | -------------------------------------------------------------------------------------------- |
| `db`      | `supabase/postgres:17.6.1.136` | PostgreSQL with Supabase roles (`anon`, `authenticated`, `service_role`) and the `auth` schema |
| `auth`    | `supabase/gotrue:v2.199.0`     | Supabase Auth (GoTrue). Public sign-up is off and emails are auto-confirmed (no SMTP).         |
| `rest`    | `postgrest/postgrest:v14.18`   | Supabase Data API (PostgREST)                                                                |
| `gateway` | `nginx:1.29-alpine`            | Serves `/auth/v1/*` and `/rest/v1/*` under one base URL, like a Supabase project URL          |
| `init`    | built from `Dockerfile` (`init` target) | One-shot job: applies `supabase/migrations/*.sql`, then provisions the demo users and documents. Exits when done. |
| `app`     | built from `Dockerfile` (`runner` target) | Next.js standalone server, non-root, on port 3000                                  |

The images, migrations and Row Level Security are the same ones the hosted
deployment uses. Nothing is mocked or bypassed. The app container gets only the
anon key, so every query runs as the signed-in user under RLS. The
`service_role` key goes only to the `init` job.

Startup order is enforced with health checks: `db` → `auth` and `rest` →
`gateway` → `init` (must exit 0) → `app`. The `init` job also retries until
Postgres, GoTrue's `auth.users` table and the gateway are ready.

## Everyday commands

```bash
docker compose up --build -d        # start in the background (detached)
docker compose ps                   # status; init should show "Exited (0)"
docker compose logs -f app          # follow app logs
docker compose logs init            # migration + provisioning output
docker compose stop                 # stop, keep containers and data
docker compose start                # start again
docker compose restart app          # restart one service
docker compose down                 # remove containers, KEEP the database volume
```

Use a different host port if 3000 is taken:

```bash
FOLIO_PORT=3300 docker compose up --build
```

## Data persistence

The database lives in the named volume `folio_folio-db-data`, with the pgsodium
key in `folio_folio-db-config`. It survives `stop`, `down`, rebuilds and
restarts. Documents you create are kept.

`init` runs on every `up` and is idempotent:

- Applied migrations are recorded in `supabase_migrations.schema_migrations`
  (the table the Supabase CLI uses) and are not applied twice.
- Demo users and sample documents are created only if they are missing.
  Nothing is duplicated, and documents you create are never touched.

New files in `supabase/migrations/` are applied on the next `up --build`. If the `init` container still reports only the old migrations (an already-exited one-shot container can keep its previous image), run `docker compose up --build --force-recreate init app`. Data volumes are kept.

## Resetting (destructive)

> **Warning: this permanently deletes every document and user in the local
> database.**

```bash
docker compose down -v
```

`-v` removes the named volumes. The next `docker compose up` starts from an
empty database and provisions the demo data again.

## Ports

| Port | Exposed on host  | Purpose                                                                                     |
| ---- | ---------------- | ------------------------------------------------------------------------------------------- |
| 3000 | yes (`FOLIO_PORT`) | Folio web app                                                                              |
| 8000 | no               | Gateway, reachable only inside the Compose network as `http://gateway:8000`                 |
| 5432 | no               | Postgres, internal only                                                                     |

To debug the API from the host, uncomment the `ports` entry under `gateway` in
`compose.yaml`. It binds to `127.0.0.1:54321` only.

## Configuration and secrets

`compose.yaml` contains a Postgres password, a JWT secret and anon and
service_role JWTs signed with that secret. They are **for local development
only**. They are committed on purpose so the stack works with no setup. They
protect nothing and must never be used for a hosted deployment. The hosted
deployment reads its own `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from
its environment.

The image itself has no environment-specific values baked in. The app reads
`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` at runtime, and the browser
never receives either one.

`.env*` files are excluded from the build context by `.dockerignore`.

## Troubleshooting

- **`all predefined address pools have been fully subnetted`**: Docker has run
  out of subnets for new networks because many other networks exist. Remove
  unused ones with `docker network prune` (this deletes only networks that no
  container uses), or pin Folio to a fixed subnet:
  `docker compose -f compose.yaml -f docker/compose.subnet.yaml up --build`
  (set `FOLIO_SUBNET=10.x.y.0/24` if the default `10.250.42.0/24` is taken).
- **`port is already allocated`**: another process uses port 3000. Run
  `FOLIO_PORT=3300 docker compose up --build`.
- **`app` never starts / `dependency failed to start: init`**: run
  `docker compose logs init`. A failed migration names the file and the
  Postgres error. Fix it and run `docker compose up --build` again.
- **`init` failed after you edited an already-applied migration**: applied
  versions are not re-run. Add a new migration file, or reset with
  `docker compose down -v` (destructive).
- **Sign-in fails with "Invalid login credentials"**: run `docker compose
  logs init`. Re-running `docker compose up` re-verifies the demo users and
  resets their passwords if needed.
- **The build fails at `next build`**: this is an application compile error.
  Run `docker compose build app` to see the full output.
- **Slow first start on Apple Silicon or Windows**: all images are multi-arch
  (amd64 and arm64), so nothing runs under emulation. The first `npm ci` and
  `next build` take the most time.
- **Start completely fresh**: `docker compose down -v && docker compose up --build`
  (destructive, see above).

## Tested environment

Verified on 2026-12-07 with a fresh volume and a separate project name
(`docker compose -p folio-verify ...`, `FOLIO_PORT=3300`):

- macOS 27.0 on Apple Silicon (arm64), Docker Desktop with Engine 28.3.2 and
  Compose v2.38.2
- `node:22.23.4-bookworm-slim`, `supabase/postgres:17.6.1.136`,
  `supabase/gotrue:v2.199.0`, `postgrest/postgrest:v14.18`, `nginx:1.29-alpine`.
  Every image publishes both linux/amd64 and linux/arm64. Only arm64 was run.

Checked:

- All services healthy, `init` exited 0, and the first start finished in about 35 s
  once the images were built.
- `/api/health` returns 200, `/login` returns 200 and `/` redirects to `/login`.
- Signing in as Alice in a browser shows her sample document.
- Through the gateway with real user JWTs, Alice sees 1 document, Bob sees 2
  (his own and Alice's shared one) and Charlie sees 0. The anon role is denied
  (401). Public sign-up is rejected (`signup_disabled`).
- After `down` and `up -d`, migrations show "already applied", users show
  "verified" and documents show "exists". Counts were unchanged and a document
  created by a user was still there.
