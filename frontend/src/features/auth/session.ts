import type { MongoAbility, RawRuleOf } from '@casl/ability';
import type { PackRule } from '@casl/ability/extra';

export type Role =
  'ADMIN' | 'FLEET_OFFICER' | 'MAINTENANCE_OFFICER' | 'VIEWER' | 'DRIVER';

export interface AuthUser {
  id: string;
  username: string;
  role: Role;
  firstName: string;
  middleName: string | null;
  lastName: string;
  jobTitle: string | null;
  department: { id: string; name: string } | null;
  mustChangePassword: boolean;
  driverId: string | null;
  assignedVehicleId: string | null;
}

export interface Session {
  user: AuthUser;
  csrfToken: string;
  rules: PackRule<RawRuleOf<MongoAbility>>[];
  counts: { expiringItems: number; awaitingMyApproval: number };
}

export type ReturnPathSearchParams = Promise<{
  next?: string | string[];
}>;

export const roleLabels: Record<Role, string> = {
  ADMIN: 'Admin',
  FLEET_OFFICER: 'Fleet Officer',
  MAINTENANCE_OFFICER: 'Maintenance Officer',
  VIEWER: 'Viewer',
  DRIVER: 'Driver',
};

export function safeNext(value?: string | null): string | undefined {
  if (!value || /[\\\u0000-\u001f\u007f]/.test(value)) return;
  const [path] = value.split(/[?#]/, 1);
  if (!/^\/[A-Za-z0-9/_-]*$/.test(path) || path.includes('//')) return;
  if (/^\/(login|change-password|api|healthz)(\/|$)/.test(path)) return;
  return value;
}

export function homeFor(role: Role): string {
  return role === 'DRIVER' ? '/m' : '/dashboard';
}

export function signedInDestination(
  user: AuthUser,
  next?: string | null,
): string {
  const nextPath = safeNext(next);
  if (user.mustChangePassword)
    return nextPath
      ? '/change-password?' + new URLSearchParams({ next: nextPath })
      : '/change-password';
  const pathname = nextPath?.split(/[?#]/, 1)[0];
  if (
    nextPath &&
    pathname !== '/' &&
    (pathname === '/profile' ||
      /^\/m(\/|$)/.test(pathname ?? '') === (user.role === 'DRIVER'))
  )
    return nextPath;
  return homeFor(user.role);
}

export function loginPath(next?: string | null): string {
  const path = safeNext(next);
  return path && path !== '/'
    ? '/login?' + new URLSearchParams({ next: path })
    : '/login';
}
