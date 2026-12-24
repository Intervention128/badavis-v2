# syntax=docker/dockerfile:1

FROM node:26.15.1-alpine AS base
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Node 25+ no longer ships corepack, so pnpm is installed explicitly, in the version of package.json.
RUN npm install --global "$(node -p "require('./package.json').packageManager")"

# Full install and build. --ignore-scripts skips our own postinstall (nuxt prepare), which
# needs the sources; dependency scripts are blocked by pnpm-workspace.yaml anyway.
FROM base AS build
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm build

# Runtime dependencies of the migration script only. The Nuxt server in .output is self-contained.
FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:26.15.1-alpine AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --chown=root:root package.json ./
COPY --chown=root:root --from=prod-deps /app/node_modules ./node_modules
COPY --chown=root:root server/db/migrate.ts ./server/db/migrate.ts
COPY --chown=root:root server/db/migrations ./server/db/migrations
COPY --chown=root:root --from=build /app/.output ./.output
COPY --chown=root:root --chmod=755 docker/entrypoint.sh /usr/local/bin/badavis-entrypoint
# Files belong to root and are read-only for the unprivileged user running the app.
USER node
EXPOSE 3000
ENTRYPOINT ["badavis-entrypoint"]
CMD ["node", ".output/server/index.mjs"]
