import { getBrowserApi } from '@/lib/api-client';

export const fuelPath = '/fuel';
export const fuelApiPath = '/fuel-entries';
export const fuelPageSizes = [10, 20, 50, 100] as const;

export type ConsumerType = 'VEHICLE' | 'CONTAINER';

interface NamedRef {
  id: string;
  name: string;
}

export interface Money {
  amount: string;
  currency: 'PHP';
}

export interface FuelEntry {
  id: string;
  purchaseDate: string;
  consumerType: ConsumerType;
  vehicle: {
    id: string;
    plateNumber: string;
    brand: string;
    model: string;
  } | null;
  container: NamedRef | null;
  odometer: string | null;
  poNumber: string;
  poAmount: Money;
  actualAmount: Money;
  liters: string;
  pricePerLiter: Money;
  salesInvoice: string | null;
  fuelStation: NamedRef;
  department: NamedRef;
  siteArea: NamedRef;
  driver: NamedRef | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FuelTotals {
  liters: string;
  poAmount: Money;
  actualAmount: Money;
}

export const fuelKeys = {
  all: ['fuel'] as const,
  lists: ['fuel', 'list'] as const,
  list: (query: string) => ['fuel', 'list', query] as const,
  detail: (id: string) => ['fuel', 'detail', id] as const,
};

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SORT_PATTERN = /^(purchaseDate|actualAmount|liters):(asc|desc)$/;
export const FUEL_ID_FILTERS = [
  'vehicleId',
  'containerId',
  'departmentId',
  'siteAreaId',
  'fuelStationId',
  'driverId',
] as const;

/** The URL's search params, kept to what `GET /fuel-entries` accepts. */
export function fuelQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  const q = input.get('q')?.trim().slice(0, 50);
  if (q) query.set('q', q);
  const consumerType = input.get('consumerType');
  if (consumerType === 'VEHICLE' || consumerType === 'CONTAINER')
    query.set('consumerType', consumerType);
  for (const key of FUEL_ID_FILTERS) {
    const value = input.get(key);
    if (value && UUID_PATTERN.test(value)) query.set(key, value);
  }
  if (input.get('missingInvoice') === 'true')
    query.set('missingInvoice', 'true');
  for (const key of ['from', 'to']) {
    const value = input.get(key);
    if (value && DAY_PATTERN.test(value)) query.set(key, value);
  }
  const sort = input.get('sort');
  if (sort && SORT_PATTERN.test(sort)) query.set('sort', sort);
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = fuelPageSizes.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  return query;
}

export function fuelEntryUrl(id: string): string {
  return fuelApiPath + '/' + encodeURIComponent(id);
}

export function listFuelEntries(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<FuelEntry>(
    query ? fuelApiPath + '?' + query : fuelApiPath,
    { signal },
  );
}

export function getFuelEntry(id: string, signal?: AbortSignal) {
  return getBrowserApi().request<FuelEntry>(fuelEntryUrl(id), { signal });
}

/** "NBC 1234" or the container's name. */
export function consumerLabel(entry: FuelEntry): string {
  return entry.vehicle?.plateNumber ?? entry.container?.name ?? '—';
}
