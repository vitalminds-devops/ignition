import { getBrowserApi } from '@/lib/api-client';

export const lookupsPath = '/admin/lookups';
export const lookupTypes = [
  { value: 'DEPARTMENT', label: 'Departments' },
  { value: 'SITE_AREA', label: 'Site areas' },
  { value: 'CONTAINER', label: 'Containers' },
  { value: 'VEHICLE_COMPANY', label: 'Vehicle companies' },
  { value: 'PARTNER', label: 'Partners' },
  { value: 'VEHICLE_CATEGORY', label: 'Vehicle categories' },
  { value: 'FUEL_STATION', label: 'Fuel stations' },
] as const;

export type LookupType = (typeof lookupTypes)[number]['value'];

export interface LookupValue {
  id: string;
  type: LookupType;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

const MAX_PAGE_SIZE = 100;

export const lookupKeys = {
  all: ['lookups'] as const,
  list: (type: LookupType, activeOnly: boolean) =>
    ['lookups', type, activeOnly ? 'active' : 'all'] as const,
};

export function toLookupType(value: string | null): LookupType {
  return (
    lookupTypes.find((type) => type.value === value)?.value ??
    lookupTypes[0].value
  );
}

export function lookupsUrl(
  type: LookupType,
  activeOnly: boolean,
  page: number,
): string {
  const query = new URLSearchParams({
    type,
    pageSize: String(MAX_PAGE_SIZE),
    page: String(page),
  });
  if (activeOnly) query.set('isActive', 'true');
  return '/lookups?' + query.toString();
}

/** Every value of one list, across all pages, in sort order. */
export async function listAllLookups(
  type: LookupType,
  {
    activeOnly = false,
    signal,
  }: { activeOnly?: boolean; signal?: AbortSignal } = {},
): Promise<LookupValue[]> {
  const api = getBrowserApi();
  const first = await api.list<LookupValue>(lookupsUrl(type, activeOnly, 1), {
    signal,
  });
  if (first.meta.totalPages <= 1) return first.data;
  const rest = await Promise.all(
    Array.from({ length: first.meta.totalPages - 1 }, (_, offset) =>
      api.list<LookupValue>(lookupsUrl(type, activeOnly, offset + 2), {
        signal,
      }),
    ),
  );
  return [...first.data, ...rest.flatMap((page) => page.data)];
}

/** The values a picker offers: active ones only (BR-33). */
export function listActiveLookups(
  type: LookupType,
  signal?: AbortSignal,
): Promise<LookupValue[]> {
  return listAllLookups(type, { activeOnly: true, signal });
}

export function lookupUrl(id: string): string {
  return '/lookups/' + encodeURIComponent(id);
}
