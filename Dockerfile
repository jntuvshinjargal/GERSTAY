# syntax=docker/dockerfile:1.7
# GERSTAY production image.
#   docker build -t gerstay --build-arg APP_URL=https://gerstay.mn .
# Targets: runner (default, the web server), migrate (applies database
# migrations, then exits). docker-compose.prod.yml builds both.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# ── All dependencies (build tools included) ───────────────────────────
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ── Build ─────────────────────────────────────────────────────────────
FROM deps AS build
COPY . .
# Read at build time: baked into the client bundle (NEXT_PUBLIC_*), the
# security headers (CSP, HSTS) and the prerendered pages' absolute URLs.
ARG APP_URL
ARG APP_VERSION=dev
ARG MEDIA_DRIVER=local
ARG MEDIA_PUBLIC_URL=
ARG CSP_MAP_HOSTS=
ARG NEXT_PUBLIC_MAPTILER_KEY=
ARG NEXT_PUBLIC_MAP_STYLE=
ENV APP_URL=${APP_URL} \
    APP_VERSION=${APP_VERSION} \
    MEDIA_DRIVER=${MEDIA_DRIVER} \
    MEDIA_PUBLIC_URL=${MEDIA_PUBLIC_URL} \
    CSP_MAP_HOSTS=${CSP_MAP_HOSTS} \
    NEXT_PUBLIC_MAPTILER_KEY=${NEXT_PUBLIC_MAPTILER_KEY} \
    NEXT_PUBLIC_MAP_STYLE=${NEXT_PUBLIC_MAP_STYLE} \
    NEXT_OUTPUT=standalone
# The build prerenders pages; without database access it logs
# "sitemap.stays_failed" and the sitemap fills in a minute after start-up.
RUN test -n "$APP_URL" || (echo "Build argument APP_URL is required" && exit 1)
RUN npm run build

# ── Migrations: docker compose run --rm migrate ───────────────────────
FROM deps AS migrate
COPY package.json tsconfig.json ./
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY src ./src
USER node
CMD ["npm", "run", "db:migrate"]

# ── Web server ────────────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    LOG_FORMAT=json
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Local photo storage (MEDIA_DRIVER=local): mount a volume here.
RUN mkdir -p /app/storage && chown node:node /app/storage
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "server.js"]
