type Scope = 'IN_SCOPE' | 'DEFERRED_BY_SCOPE' | 'UNCLASSIFIED';

export interface LegacyRow {
  id: string;
}

interface Vehicle extends LegacyRow {
  ownership: number;
  detailCount: number;
  missingCategory: number;
}

interface Driver extends LegacyRow {
  missingFront: number;
  missingBack: number;
  invalidIssuedDay: number;
  invalidExpiryDay: number;
  reversedLicenseDates: number;
}

interface VehicleChild extends LegacyRow {
  vehicleId: string;
}

interface Compliance extends VehicleChild {
  missingDocument: number;
  voided: number;
}

interface OrderChild extends LegacyRow {
  orderId: string;
}

export interface Snapshot {
  vehicles: Vehicle[];
  drivers: Driver[];
  insurance: Compliance[];
  registration: Compliance[];
  job_orders: VehicleChild[];
  job_order_materials: OrderChild[];
  jo_receipt: (OrderChild & { missingFile: number })[];
}

export const BUSINESS_TABLES = [
  'vehicles',
  'drivers',
  'insurance',
  'registration',
  'job_orders',
  'job_order_materials',
  'jo_receipt',
] as const satisfies readonly (keyof Snapshot)[];

type AttachmentKind =
  'licenseFront' | 'licenseBack' | 'insurance' | 'registration' | 'receipt';
type Check = [code: string, message: string, field?: string];

export interface Anomaly {
  code: string;
  message: string;
  severity: 'ERROR' | 'WARNING';
  sourceTable: string;
  legacyId: string;
  field?: string;
  blocking: boolean;
  resolutionRequired: boolean;
}

function classifyVehicle(ownership: number): Scope {
  if (ownership === 2) return 'IN_SCOPE';
  if (ownership === 1) return 'DEFERRED_BY_SCOPE';
  return 'UNCLASSIFIED';
}

