import type { VehicleCompliance } from '@/features/compliance/api';
import { getBrowserApi } from '@/lib/api-client';

export const vehiclesPath = '/vehicles';
export const vehiclesPageSizes = [10, 20, 50, 100] as const;

export type VehicleOwnership = 'COMPANY' | 'PERSONAL';
export const vehicleStatuses = [
  'AVAILABLE',
  'ASSIGNED',
  'UNDER_REPAIR',
  'UNDER_MAINTENANCE',
  'OUT_OF_SERVICE',
  'FOR_DISPOSAL',
  'DISPOSED',
] as const;
export type VehicleStatus = (typeof vehicleStatuses)[number];

export const vehicleStatusLabels: Record<VehicleStatus, string> = {
  AVAILABLE: 'Available',
  ASSIGNED: 'Assigned',
  UNDER_REPAIR: 'Under repair',
  UNDER_MAINTENANCE: 'Under maintenance',
  OUT_OF_SERVICE: 'Out of service',
  FOR_DISPOSAL: 'For disposal',
  DISPOSED: 'Disposed',
};

interface NamedRef {
  id: string;
  name: string;
}

export interface Vehicle {
  id: string;
  ownership: VehicleOwnership;
  plateNumber: string;
  brand: string;
  model: string;
  company: NamedRef | null;
  category: NamedRef | null;
  partner: NamedRef | null;
  mvNumber: string | null;
  orNumber: string | null;
  hasTopLoad: boolean;
  owner: {
    firstName: string;
    middleName: string | null;
    lastName: string;
    department: NamedRef;
  } | null;
  status: VehicleStatus | null;
  manualStatusReason: string | null;
  currentDriver: NamedRef | null;
  compliance: VehicleCompliance | null;
  latestOdometer: string | null;
  createdAt: string;
  updatedAt: string;
}

export const vehicleKeys = {
  lists: ['vehicles', 'list'] as const,
  list: (query: string) => ['vehicles', 'list', query] as const,
  detail: (id: string) => ['vehicles', 'detail', id] as const,
  history: (id: string) => ['vehicles', 'history', id] as const,
  summary: (id: string, range: string) =>
    ['vehicles', 'summary', id, range] as const,
};

const FILTER_IDS = ['categoryId', 'companyId', 'partnerId'] as const;
const COMPLIANCE_VALUES = [
  'COMPLIANT',
  'EXPIRING_SOON',
  'EXPIRED',
  'MISSING',
] as const;
const SORT_PATTERN = /^(plateNumber|brand|status|updatedAt):(asc|desc)$/;
const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

/** The URL's search params, kept to what `GET /vehicles` accepts. */
export function vehiclesQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  if (input.get('ownership') === 'PERSONAL') query.set('ownership', 'PERSONAL');
  const q = input.get('q')?.trim().slice(0, 100);
  if (q) query.set('q', q);
  const status = vehicleStatuses.find((value) => value === input.get('status'));
  if (status && !query.has('ownership')) query.set('status', status);
  const compliance = COMPLIANCE_VALUES.find(
    (value) => value === input.get('compliance'),
  );
  if (compliance && !query.has('ownership'))
    query.set('compliance', compliance);
  for (const key of FILTER_IDS) {
    const value = input.get(key);
    if (value && UUID_PATTERN.test(value)) query.set(key, value);
  }
  const sort = input.get('sort');
  if (sort && SORT_PATTERN.test(sort)) query.set('sort', sort);
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = vehiclesPageSizes.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  return query;
}

export function vehiclesUrl(query: string): string {
  return query ? '/vehicles?' + query : '/vehicles';
}

export function vehicleUrl(id: string): string {
  return '/vehicles/' + encodeURIComponent(id);
}

export function listVehicles(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<Vehicle>(vehiclesUrl(query), { signal });
}

export function getVehicle(id: string, signal?: AbortSignal) {
  return getBrowserApi().request<Vehicle>(vehicleUrl(id), { signal });
}

export interface VehicleSummary {
  from: string | null;
  to: string | null;
  fuel: {
    entries: number;
    liters: string;
    spend: { amount: string; currency: 'PHP' };
    distance: string | null;
    kmPerLiter: string | null;
  };
  maintenance: {
    jobOrders: number;
    totalCost: { amount: string; currency: 'PHP' };
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The profile's `from` and `to`, kept to valid days. */
export function rangeQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  const values = new Map<string, string>();
  for (const key of ['from', 'to']) {
    const value = input.get(key);
    if (value && DAY.test(value)) values.set(key, value);
  }
  if (!values.has('from') && !values.has('to')) {
    const year = new Intl.DateTimeFormat('en', {
      year: 'numeric',
      timeZone: 'Asia/Manila',
    }).format(new Date());
    values.set('from', `${year}-01-01`);
    values.set('to', `${year}-12-31`);
  }
  for (const [key, value] of values) query.set(key, value);
  return query;
}

export function getVehicleSummary(
  id: string,
  range: string,
  signal?: AbortSignal,
) {
  return getBrowserApi().request<VehicleSummary>(
    `${vehicleUrl(id)}/summary${range ? '?' + range : ''}`,
    { signal },
  );
}
