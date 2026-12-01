import type { TripSummary } from '@/features/trips/api';
import { getBrowserApi } from '@/lib/api-client';

export const checklistsPath = '/checklists';
export const checklistsPageSizes = [10, 20, 50, 100] as const;

export const checklistKeys = {
  list: (query: string) => ['checklists', 'office', query] as const,
};

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['OPEN', 'COMPLETED'];

export function checklistUrl(id: string): string {
  return checklistsPath + '/' + encodeURIComponent(id);
}

/** The URL's search params, kept to what `GET /checklists` accepts. */
export function checklistsQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const key of ['vehicleId', 'driverId']) {
    const value = input.get(key);
    if (value && UUID_PATTERN.test(value)) query.set(key, value);
  }
  const status = input.get('status');
  if (status && STATUSES.includes(status)) query.set('status', status);
  for (const key of ['hasIssues', 'overdue'])
    if (input.get(key) === 'true') query.set(key, 'true');
  for (const key of ['from', 'to']) {
    const value = input.get(key);
    if (value && DAY_PATTERN.test(value)) query.set(key, value);
  }
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = checklistsPageSizes.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  if (input.get('sort') === 'startedAt:asc') query.set('sort', 'startedAt:asc');
  return query;
}

export function listChecklists(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<TripSummary>(
    query ? checklistsPath + '?' + query : checklistsPath,
    { signal },
  );
}