export function summarizeInventory(snapshot: Snapshot) {
  const anomalies: Anomaly[] = [];
  const inventory = Object.fromEntries(
    BUSINESS_TABLES.map((table) => [
      table,
      {
        total: snapshot[table].length,
        inScope: 0,
        deferred: 0,
        unclassified: 0,
        inScopeIds: [] as string[],
        deferredIds: [] as string[],
        unclassifiedIds: [] as string[],
      },
    ]),
  );
  const attachments: Record<
    AttachmentKind,
    { references: number; missing: number }
  > = {
    licenseFront: { references: 0, missing: 0 },
    licenseBack: { references: 0, missing: 0 },
    insurance: { references: 0, missing: 0 },
    registration: { references: 0, missing: 0 },
    receipt: { references: 0, missing: 0 },
  };
  const vehicleScopes = new Map(
    snapshot.vehicles.map((row) => [row.id, classifyVehicle(row.ownership)]),
  );
  const orderScopes = new Map(
    snapshot.job_orders.map((row) => [
      row.id,
      vehicleScopes.get(row.vehicleId) ?? 'UNCLASSIFIED',
    ]),
  );

  function flag(
    table: keyof Snapshot,
    id: string,
    [code, message, field]: Check,
    blocking = true,
  ): void {
    anomalies.push({
      code,
      message,
      sourceTable: table,
      legacyId: id,
      field,
      severity: blocking ? 'ERROR' : 'WARNING',
      blocking,
      resolutionRequired: blocking,
    });
  }

  function account(
    table: keyof Snapshot,
    id: string,
    scope: Scope | undefined,
  ): boolean {
    const counts = inventory[table];
    if (scope === 'IN_SCOPE') {
      counts.inScope++;
      counts.inScopeIds.push(id);
      return true;
    }
    if (scope === 'DEFERRED_BY_SCOPE') {
      counts.deferred++;
      counts.deferredIds.push(id);
    } else {
      counts.unclassified++;
      counts.unclassifiedIds.push(id);
      if (!scope)
        flag(table, id, ['ORPHANED_PARENT', 'The source parent is missing.']);
    }
    return false;
  }

  function countAttachment(
    table: keyof Snapshot,
    id: string,
    kind: AttachmentKind,
    missing: number,
  ): void {
    if (missing) {
      attachments[kind].missing++;
      flag(table, id, [
        'ATTACHMENT_REFERENCE_MISSING',
        'A required attachment reference is empty.',
        kind,
      ]);
    } else {
      attachments[kind].references++;
    }
  }

  for (const row of snapshot.vehicles) {
    if (classifyVehicle(row.ownership) === 'UNCLASSIFIED') {
      flag('vehicles', row.id, [
        'UNKNOWN_OWNERSHIP',
        'The vehicle ownership code is outside the approved mapping.',
      ]);
    }
    if (!account('vehicles', row.id, vehicleScopes.get(row.id))) continue;
    if (row.detailCount === 0)
      flag('vehicles', row.id, [
        'COMPANY_DETAILS_MISSING',
        'Company vehicle details must be recovered.',
      ]);
    if (row.detailCount > 1)
      flag('vehicles', row.id, [
        'COMPANY_DETAILS_AMBIGUOUS',
        'Multiple company detail rows exist.',
      ]);
    if (row.missingCategory)
      flag('vehicles', row.id, [
        'COMPANY_CATEGORY_MISSING',
        'Company vehicles require a category.',
        'category',
      ]);
  }

  for (const row of snapshot.drivers) {
    account('drivers', row.id, 'IN_SCOPE');
    countAttachment('drivers', row.id, 'licenseFront', row.missingFront);
    countAttachment('drivers', row.id, 'licenseBack', row.missingBack);
    if (row.invalidIssuedDay)
      flag('drivers', row.id, [
        'LICENSE_ISSUE_DATE_INVALID',
        'Confirm the issue date from evidence.',
        'licenseIssuedOn',
      ]);
    if (row.invalidExpiryDay)
      flag('drivers', row.id, [
        'LICENSE_EXPIRY_DATE_INVALID',
        'Confirm the expiry date from evidence.',
        'licenseExpiresOn',
      ]);
    if (row.reversedLicenseDates)
      flag('drivers', row.id, [
        'LICENSE_DATE_ORDER',
        'Expiry must follow issuance.',
        'licenseExpiresOn',
      ]);
  }

  for (const table of ['insurance', 'registration'] as const) {
    for (const row of snapshot[table]) {
      if (!account(table, row.id, vehicleScopes.get(row.vehicleId))) continue;
      countAttachment(table, row.id, table, row.missingDocument);
      if (row.voided)
        flag(table, row.id, [
          'VOID_ATTRIBUTION_REQUIRED',
          'The destination requires a voiding actor, and this source stores only the deletion time.',
        ]);
    }
  }

  for (const row of snapshot.job_orders)
    account('job_orders', row.id, vehicleScopes.get(row.vehicleId));
  for (const row of snapshot.job_order_materials)
    account('job_order_materials', row.id, orderScopes.get(row.orderId));
  for (const row of snapshot.jo_receipt) {
    if (account('jo_receipt', row.id, orderScopes.get(row.orderId))) {
      countAttachment('jo_receipt', row.id, 'receipt', row.missingFile);
    }
  }

  return {
    inventory,
    attachments,
    anomalies,
    totals: {
      sourceBusinessTableRows: Object.values(inventory).reduce(
        (sum, row) => sum + row.total,
        0,
      ),
      inScopeBusinessRecords: Object.values(inventory).reduce(
        (sum, row) => sum + row.inScope,
        0,
      ),
      deferredBusinessRecords: Object.values(inventory).reduce(
        (sum, row) => sum + row.deferred,
        0,
      ),
      unclassifiedBusinessRecords: Object.values(inventory).reduce(
        (sum, row) => sum + row.unclassified,
        0,
      ),
      attachmentReferences: Object.values(attachments).reduce(
        (sum, row) => sum + row.references,
        0,
      ),
      missingAttachmentReferences: Object.values(attachments).reduce(
        (sum, row) => sum + row.missing,
        0,
      ),
    },
  };
}
