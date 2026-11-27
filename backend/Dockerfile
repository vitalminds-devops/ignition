# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS base
WORKDIR /app

FROM base AS tooling
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"

FROM tooling AS build
# postinstall runs `prisma generate`, which needs the schema and config
COPY prisma.config.ts ./
COPY prisma ./prisma
RUN --mount=type=cache,id=vms-pnpm,target=/var/cache/pnpm,sharing=locked \
    pnpm install --frozen-lockfile --store-dir /var/cache/pnpm
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm run build

FROM tooling AS production-dependencies
# The Prisma client is compiled into dist/, and the prisma CLI is a dev dependency.
RUN --mount=type=cache,id=vms-pnpm,target=/var/cache/pnpm,sharing=locked \
    pnpm install --prod --frozen-lockfile --ignore-scripts --store-dir /var/cache/pnpm

FROM build AS migrate
ENV NODE_ENV=production
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM base AS runtime
ENV NODE_ENV=production
RUN mkdir /app/uploads && chown node:node /app/uploads
COPY --from=production-dependencies /app/package.json ./package.json
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3001
HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:3001/api/health/ready').then(response => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/main.js"]
