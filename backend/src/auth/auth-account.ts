import type { Prisma } from '#src/generated/prisma/client.js';

export const accountSelect = {
  id: true,
  username: true,
  firstName: true,
  middleName: true,
  lastName: true,
  jobTitle: true,
  department: { select: { id: true, name: true } },
  role: true,
  isActive: true,
  canApproveJobOrders: true,
  mustChangePassword: true,
  driverId: true,
} as const satisfies Prisma.UserSelect;

export type AuthAccount = Prisma.UserGetPayload<{
  select: typeof accountSelect;
}>;
export type AuthUser = Omit<AuthAccount, 'isActive'> & {
  assignedVehicleId: string | null;
};

export function toAuthUser(user: AuthAccount): AuthUser {
  return {
    id: user.id,
    username: user.username,
    firstName: user.firstName,
    middleName: user.middleName,
    lastName: user.lastName,
    jobTitle: user.jobTitle,
    department: user.department,
    role: user.role,
    canApproveJobOrders: user.canApproveJobOrders,
    mustChangePassword: user.mustChangePassword,
    driverId: user.driverId,
    assignedVehicleId: null,
  };
}
