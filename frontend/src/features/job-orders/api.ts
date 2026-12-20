import type { StatusTone, STATUS_ICONS } from '@/components/status-badge';
import { getBrowserApi } from '@/lib/api-client';

export const jobOrdersPath = '/job-orders';
export const jobOrderPageSizes = [10, 20, 50, 100] as const;

export const JOB_ORDER_STATUSES = {
  DRAFT: { label: 'Draft', tone: 'neutral', icon: 'draft' },
  FOR_APPROVAL: { label: 'For approval', tone: 'progress', icon: 'waiting' },
  APPROVED: { label: 'Approved', tone: 'done', icon: 'done' },
  IN_PROGRESS: { label: 'In progress', tone: 'progress', icon: 'progress' },
  ON_HOLD: { label: 'On hold', tone: 'warning', icon: 'pause' },
  COMPLETED: { label: 'Completed', tone: 'done', icon: 'done' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral', icon: 'off' },
} as const satisfies Record<
  string,
  { label: string; tone: StatusTone; icon: keyof typeof STATUS_ICONS }
>;
export type JobOrderStatus = keyof typeof JOB_ORDER_STATUSES;

export const SERVICE_TYPES = {
  REPAIR: 'Repair',
  MAINTENANCE: 'Maintenance',
} as const;
export type ServiceType = keyof typeof SERVICE_TYPES;

export interface Money {
  amount: string;
  currency: 'PHP';
}
interface PersonRef {
  id: string;
  name: string;
}

export interface JobOrderListItem {
  id: string;
  number: string;
  status: JobOrderStatus;
  serviceType: ServiceType;
  vehicle: { id: string; plateNumber: string; brand: string; model: string };
  mechanic: PersonRef | null;
  dateRequested: string;
  complaint: string;
  totalCost: Money;
  submittedAt: string | null;
  createdAt: string;
  approvalActions?: ('approve' | 'return')[];
}

export interface JobOrderMaterial {
  id: string;
  lineNo: number;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: Money;
  lineTotal: Money;
  sparePart: { id: string; code: string; name: string } | null;
  remarks: string | null;
}

export interface JobOrder extends JobOrderListItem {
  driver: PersonRef | null;
  sourceChecklistId: string | null;
  dateStarted: string | null;
  dateCompleted: string | null;
  odometer: string | null;
  diagnosis: string | null;
  workDescription: string | null;
  materials: JobOrderMaterial[];
  materialsCost: Money;
  otherCost: Money;
  remarks: string | null;
  returnNote: string | null;
  holdReason: string | null;
  cancelReason: string | null;
  createdBy: PersonRef;
  submittedBy: PersonRef | null;
  approvedBy: PersonRef | null;
  approvedAt: string | null;
  completedBy: PersonRef | null;
  completedAt: string | null;
  receiptCount: number;
  allowedActions: string[];
  updatedAt: string;
}

// Under the same root as the stock movement dialog's job order picker.
export const jobOrderKeys = {
  all: ['job-orders'] as const,
  lists: ['job-orders', 'list'] as const,
  list: (query: string) => ['job-orders', 'list', query] as const,
  detail: (id: string) => ['job-orders', 'detail', id] as const,
};

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SORT_PATTERN =
  /^(dateRequested|number|totalCost|submittedAt):(asc|desc)$/;

/** The URL's search params, kept to what `GET /job-orders` accepts. */
export function jobOrderQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  const isAwaiting = input.get('awaitingMyApproval') === 'true';
  if (isAwaiting) query.set('awaitingMyApproval', 'true');
  const q = input.get('q')?.trim().slice(0, 50);
  if (q) query.set('q', q);
  const status = input.get('status');
  if (!isAwaiting && status && status in JOB_ORDER_STATUSES)
    query.set('status', status);
  const serviceType = input.get('serviceType');
  if (serviceType && serviceType in SERVICE_TYPES)
    query.set('serviceType', serviceType);
  for (const key of ['vehicleId', 'mechanicId']) {
    const value = input.get(key);
    if (value && UUID_PATTERN.test(value)) query.set(key, value);
  }
  for (const key of ['from', 'to']) {
    const value = input.get(key);
    if (value && DAY_PATTERN.test(value)) query.set(key, value);
  }
  const sort = input.get('sort');
  if (sort && SORT_PATTERN.test(sort)) query.set('sort', sort);
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = jobOrderPageSizes.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  return query;
}

export function jobOrderUrl(id: string): string {
  return jobOrdersPath + '/' + encodeURIComponent(id);
}

export function listJobOrders(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<JobOrderListItem>(
    query ? jobOrdersPath + '?' + query : jobOrdersPath,
    { signal },
  );
}

export function getJobOrder(id: string, signal?: AbortSignal) {
  return getBrowserApi().request<JobOrder>(jobOrderUrl(id), { signal });
}
