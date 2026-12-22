import { formatPersonName } from '#src/audit/audit.service.js';
import { maskPersonalValue } from '#src/audit/audit-diff.js';
import type { ReportType } from '#src/authz/subjects.js';
import { INSPECTION_ITEMS } from '#src/checklists/checklists.schemas.js';
import { manilaTimestampRange } from '#src/common/date-range.js';
import { fromDay, toDay } from '#src/compliance/compliance-view.js';
import { fuelEfficiency } from '#src/fuel/fuel-efficiency.js';
import { pricePerLiter } from '#src/fuel/fuel-rules.js';
import { fuelEntrySelect } from '#src/fuel/fuel-view.js';
import { Prisma } from '#src/generated/prisma/client.js';
import { NO_COMPLIANCE } from '#src/vehicles/vehicle-compliance.registry.js';
import type { VehicleComplianceRegistry } from '#src/vehicles/vehicle-compliance.registry.js';
import { effectiveStatus } from '#src/vehicles/vehicle-status.js';
import { vehicleSelect } from '#src/vehicles/vehicle-view.js';

export type ReportFilters = { from?: string; to?: string; vehicleId?: string };
type Cell = string | number | boolean | null | undefined;
export type ReportSheet = {
  name: string;
  headers: string[];
  load: (take: number, skip?: number) => Promise<Cell[][]>;
};

const person = {
  select: { firstName: true, middleName: true, lastName: true },
} as const;
const plate = { select: { plateNumber: true } } as const;
const name = { select: { name: true } } as const;
const manilaTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Manila',
  dateStyle: 'short',
  timeStyle: 'medium',
});

function dateOnly(value?: Date | null) {
  return value ? toDay(value) : null;
}

function time(value?: Date | null) {
  return value ? manilaTime.format(value) : null;
}

function amount(value?: Prisma.Decimal | null, places = 2) {
  if (value == null) return null;
  // Excel stores up to 15 significant digits in numeric cells.
  return value.precision() <= 15
    ? Number(value.toFixed(places))
    : value.toFixed(places);
}

function personName(value?: Parameters<typeof formatPersonName>[0] | null) {
  return value && formatPersonName(value);
}

