import type { Money } from '@/features/fuel/api';
import type { VehicleStatus } from '@/features/vehicles/api';

type FuelTotal = { liters: string; spend: Money };
type Person = { id: string; name: string };
type Vehicle = {
  id: string;
  plateNumber: string;
  brand: string;
  model: string;
};
type ComplianceStatus = 'COMPLIANT' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';

export interface DashboardSections {
  fleet: { byStatus: Record<VehicleStatus, number>; total: number } | null;
  compliance: {
    counts: Record<ComplianceStatus, number>;
    upcoming: {
      kind: 'REGISTRATION' | 'INSURANCE' | 'TOP_LOAD' | 'DRIVER_LICENSE';
      dueDate: string;
      recordId: string;
      vehicle: Vehicle | null;
      driver: Person | null;
    }[];
  } | null;
  jobOrders: {
    awaitingApproval: number;
    awaitingMyApproval: number;
    inProgress: number;
    onHold: number;
  } | null;
  checklists: { flagged: number; overdue: number } | null;
  fuel: {
    vehicles: FuelTotal;
    containers: FuelTotal;
    averagePricePerLiter: Money | null;
    fleetKmPerLiter: string | null;
    topVehicles: (FuelTotal & { vehicle: Vehicle })[];
  } | null;
  lowStockParts:
    | {
        id: string;
        code: string;
        name: string;
        currentStock: string;
        minimumStock: string;
      }[]
    | null;
  recentActivity:
    | {
        id: string;
        actor: Person | null;
        description: string;
        createdAt: string;
      }[]
    | null;
}

export type DashboardData = DashboardSections & {
  from: string;
  to: string;
  sectionErrors?: (keyof DashboardSections)[];
};
