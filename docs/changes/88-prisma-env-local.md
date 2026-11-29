# #88 Let the Prisma CLI read backend .env.local

- Backend README: local Prisma commands use `pnpm exec prisma` (migrate dev, db seed, and a documented local reset) because `prisma.config.ts` now loads `.env.local`, then `.env`, when present. Servers, Docker, and CI are unchanged.
