# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS base
WORKDIR /app

FROM base AS tooling
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm install --global "$(node -p "require('./package.json').packageManager")"

FROM tooling AS build
# postinstall runs `prisma generate`, which needs the schema and config
COPY scripts/root-env.mjs scripts/api-env.mjs scripts/
COPY backend/prisma.config.ts backend/
COPY backend/prisma backend/prisma
RUN --mount=type=cache,id=ignition-pnpm,target=/var/cache/pnpm,sharing=locked \
    pnpm --filter ignition-backend install --frozen-lockfile --store-dir /var/cache/pnpm
COPY backend/tsconfig.json backend/tsconfig.build.json backend/nest-cli.json backend/
COPY backend/src backend/src
RUN pnpm --filter ignition-backend run build

FROM tooling AS production-dependencies
# The Prisma client is compiled into dist/, and the prisma CLI is a dev dependency.
RUN --mount=type=cache,id=ignition-pnpm,target=/var/cache/pnpm,sharing=locked \
    pnpm --filter ignition-backend install --prod --frozen-lockfile --ignore-scripts --store-dir /var/cache/pnpm

FROM build AS migrate
WORKDIR /app/backend
ENV NODE_ENV=production
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM base AS runtime
ENV NODE_ENV=production
RUN mkdir /app/uploads && chown node:node /app/uploads
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=production-dependencies /app/backend/package.json ./backend/package.json
COPY --from=production-dependencies /app/backend/node_modules ./backend/node_modules
COPY --from=build /app/backend/dist ./backend/dist
WORKDIR /app/backend
USER node
EXPOSE 3001
HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:3001/api/health/ready').then(response => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/main.js"]
