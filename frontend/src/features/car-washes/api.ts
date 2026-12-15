import { z } from 'zod';
import type { FileRef } from '@/features/drivers/api';
import type { VehicleRef } from '@/features/trips/api';
import { getBrowserApi } from '@/lib/api-client';
import type { ApiPage } from '@/lib/api-client';

export const carWashesPath = '/car-washes';
export const driverWashPath = '/m/wash';
export const washPageSizes = [10, 20, 50, 100] as const;

interface NamedRef {
  id: string;
  name: string;
}

export interface CarWash {
  id: string;
  vehicle: VehicleRef;
  driver: NamedRef;
  washDate: string;
  location: string;
  notes: string | null;
  photo: FileRef;
  createdBy: NamedRef;
  createdAt: string;
  updatedAt: string;
}

export const carWashKeys = {
  lists: ['car-washes', 'list'] as const,
  list: (query: string) => ['car-washes', 'list', query] as const,
  detail: (id: string) => ['car-washes', 'detail', id] as const,
  vehicles: ['car-washes', 'vehicle-options'] as const,
};

export function carWashUrl(id: string): string {
  return carWashesPath + '/' + encodeURIComponent(id);
}

export function carWashesUrl(query: string): string {
  return query ? carWashesPath + '?' + query : carWashesPath;
}

export function listCarWashes(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<CarWash>(carWashesUrl(query), { signal });
}

export function getCarWash(id: string, signal?: AbortSignal) {
  return getBrowserApi().request<CarWash>(carWashUrl(id), { signal });
}

/** Fetch all picker pages, with a single request for fleets within the usual size. */
export async function loadWashOptions<T>(
  fetchPage: (page: number) => Promise<ApiPage<T>>,
): Promise<T[]> {
  const first = await fetchPage(1);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.meta.totalPages - 1) }, (_, index) =>
      fetchPage(index + 2),
    ),
  );
  return [...first.data, ...rest.flatMap(({ data }) => data)];
}

export function listWashVehicleOptions(signal?: AbortSignal) {
  return loadWashOptions((page) =>
    getBrowserApi().list<VehicleRef>(
      `${carWashesPath}/vehicle-options?pageSize=100&page=${page}`,
      { signal },
    ),
  );
}

export function carWashesQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const key of ['vehicleId', 'driverId']) {
    const value = z.uuid().safeParse(input.get(key));
    if (value.success) query.set(key, value.data);
  }
  const from = z.iso.date().safeParse(input.get('from'));
  const to = z.iso.date().safeParse(input.get('to'));
  if (from.success) query.set('from', from.data);
  if (to.success && (!from.success || from.data <= to.data))
    query.set('to', to.data);
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const size = washPageSizes.find(
    (value) => String(value) === input.get('pageSize'),
  );
  if (size && size !== 20) query.set('pageSize', String(size));
  if (input.get('sort') === 'washDate:asc') query.set('sort', 'washDate:asc');
  return query;
}

export function washVehicleLabel(vehicle: VehicleRef): string {
  return `${vehicle.plateNumber} · ${vehicle.brand} ${vehicle.model}`;
}
