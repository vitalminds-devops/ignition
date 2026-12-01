import type { AuthUser, Role } from '@/features/auth/session';
import { getBrowserApi } from '@/lib/api-client';

export const usersPath = '/admin/users';
export const usersPageSizes = [10, 20, 50, 100] as const;
export const userRoles: readonly Role[] = [
  'ADMIN',
  'FLEET_OFFICER',
  'MAINTENANCE_OFFICER',
  'VIEWER',
  'DRIVER',
];

// `/users` returns the linked driver as `driver`, not the `/auth/me` fields.
export interface UserAccount extends Omit<
  AuthUser,
  'driverId' | 'assignedVehicleId'
> {
  isActive: boolean;
  canApproveJobOrders: boolean;
  email: string | null;
  driver: { id: string; name: string } | null;
}

export const userKeys = {
  lists: ['users', 'list'] as const,
  list: (query: string) => ['users', 'list', query] as const,
  detail: (id: string) => ['users', 'detail', id] as const,
};

export function usersQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  const q = input.get('q')?.trim().slice(0, 100);
  if (q) query.set('q', q);
  const role = userRoles.find((option) => option === input.get('role'));
  if (role) query.set('role', role);
  for (const key of ['isActive', 'canApproveJobOrders']) {
    const value = input.get(key);
    if (value === 'true' || value === 'false') query.set(key, value);
  }
  const sort = input.get('sort');
  if (sort && /^(lastName|username|createdAt):(asc|desc)$/.test(sort))
    query.set('sort', sort);
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = usersPageSizes.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  return query;
}

export function usersUrl(query: string): string {
  return query ? '/users?' + query : '/users';
}

export function listUsers(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<UserAccount>(usersUrl(query), { signal });
}

export function userUrl(id: string): string {
  return '/users/' + encodeURIComponent(id);
}