export function reportSheets(
  db: Prisma.TransactionClient,
  registry: VehicleComplianceRegistry,
  type: ReportType,
  filters: ReportFilters,
  showPersonal: boolean,
): ReportSheet[] {
  const { from, to, vehicleId } = filters;
  const dates = {
    gte: from ? fromDay(from) : undefined,
    lte: to ? fromDay(to) : undefined,
  };
  const timestamps = manilaTimestampRange(filters);
  const ranged = Boolean(from || to);
  const summary = type === 'vehicle-summary';
  const jobWhere = { vehicleId, dateRequested: dates };
  const movementWhere: Prisma.StockMovementWhereInput = {
    movementDate: dates,
    ...(vehicleId && { OR: [{ vehicleId }, { jobOrder: { vehicleId } }] }),
  };
  const plateFilter = { id: vehicleId };
  const redact = (value: string | null | undefined) =>
    value && (showPersonal ? value : maskPersonalValue(value));

  const sheets: Record<
    Exclude<ReportType, 'vehicle-summary'>,
    ReportSheet[]
  > = {
    vehicles: [
      {
        name: 'Vehicles',
        headers: [
          'Plate number',
          'Ownership',
          'Brand',
          'Model',
          'Company',
          'Category',
          'Partner',
          'Status',
          'Current driver',
          'Registration number',
          'Registration expires',
          'Insurance reference',
          'Insurance expires',
          'MV number',
          'OR number',
          'Top load',
          'Owner',
          'Owner department',
        ],
        async load(take, skip = 0) {
          const vehicles = await db.vehicle.findMany({
            where: {
              ...plateFilter,
              createdAt: summary ? undefined : timestamps,
            },
            orderBy: [{ plateKey: 'asc' }, { id: 'asc' }],
            take,
            skip,
            select: {
              ...vehicleSelect,
              compliancePeriods: {
                where: { status: 'ACTIVE' },
                orderBy: [{ endDate: 'desc' }, { id: 'asc' }],
                distinct: ['type'],
                select: { type: true, referenceNumber: true, endDate: true },
              },
            },
          });
          return vehicles.map((vehicle) => {
            const registration = vehicle.compliancePeriods.find(
              ({ type }) => type === 'REGISTRATION',
            );
            const insurance = vehicle.compliancePeriods.find(
              ({ type }) => type === 'INSURANCE',
            );
            const owner = [
              vehicle.ownerFirstName,
              vehicle.ownerMiddleName,
              vehicle.ownerLastName,
            ]
              .filter(Boolean)
              .join(' ');
            return [
              vehicle.plateNumber,
              vehicle.ownership,
              vehicle.brand,
              vehicle.model,
              vehicle.company?.name,
              vehicle.category?.name,
              vehicle.partner?.name,
              effectiveStatus(vehicle),
              personName(vehicle.assignments.at(0)?.driver),
              registration?.referenceNumber,
              dateOnly(registration?.endDate),
              insurance?.referenceNumber,
              dateOnly(insurance?.endDate),
              vehicle.mvNumber,
              vehicle.orNumber,
              vehicle.hasTopLoad,
              redact(owner),
              vehicle.ownerDepartment?.name,
            ];
          });
        },
      },
    ],
    compliance: [
      {
        name: 'Compliance',
        headers: [
          'Plate number',
          'Overall status',
          'Registration status',
          'Registration expires',
          'Insurance status',
          'Insurance expires',
          'Top load status',
          'Top load expires',
        ],
        async load(take, skip = 0) {
          const filterExpiry = !summary && ranged;
          const where: Prisma.VehicleWhereInput = {
            ...plateFilter,
            ownership: 'COMPANY',
            ...(filterExpiry && {
              compliancePeriods: { some: { status: 'ACTIVE', endDate: dates } },
            }),
          };
          const matchesDay = (day: string | null) =>
            day !== null && (!from || day >= from) && (!to || day <= to);
          // Rows are filtered after loading, so skip counts output rows.
          // shortcut: each page re-reads the skipped rows; fine for a few hundred company vehicles, switch to a returned cursor if the fleet reaches tens of thousands.
          const wanted = skip + take;
          const rows: Cell[][] = [];
          const batchSize = filterExpiry ? Math.min(wanted, 1_000) : wanted;
          let cursor: string | undefined;
          do {
            const vehicles = await db.vehicle.findMany({
              where,
              select: { id: true, plateNumber: true },
              orderBy: [{ plateKey: 'asc' }, { id: 'asc' }],
              take: batchSize,
              ...(cursor && { cursor: { id: cursor }, skip: 1 }),
            });
            const states = await registry.getCompliance(
              vehicles.map(({ id }) => id),
              db,
            );
            for (const { id, plateNumber } of vehicles) {
              const state = states.get(id) ?? NO_COMPLIANCE;
              const { registration, insurance, topLoad } = state;
              if (
                filterExpiry &&
                !matchesDay(registration.endDate) &&
                !matchesDay(insurance.endDate) &&
                !matchesDay(topLoad.endDate)
              )
                continue;
              rows.push([
                plateNumber,
                state.overall,
                registration.status,
                registration.endDate,
                insurance.status,
                insurance.endDate,
                topLoad.status,
                topLoad.endDate,
              ]);
              if (rows.length === wanted) return rows.slice(skip);
            }
            cursor =
              vehicles.length === batchSize ? vehicles.at(-1)?.id : undefined;
          } while (cursor);
          return rows.slice(skip);
        },
      },
    ],
    drivers: [
      {
        name: 'Drivers',
        headers: [
          'Driver',
          'Partner',
          'Birthdate',
          'Contact number',
          'License number',
          'License type',
          'License issued',
          'License expires',
          'Active',
        ],
        async load(take, skip = 0) {
          const drivers = await db.driver.findMany({
            where: {
              createdAt: summary ? undefined : timestamps,
              ...(vehicleId && {
                OR: [
                  {
                    assignments: {
                      some: {
                        vehicleId,
                        startedAt: summary ? timestamps : undefined,
                      },
                    },
                  },
                  { fuelEntries: { some: { vehicleId, purchaseDate: dates } } },
                  { jobOrders: { some: jobWhere } },
                  {
                    checklists: { some: { vehicleId, startedAt: timestamps } },
                  },
                  { carWashes: { some: { vehicleId, washDate: dates } } },
                ],
              }),
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
            take,
            skip,
            select: {
              ...person.select,
              partner: name,
              birthdate: true,
              contactNumber: true,
              licenseNumber: true,
              licenseType: true,
              licenseIssuedOn: true,
              licenseExpiresOn: true,
              isActive: true,
              anonymizedAt: true,
            },
          });
          return drivers.map((driver) => [
            formatPersonName(driver),
            driver.partner?.name,
            driver.anonymizedAt ? null : redact(dateOnly(driver.birthdate)),
            driver.anonymizedAt ? null : redact(driver.contactNumber),
            driver.anonymizedAt ? null : redact(driver.licenseNumber),
            driver.anonymizedAt ? null : driver.licenseType,
            driver.anonymizedAt ? null : dateOnly(driver.licenseIssuedOn),
            driver.anonymizedAt ? null : dateOnly(driver.licenseExpiresOn),
            driver.isActive,
          ]);
        },
      },
    ],
    assignments: [
      {
        name: 'Assignments',
        headers: [
          'Plate number',
          'Driver',
          'Started at (Manila)',
          'Started by',
          'Ended at (Manila)',
          'Ended by',
          'End reason',
        ],
        async load(take, skip = 0) {
          const rows = await db.assignment.findMany({
            where: { vehicleId, startedAt: timestamps },
            orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
            take,
            skip,
            include: {
              vehicle: plate,
              driver: person,
              startedBy: person,
              endedBy: person,
            },
          });
          return rows.map((row) => [
            row.vehicle.plateNumber,
            formatPersonName(row.driver),
            time(row.startedAt),
            formatPersonName(row.startedBy),
            time(row.endedAt),
            personName(row.endedBy),
            row.endReason,
          ]);
        },
      },
    ],
    'fuel-entries': [
      {
        name: 'Fuel entries',
        headers: [
          'Purchase date',
          'Consumer type',
          'Vehicle',
          'Container',
          'Odometer (km)',
          'PO number',
          'PO amount (PHP)',
          'Actual amount (PHP)',
          'Liters',
          'Price per liter (PHP)',
          'Sales invoice',
          'Fuel station',
          'Department',
          'Site area',
          'Driver',
          'Note',
        ],
        async load(take, skip = 0) {
          const rows = await db.fuelEntry.findMany({
            where: { vehicleId, purchaseDate: dates },
            orderBy: [
              { purchaseDate: 'desc' },
              { createdAt: 'desc' },
              { id: 'asc' },
            ],
            take,
            skip,
            select: fuelEntrySelect,
          });
          return rows.map((row) => [
            dateOnly(row.purchaseDate),
            row.consumerType,
            row.vehicle?.plateNumber,
            row.container?.name,
            amount(row.odometer, 1),
            row.poNumber,
            amount(row.poAmount),
            amount(row.actualAmount),
            amount(row.liters, 3),
            amount(
              new Prisma.Decimal(pricePerLiter(row.actualAmount, row.liters)),
            ),
            row.salesInvoice,
            row.fuelStation.name,
            row.department.name,
            row.siteArea.name,
            personName(row.driver),
            row.note,
          ]);
        },
      },
      {
        name: 'Fuel efficiency',
        headers: [
          'Plate number',
          'Distance (km)',
          'Liters used for efficiency',
          'Km per liter',
        ],
        async load(take, skip = 0) {
          const rows = await db.vehicle.findMany({
            where: {
              ...plateFilter,
              fuelEntries: { some: { purchaseDate: dates } },
            },
            select: { id: true, plateNumber: true },
            orderBy: [{ plateKey: 'asc' }, { id: 'asc' }],
            take,
            skip,
          });
          if (rows.length < 1) return [];
          const efficiency = new Map(
            (await fuelEfficiency(db, filters)).map((row) => [
              row.vehicleId,
              row,
            ]),
          );
          return rows.map(({ id, plateNumber }) => {
            const measured = efficiency.get(id);
            return [
              plateNumber,
              amount(measured?.distance, 1),
              amount(measured?.liters, 3),
              measured && !measured.liters.isZero()
                ? amount(measured.distance.div(measured.liters))
                : null,
            ];
          });
        },
      },
    ],
    'job-orders': [
      {
        name: 'Job orders',
        headers: [
          'Job order',
          'Plate number',
          'Requested date',
          'Service type',
          'Status',
          'Approval status',
          'Approver',
          'Approved at (Manila)',
          'Receipt count',
          'Driver',
          'Mechanic',
          'Odometer (km)',
          'Complaint',
          'Diagnosis',
          'Work performed',
          'Materials cost (PHP)',
          'Other cost (PHP)',
          'Total cost (PHP)',
          'Remarks',
          'Started date',
          'Completed date',
        ],
        async load(take, skip = 0) {
          const rows = await db.jobOrder.findMany({
            where: jobWhere,
            orderBy: [{ dateRequested: 'desc' }, { id: 'asc' }],
            take,
            skip,
            include: {
              vehicle: plate,
              driver: person,
              mechanic: person,
              approvedBy: person,
              _count: { select: { receipts: true } },
            },
          });
          return rows.map((row) => [
            row.number,
            row.vehicle.plateNumber,
            dateOnly(row.dateRequested),
            row.serviceType,
            row.status,
            row.approvedAt
              ? 'Approved'
              : row.status === 'FOR_APPROVAL'
                ? 'Awaiting approval'
                : 'Not approved',
            personName(row.approvedBy),
            time(row.approvedAt),
            row._count.receipts,
            personName(row.driver),
            personName(row.mechanic),
            amount(row.odometer, 1),
            row.complaint,
            row.diagnosis,
            row.workDescription,
            amount(row.materialsCost),
            amount(row.otherCost),
            amount(row.totalCost),
            row.remarks,
            dateOnly(row.dateStarted),
            dateOnly(row.dateCompleted),
          ]);
        },
      },
    ],
    'job-orders-with-materials': [
      {
        name: 'Materials',
        headers: [
          'Job order',
          'Plate number',
          'Requested date',
          'Status',
          'Line',
          'Part code',
          'Description',
          'Quantity',
          'Unit',
          'Unit price (PHP)',
          'Line total (PHP)',
          'Remarks',
        ],
        async load(take, skip = 0) {
          const rows = await db.jobOrderMaterial.findMany({
            where: { jobOrder: jobWhere },
            orderBy: [
              { jobOrder: { dateRequested: 'desc' } },
              { jobOrderId: 'asc' },
              { lineNo: 'asc' },
            ],
            take,
            skip,
            include: {
              jobOrder: {
                select: {
                  number: true,
                  status: true,
                  dateRequested: true,
                  vehicle: plate,
                },
              },
              sparePart: { select: { code: true } },
            },
          });
          return rows.map((row) => [
            row.jobOrder.number,
            row.jobOrder.vehicle.plateNumber,
            dateOnly(row.jobOrder.dateRequested),
            row.jobOrder.status,
            row.lineNo,
            row.sparePart?.code,
            row.description,
            amount(row.quantity),
            row.unit,
            amount(row.unitPrice),
            amount(row.lineTotal),
            row.remarks,
          ]);
        },
      },
    ],
    'spare-parts': [
      {
        name: 'Spare parts',
        headers: [
          'Part code',
          'Name',
          'Unit',
          'Source',
          'Condition',
          'Current stock',
          'Minimum stock',
          'Last unit price (PHP)',
          'Default vendor',
          'Active',
          'Remarks',
        ],
        async load(take, skip = 0) {
          const rows = await db.sparePart.findMany({
            where: {
              createdAt: vehicleId ? undefined : timestamps,
              ...(vehicleId && {
                OR: [
                  { movements: { some: movementWhere } },
                  { jobOrderMaterials: { some: { jobOrder: jobWhere } } },
                ],
              }),
            },
            orderBy: [{ code: 'asc' }, { id: 'asc' }],
            take,
            skip,
            include: { defaultVendor: name },
          });
          return rows.map((row) => [
            row.code,
            row.name,
            row.unit,
            row.source,
            row.condition,
            amount(row.currentStock),
            amount(row.minimumStock),
            amount(row.lastUnitPrice),
            row.defaultVendor?.name,
            row.isActive,
            row.remarks,
          ]);
        },
      },
    ],
    'stock-ledger': [
      {
        name: 'Stock ledger',
        headers: [
          'Movement date',
          'Part code',
          'Part name',
          'Type',
          'Quantity change',
          'Stock after',
          'Unit price (PHP)',
          'Vendor',
          'Plate number',
          'Job order',
          'Reference',
          'Reason',
          'Recorded by',
        ],
        async load(take, skip = 0) {
          const rows = await db.stockMovement.findMany({
            where: movementWhere,
            orderBy: [
              { movementDate: 'desc' },
              { createdAt: 'desc' },
              { id: 'asc' },
            ],
            take,
            skip,
            include: {
              sparePart: { select: { name: true, code: true } },
              vendor: name,
              vehicle: plate,
              jobOrder: { select: { number: true, vehicle: plate } },
              createdBy: person,
            },
          });
          return rows.map((row) => [
            dateOnly(row.movementDate),
            row.sparePart.code,
            row.sparePart.name,
            row.type,
            amount(row.quantityChange),
            amount(row.stockAfter),
            amount(row.unitPrice),
            row.vendor?.name,
            row.vehicle?.plateNumber ?? row.jobOrder?.vehicle.plateNumber,
            row.jobOrder?.number,
            row.reference,
            row.reason,
            formatPersonName(row.createdBy),
          ]);
        },
      },
    ],
    checklists: [
      {
        name: 'Checklists',
        headers: [
          'Started at (Manila)',
          'Plate number',
          'Driver',
          'Origin',
          'Destination',
          'Status',
          'Flagged',
          'Completed at (Manila)',
          'Odometer in (km)',
          'Odometer out (km)',
          'Distance (km)',
          ...INSPECTION_ITEMS.map(
            (item) => item[0].toUpperCase() + item.slice(1),
          ),
          'Remarks',
          'Comments',
        ],
        async load(take, skip = 0) {
          const rows = await db.checklist.findMany({
            where: { vehicleId, startedAt: timestamps },
            orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
            take,
            skip,
            include: {
              vehicle: plate,
              driver: person,
              originSite: name,
              destinationSite: name,
            },
          });
          return rows.map((row) => [
            time(row.startedAt),
            row.vehicle.plateNumber,
            formatPersonName(row.driver),
            row.originSite.name,
            row.destinationSite.name,
            row.status,
            row.hasIssues,
            time(row.completedAt),
            amount(row.odometerIn, 1),
            amount(row.odometerOut, 1),
            amount(row.distance, 1),
            ...INSPECTION_ITEMS.map((item) => row[item]),
            row.remarks,
            row.comments,
          ]);
        },
      },
    ],
    'car-washes': [
      {
        name: 'Car washes',
        headers: [
          'Wash date',
          'Plate number',
          'Driver',
          'Location',
          'Notes',
          'Recorded by',
        ],
        async load(take, skip = 0) {
          const rows = await db.carWash.findMany({
            where: { vehicleId, washDate: dates },
            orderBy: [{ washDate: 'desc' }, { id: 'asc' }],
            take,
            skip,
            include: { vehicle: plate, driver: person, createdBy: person },
          });
          return rows.map((row) => [
            dateOnly(row.washDate),
            row.vehicle.plateNumber,
            formatPersonName(row.driver),
            row.location,
            row.notes,
            formatPersonName(row.createdBy),
          ]);
        },
      },
    ],
  };
  if (type === 'vehicle-summary') return Object.values(sheets).flat();
  return type === 'job-orders-with-materials'
    ? [...sheets['job-orders'], ...sheets[type]]
    : sheets[type];
}
