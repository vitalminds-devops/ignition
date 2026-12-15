import type { ConfigType } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { accountSelect } from '#src/auth/auth-account.js';
import { SessionsService } from '#src/auth/sessions.service.js';
import { appConfig } from '#src/config/app-config.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { UserRole } from '#src/generated/prisma/client.js';
import { createUser } from './user.factory.js';

export async function createSession(
  app: NestExpressApplication,
  role: UserRole,
  canApproveJobOrders = false,
) {
  const prisma = app.get(PrismaClient);
  const { id } = await createUser(prisma, { role, canApproveJobOrders });
  const user = await prisma.user.findUniqueOrThrow({
    where: { id },
    select: accountSelect,
  });
  const { token, csrfToken } = await app
    .get(SessionsService)
    .issue(prisma, user);
  const { sessionCookieName } = app.get<ConfigType<typeof appConfig>>(
    appConfig.KEY,
  );
  return {
    id,
    Cookie: `${sessionCookieName}=${token}`,
    'X-CSRF-Token': csrfToken,
  };
}
