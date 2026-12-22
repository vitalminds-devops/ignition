import { getBrowserApi } from '@/lib/api-client';

export const driversPath = '/drivers';
export const driversPageSizes = [10, 20, 50, 100] as const;

export type LicenseType = 'PROFESSIONAL' | 'NON_PROFESSIONAL';
export type LicenseStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';

export const licenseTypeLabels: Record<LicenseType, string> = {
  PROFESSIONAL: 'Professional',
  NON_PROFESSIONAL: 'Non-professional',
};

export const licenseStatusLabels: Record<LicenseStatus, string> = {
  VALID: 'Valid',
  EXPIRING_SOON: 'Expiring soon',
  EXPIRED: 'Expired',
};

interface NamedRef {
  id: string;
  name: string;
}

export interface FileRef {
  id: string;
  category: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  hasThumbnail: boolean;
}

/**
 * `birthdate`, `contactNumber`, and the license images are present only for
 * roles that may read them; other roles get a masked `licenseNumber`.
 */
export interface Driver {
  id: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  birthdate?: string;
  contactNumber?: string;
  partner: NamedRef | null;
  licenseNumber: string;
  licenseType: LicenseType;
  licenseIssuedOn: string | null;
  licenseExpiresOn: string;
  licenseStatus: LicenseStatus;
  licenseFront?: FileRef | null;
  licenseBack?: FileRef | null;
  isActive: boolean;
  currentVehicle: {
    id: string;
    plateNumber: string;
    brand: string;
    model: string;
  } | null;
  linkedUserId: string | null;
  anonymizedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const driverKeys = {
  lists: ['drivers', 'list'] as const,
  list: (query: string) => ['drivers', 'list', query] as const,
  detail: (id: string) => ['drivers', 'detail', id] as const,
  history: (id: string) => ['drivers', 'history', id] as const,
  licenses: (id: string) => ['drivers', 'licenses', id] as const,
};

const SORT_PATTERN = /^(lastName|licenseExpiresOn):(asc|desc)$/;
const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
const LICENSE_STATUSES: LicenseStatus[] = ['VALID', 'EXPIRING_SOON', 'EXPIRED'];

/** The URL's search params, kept to what `GET /drivers` accepts. */
export function driversQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  const q = input.get('q')?.trim().slice(0, 100);
  if (q) query.set('q', q);
  const isActive = input.get('isActive');
  if (isActive === 'true' || isActive === 'false')
    query.set('isActive', isActive);
  const licenseStatus = LICENSE_STATUSES.find(
    (value) => value === input.get('licenseStatus'),
  );
  if (licenseStatus) query.set('licenseStatus', licenseStatus);
  const partnerId = input.get('partnerId');
  if (partnerId && UUID_PATTERN.test(partnerId))
    query.set('partnerId', partnerId);
  const sort = input.get('sort');
  if (sort && SORT_PATTERN.test(sort)) query.set('sort', sort);
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = driversPageSizes.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  return query;
}

export function driverUrl(id: string): string {
  return driversPath + '/' + encodeURIComponent(id);
}

/** "Juan D. Cruz", the app's person-name style. */
export function driverName({
  firstName,
  middleName,
  lastName,
}: Pick<Driver, 'firstName' | 'middleName' | 'lastName'>): string {
  const initial = middleName?.trim().charAt(0);
  return [firstName, initial && initial + '.', lastName]
    .filter(Boolean)
    .join(' ');
}

export function listDrivers(query: string, signal?: AbortSignal) {
  return getBrowserApi().list<Driver>(
    query ? driversPath + '?' + query : driversPath,
    { signal },
  );
}

export function getDriver(id: string, signal?: AbortSignal) {
  return getBrowserApi().request<Driver>(driverUrl(id), { signal });
}

/** A license entry (US-47); the current one (BR-41) drives the driver's expiry. */
export interface DriverLicense {
  id: string;
  driverId: string;
  expiresOn: string;
  isCurrent: boolean;
  front: FileRef | null;
  back: FileRef | null;
  createdBy: NamedRef | null;
  createdAt: string;
  voidReason: string | null;
  voidedAt: string | null;
  voidedBy: NamedRef | null;
}

const LICENSES_PAGE_SIZE = 20;

export function driverLicensesUrl(driverId: string): string {
  return driverUrl(driverId) + '/licenses';
}

export function driverLicenseUrl(licenseId: string): string {
  return '/driver-licenses/' + encodeURIComponent(licenseId);
}

export function listDriverLicenses(
  driverId: string,
  signal?: AbortSignal,
  page = 1,
) {
  const query = new URLSearchParams({ pageSize: String(LICENSES_PAGE_SIZE) });
  if (page > 1) query.set('page', String(page));
  return getBrowserApi().list<DriverLicense>(
    `${driverLicensesUrl(driverId)}?${query}`,
    { signal },
  );
}
