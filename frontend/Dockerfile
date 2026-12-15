# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS base
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
RUN --mount=type=cache,id=ignition-pnpm,target=/var/cache/pnpm,sharing=locked \
    pnpm --filter ignition-frontend install --frozen-lockfile --store-dir /var/cache/pnpm
COPY scripts/root-env.mjs scripts/web-env.mjs scripts/
COPY frontend frontend
ARG NEXT_PUBLIC_API_URL=/api/v1
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN mkdir -p frontend/public && API_INTERNAL_URL=http://api:3001/api/v1 pnpm --filter ignition-frontend run build

FROM base AS runtime
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/frontend/.next/standalone ./
COPY --from=build --chown=node:node /app/frontend/.next/static ./frontend/.next/static
COPY --from=build --chown=node:node /app/frontend/public ./frontend/public
WORKDIR /app/frontend
USER node
EXPOSE 3000
HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(response => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.js"]
