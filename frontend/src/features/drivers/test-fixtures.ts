import type { Driver } from './api';

/** A driver as Admins and Fleet Officers see it, with every field. */
export const fullDriver: Driver = {
  id: 'driver-1',
  firstName: 'Juan',
  middleName: 'Dela',
  lastName: 'Cruz',
  birthdate: '1990-05-20',
  contactNumber: '+639171234567',
  partner: null,
  licenseNumber: 'N01-23-456789',
  licenseType: 'PROFESSIONAL',
  licenseIssuedOn: '2024-01-10',
  licenseExpiresOn: '2034-01-10',
  licenseStatus: 'VALID',
  licenseFront: {
    id: 'file-front',
    category: 'LICENSE_IMAGE',
    originalName: 'front.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 2048,
    hasThumbnail: true,
  },
  licenseBack: {
    id: 'file-back',
    category: 'LICENSE_IMAGE',
    originalName: 'back.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 2048,
    hasThumbnail: true,
  },
  isActive: true,
  currentVehicle: null,
  linkedUserId: null,
  anonymizedAt: null,
  createdAt: '2026-11-24T01:30:00.000Z',
  updatedAt: '2026-11-24T01:30:00.000Z',
};

/** The same driver as a Maintenance Officer or Viewer gets it: restricted fields left out, license masked. */
export function maskedDriver(): Driver {
  const driver: Driver = { ...fullDriver, licenseNumber: '••••6789' };
  delete driver.birthdate;
  delete driver.contactNumber;
  delete driver.licenseFront;
  delete driver.licenseBack;
  return driver;
}
