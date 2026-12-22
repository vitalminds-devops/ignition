import { getBrowserApi } from '@/lib/api-client';
import { getPublicEnv } from '@/lib/env';

export type ComplianceType = 'REGISTRATION' | 'INSURANCE' | 'TOP_LOAD';
export type ComplianceStatus =
  | 'MISSING'
  | 'UPCOMING'
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'EXPIRED'
  | 'NOT_APPLICABLE';
export type OverallCompliance =
  'COMPLIANT' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';

export interface ComplianceState {
  status: ComplianceStatus;
  endDate: string | null;
  daysLeft: number | null;
}

export interface VehicleCompliance {
  overall: OverallCompliance;
  registration: ComplianceState;
  insurance: ComplianceState;
  /** NOT_APPLICABLE unless the vehicle has a top load (BR-40). */
  topLoad: ComplianceState;
}

export interface ComplianceRow extends VehicleCompliance {
  vehicle: { id: string; plateNumber: string; brand: string; model: string };
}

export interface CompliancePeriod {
  id: string;
  vehicleId: string;
  type: ComplianceType;
  referenceNumber: string;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'VOIDED';
  coverage: Exclude<ComplianceStatus, 'MISSING' | 'NOT_APPLICABLE'> | null;
  document: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
  };
  /** The CR; null for insurance, top load, and registration periods saved before the OR and CR split. */
  crDocument: CompliancePeriod['document'] | null;
  voidReason: string | null;
  voidedAt: string | null;
  voidedBy: { id: string; name: string } | null;
}

export const complianceTypeLabels: Record<ComplianceType, string> = {
  REGISTRATION: 'Registration',
  INSURANCE: 'Insurance',
  TOP_LOAD: 'Top load',
};

export const COMPLIANCE_TYPES = Object.keys(
  complianceTypeLabels,
) as ComplianceType[];

/** The vehicle's state for one type. */
export function stateOf(
  compliance: VehicleCompliance,
  type: ComplianceType,
): ComplianceState {
  if (type === 'REGISTRATION') return compliance.registration;
  return type === 'INSURANCE' ? compliance.insurance : compliance.topLoad;
}

export const complianceKeys = {
  board: (query: string) => ['compliance', 'board', query] as const,
  boards: ['compliance', 'board'] as const,
  periods: (vehicleId: string) => ['compliance', 'periods', vehicleId] as const,
  latestPeriods: (vehicleId: string) =>
    ['compliance', 'latest-periods', vehicleId] as const,
  latestPeriod: (vehicleId: string, type: ComplianceType) =>
    [...complianceKeys.latestPeriods(vehicleId), type] as const,
};

export const PERIODS_PAGE_SIZE = 100;

export function listComplianceBoard(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<ComplianceRow>(
    query ? '/compliance?' + query : '/compliance',
    { signal },
  );
}

export function listPeriods(vehicleId: string, signal?: AbortSignal, page = 1) {
  const query = new URLSearchParams({ pageSize: String(PERIODS_PAGE_SIZE) });
  if (page > 1) query.set('page', String(page));
  return getBrowserApi().list<CompliancePeriod>(
    `/vehicles/${encodeURIComponent(vehicleId)}/compliance-periods?${query}`,
    { signal },
  );
}

export async function latestActivePeriod(
  vehicleId: string,
  type: ComplianceType,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({
    type,
    status: 'ACTIVE',
    sort: 'startDate:desc',
    pageSize: '1',
  });
  const page = await getBrowserApi().list<CompliancePeriod>(
    `/vehicles/${encodeURIComponent(vehicleId)}/compliance-periods?${query}`,
    { signal },
  );
  return page.data[0] ?? null;
}

/** Original file attachment. The API checks access on the owning record. */
export function fileUrl(fileId: string): string {
  return (
    getPublicEnv().NEXT_PUBLIC_API_URL + '/files/' + encodeURIComponent(fileId)
  );
}

/** Inline image response for previews when the file has no generated thumbnail. */
export function filePreviewUrl(fileId: string): string {
  return fileUrl(fileId) + '/preview';
}
