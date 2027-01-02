# syntax=docker/dockerfile:1

FROM node:26-trixie-slim AS base
WORKDIR /app
ENV HUSKY=0
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
ENV CI=true
# Match package.json "packageManager". Install globally with retries instead of
# `corepack enable` (first `pnpm` run downloads from registry.npmjs.org and can 503).
ARG PNPM_VERSION=11.28.5
RUN set -eux; \
  for attempt in 1 2 3 4 5; do \
    npm install -g "pnpm@${PNPM_VERSION}" && exit 0; \
    echo "pnpm global install attempt ${attempt} failed, retrying..." >&2; \
    sleep $((attempt * 15)); \
  done; \
  exit 1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

FROM deps AS builder
COPY . .
# NEXT_PUBLIC_* must be passed as build args or env at image build time (Coolify: "Available at Buildtime")
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_RECAPTCHA_SITE_KEY
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_RECAPTCHA_SITE_KEY=$NEXT_PUBLIC_RECAPTCHA_SITE_KEY
# Persist `.next/cache` across image builds (not copied into the runner).
# Locked so staging and production on one host cannot write it at once.
RUN --mount=type=cache,id=cpg-website-next,target=/app/.next/cache,sharing=locked \
    ./node_modules/.bin/next build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# Coolify injects SOURCE_COMMIT as a build-arg; keep it at runtime so /api/health can report the SHA.
ARG SOURCE_COMMIT
ENV SOURCE_COMMIT=$SOURCE_COMMIT

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder /app/public ./public
COPY --from=builder /app/changelog ./changelog
COPY --from=builder /app/CHANGELOG.md ./CHANGELOG.md
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
