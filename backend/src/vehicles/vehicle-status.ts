import type {
  DerivedVehicleStatus,
  ManualVehicleStatus,
  VehicleOwnership,
} from '#src/generated/prisma/enums.js';

export type JobOrderServiceType = 'REPAIR' | 'MAINTENANCE';
export type VehicleStatus = DerivedVehicleStatus | ManualVehicleStatus;

/** What other modules report about a vehicle: its current driver, open job orders, and open trip. */
export interface VehicleActivity {
  hasCurrentDriver: boolean;
  hasOpenJobOrders?: boolean;
  hasOpenTrip?: boolean;
  openJobOrderTypes: readonly JobOrderServiceType[];
}

/** BR-07 below the manual status: repair > maintenance > assigned > available. */
export function deriveStatus({
  hasCurrentDriver,
  openJobOrderTypes,
}: VehicleActivity): DerivedVehicleStatus {
  if (openJobOrderTypes.includes('REPAIR')) return 'UNDER_REPAIR';
  if (openJobOrderTypes.includes('MAINTENANCE')) return 'UNDER_MAINTENANCE';
  return hasCurrentDriver ? 'ASSIGNED' : 'AVAILABLE';
}

/** The status people see: a manual status wins; personal vehicles have none (BR-07a). */
export function effectiveStatus(vehicle: {
  ownership: VehicleOwnership;
  manualStatus: ManualVehicleStatus | null;
  derivedStatus: DerivedVehicleStatus;
}): VehicleStatus | null {
  if (vehicle.ownership === 'PERSONAL') return null;
  return vehicle.manualStatus ?? vehicle.derivedStatus;
}

/** BR-05: plates compare uppercased, without spaces or dashes. */
export function toPlateKey(plateNumber: string): string {
  return plateNumber.toUpperCase().replace(/[\s-]+/g, '');
}
