import type { Prisma } from '#src/generated/prisma/client.js';

export function approvalQueueWhere(user: {
  id: string;
  canApproveJobOrders: boolean;
  role: string;
}): Prisma.JobOrderWhereInput {
  return {
    status: 'FOR_APPROVAL',
    OR: [{ submittedById: null }, { submittedById: { not: user.id } }],
    NOT: { approvalEditorIds: { has: user.id } },
    ...(!user.canApproveJobOrders || user.role === 'DRIVER'
      ? { id: { in: [] } }
      : {}),
  };
}
