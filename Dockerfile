# syntax=docker/dockerfile:1
#
# Folio container image (Next.js standalone output).
#   target "runner" (default): the web app, non-root, ~no dev dependencies.
#   target "init":             one-shot migration runner + demo provisioning
#                              for the local Docker stack (see compose.yaml).
#
# Nothing environment-specific is baked in: SUPABASE_URL and
# SUPABASE_PUBLISHABLE_KEY are read by the server at runtime.

ARG NODE_IMAGE=node:22.23.4-bookworm-slim

# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# ---------------------------------------------------------------------------
# All dependencies (dev included: next build needs TypeScript/Tailwind, init needs pg).
# --ignore-scripts skips install hooks such as the Supabase CLI binary download,
# which neither the build nor the runtime needs.
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --no-audit --no-fund

# ---------------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---------------------------------------------------------------------------
FROM base AS init
ENV NODE_ENV=production
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node supabase/migrations ./supabase/migrations
COPY --chown=node:node scripts/provision-demo.mjs ./scripts/provision-demo.mjs
COPY --chown=node:node docker/init ./docker/init
USER node
CMD ["node", "docker/init/init.mjs"]

# ---------------------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
# Exec form: node is PID 1's child under `init: true` and receives SIGTERM directly;
# the standalone server shuts down gracefully on SIGTERM/SIGINT.
CMD ["node", "server.js"]
