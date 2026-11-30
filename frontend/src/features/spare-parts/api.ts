import { getBrowserApi } from '@/lib/api-client';
import type { MovementType } from './stock-rules';

export const partsPath = '/spare-parts';
export const partsKey = ['spare-parts'] as const;
export const ledgerKey = ['stock-movements'] as const;
export const units = { PIECES: 'Pieces', SET: 'Set', LITER: 'Liter' } as const;
export const sources = {
  IN_HOUSE: 'In house',
  PURCHASED: 'Purchased',
} as const;
export const conditions = {
  NEW: 'New',
  REFURBISHED: 'Refurbished',
  USED: 'Used',
  DAMAGED: 'Damaged',
} as const;

type Ref = { id: string; name: string };
type Money = { amount: string; currency: 'PHP' };
export interface SparePart {
  id: string;
  code: string;
  name: string;
  unit: keyof typeof units;
  source: keyof typeof sources;
  condition: keyof typeof conditions;
  minimumStock: string;
  currentStock: string;
  isLowStock: boolean;
  lastUnitPrice: Money | null;
  defaultVendor: Ref | null;
  remarks: string | null;
  isActive: boolean;
}
export interface StockMovement {
  id: string;
  sparePart: Ref & { code: string };
  type: MovementType;
  quantityChange: string;
  stockAfter: string;
  movementDate: string;
  unitPrice: Money | null;
  vendor: Ref | null;
  vehicle: {
    id: string;
    plateNumber: string;
    brand: string;
    model: string;
  } | null;
  jobOrder: { id: string; number: string } | null;
  reference: string | null;
  reason: string | null;
  createdBy: Ref;
}

export function partPath(id: string) {
  return partsPath + '/' + encodeURIComponent(id);
}

export async function allOptions<T>(
  path: string,
  filters: Record<string, string>,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ ...filters, pageSize: '100' });
  const api = getBrowserApi();
  const first = await api.list<T>(path + '?' + query.toString(), { signal });
  const rows = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page++) {
    query.set('page', String(page));
    rows.push(
      ...(await api.list<T>(path + '?' + query.toString(), { signal })).data,
    );
  }
  return rows;
}

export function listMovements(params: URLSearchParams, signal?: AbortSignal) {
  return getBrowserApi().list<StockMovement>(
    '/stock-movements?' + params.toString(),
    { signal },
  );
}

export async function allMovements(
  params: URLSearchParams,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams(params);
  query.set('pageSize', '100');
  const first = await listMovements(query, signal);
  const rows = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page++) {
    query.set('page', String(page));
    rows.push(...(await listMovements(query, signal)).data);
  }
  return rows;
}
