# syntax=docker/dockerfile:1
# API and worker image (same image, different command).
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/api/scripts/postinstall.mjs apps/api/scripts/postinstall.mjs
COPY apps/web/package.json apps/web/package.json
RUN npm ci -w @carmarket/api --include-workspace-root

FROM deps AS build
COPY apps/api apps/api
RUN cd apps/api && npx prisma generate && npm run build
# Drop dev dependencies. The Prisma CLI is a runtime dependency (the migrate service runs `migrate deploy`),
# and the generated client lives inside @prisma/client, so both survive the prune.
RUN npm prune --omit=dev -w @carmarket/api

FROM base AS runtime
ENV NODE_ENV=production PORT=4000 STORAGE_DIR=/data/storage
RUN useradd --system --uid 10001 app && mkdir -p /data/storage && chown -R app /data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
WORKDIR /app/apps/api
USER app
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
