import { formatPersonName } from '#src/audit/audit.service.js';
import { toDay } from '#src/compliance/compliance-view.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { pricePerLiter } from './fuel-rules.js';

const namedRef = { select: { id: true, name: true } } as const;

export const fuelEntrySelect = {
  id: true,
  purchaseDate: true,
  consumerType: true,
  vehicleId: true,
  containerId: true,
  vehicle: {
    select: { id: true, plateNumber: true, brand: true, model: true },
  },
  container: namedRef,
  odometer: true,
  poNumber: true,
  poAmount: true,
  actualAmount: true,
  liters: true,
  salesInvoice: true,
  fuelStation: namedRef,
  department: namedRef,
  siteArea: namedRef,
  driver: {
    select: { id: true, firstName: true, middleName: true, lastName: true },
  },
  note: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.FuelEntrySelect;

export type FuelEntryRecord = Prisma.FuelEntryGetPayload<{
  select: typeof fuelEntrySelect;
}>;

export interface Money {
  amount: string;
  currency: 'PHP';
}

export function toMoney(amount: Prisma.Decimal | null): Money {
  return { amount: (amount ?? 0).toFixed(2), currency: 'PHP' };
}

export interface FuelEntryView {
  id: string;
  purchaseDate: string;
  consumerType: FuelEntryRecord['consumerType'];
  vehicle: FuelEntryRecord['vehicle'];
  container: { id: string; name: string } | null;
  odometer: string | null;
  poNumber: string;
  poAmount: Money;
  actualAmount: Money;
  liters: string;
  pricePerLiter: Money;
  salesInvoice: string | null;
  fuelStation: { id: string; name: string };
  department: { id: string; name: string };
  siteArea: { id: string; name: string };
  driver: { id: string; name: string } | null;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toFuelEntryView(record: FuelEntryRecord): FuelEntryView {
  return {
    id: record.id,
    purchaseDate: toDay(record.purchaseDate),
    consumerType: record.consumerType,
    vehicle: record.vehicle,
    container: record.container,
    odometer: record.odometer?.toFixed(1) ?? null,
    poNumber: record.poNumber,
    poAmount: toMoney(record.poAmount),
    actualAmount: toMoney(record.actualAmount),
    liters: record.liters.toFixed(3),
    pricePerLiter: {
      amount: pricePerLiter(record.actualAmount, record.liters),
      currency: 'PHP',
    },
    salesInvoice: record.salesInvoice,
    fuelStation: record.fuelStation,
    department: record.department,
    siteArea: record.siteArea,
    driver: record.driver && {
      id: record.driver.id,
      name: formatPersonName(record.driver),
    },
    note: record.note,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** The audited fields as plain values; decimals as strings. */
export function toFuelSnapshot(record: FuelEntryRecord) {
  return {
    purchaseDate: toDay(record.purchaseDate),
    consumerType: record.consumerType,
    vehicleId: record.vehicleId,
    containerId: record.containerId,
    odometer: record.odometer?.toFixed(1) ?? null,
    poNumber: record.poNumber,
    poAmount: record.poAmount.toFixed(2),
    actualAmount: record.actualAmount.toFixed(2),
    liters: record.liters.toFixed(3),
    salesInvoice: record.salesInvoice,
    fuelStationId: record.fuelStation.id,
    departmentId: record.department.id,
    siteAreaId: record.siteArea.id,
    driverId: record.driver?.id ?? null,
    note: record.note,
  };
}
