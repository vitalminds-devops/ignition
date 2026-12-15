import type { LegacyReader } from './legacy.js';
import type { summarizeInventory } from './inventory.js';

type Ids = ReturnType<typeof summarizeInventory>['inventory'];
interface Timestamps {
  createdAt: string | null;
  updatedAt: string | null;
}
export interface AuditRows {
  vehicles: (Timestamps & {
    id: string;
    plate: string;
    brand: string;
    model: string;
    topLoad: number;
  })[];
  companyDetails: {
    id: string;
    vehicleId: string;
    companyId: string;
    category: string | null;
    partner: string | null;
    status: string;
    mvNumber: string;
    orNumber: string;
    insuranceNumber: string;
    registrationNumber: string;
  }[];
  drivers: (Timestamps & {
    id: string;
    firstName: string;
    middleName: string | null;
    lastName: string;
    birthdate: string;
    contact: string;
    partner: string | null;
    license: string;
    licenseType: string;
    issued: string | null;
    expires: string | null;
    status: string;
    userId: string | null;
  })[];
  compliance: (Timestamps & {
    id: string;
    table: 'insurance' | 'registration';
    vehicleId: string;
    start: string;
    end: string;
    voided: boolean;
    deletedAt?: string | null;
    userId: string | null;
  })[];
  orders: (Timestamps & {
    id: string;
    vehicleId: string;
    number: string;
    serviceType: string;
    status: string;
    approvalStatus: string;
    driverId: string | null;
    mechanicId: string | null;
    requestedBy: string | null;
    approvedBy: string | null;
    completedBy: string | null;
    requestedAt: string;
    startedAt: string | null;
    completedAt: string | null;
    approvedAt: string | null;
    complaint: string | null;
    odometer: string | null;
    materialsCost: string;
    otherCost: string;
    totalCost: string;
  })[];
  materials: (Timestamps & {
    id: string;
    orderId: string;
    line: string;
    description: string;
    quantity: string;
    unit: string;
    unitPrice: string;
    total: string;
    remarks: string | null;
  })[];
  receipts: {
    id: string;
    orderId: string;
    uploadedBy: string | null;
    createdAt: string;
    originalName: string;
    size: string;
  }[];
  companyIds: string[];
  mechanicIds: string[];
  users: { id: string; department: string | null }[];
  departments: { id: string; name: string }[];
}

function uniqueValues(values: (string | null)[]): string[] {
  return Array.from(
    new Set(values.filter((value): value is string => Boolean(value))),
  );
}

export async function extractAuditRows(
  read: LegacyReader,
  inventory: Ids,
): Promise<AuditRows> {
  function scoped<T>(sql: string, ids: string[]): Promise<T[]> {
    return ids.length ? read<T>(sql, [ids]) : Promise.resolve([]);
  }
  const vehicles = await scoped<AuditRows['vehicles'][number]>(
    `
    SELECT CAST(id AS CHAR) AS id, plate_number AS plate, brand, model, has_top_load AS topLoad,
      created_at AS createdAt, updated_at AS updatedAt FROM vehicles WHERE id IN (?) ORDER BY vehicles.id`,
    inventory.vehicles.inScopeIds,
  );
  const companyDetails = await scoped<AuditRows['companyDetails'][number]>(
    `
    SELECT CAST(id AS CHAR) AS id, CAST(vehicle_id AS CHAR) AS vehicleId, CAST(company_id AS CHAR) AS companyId,
      category, partners AS partner, status, mv_number AS mvNumber, receipt_number AS orNumber,
      insurance_number AS insuranceNumber, registration_number AS registrationNumber
    FROM company_vehicles WHERE vehicle_id IN (?) ORDER BY company_vehicles.id`,
    inventory.vehicles.inScopeIds,
  );
  const drivers = await scoped<AuditRows['drivers'][number]>(
    `
    SELECT CAST(id AS CHAR) AS id, first_name AS firstName, middle_name AS middleName, last_name AS lastName,
      birthdate, contact_number AS contact, partner, license_number AS license, license_type AS licenseType,
      license_issued_date AS issued, license_expiration_date AS expires, status, CAST(user_id AS CHAR) AS userId,
      created_at AS createdAt, updated_at AS updatedAt FROM drivers WHERE id IN (?) ORDER BY drivers.id`,
    inventory.drivers.inScopeIds,
  );
  type Compliance = Omit<
    AuditRows['compliance'][number],
    'voided' | 'table' | 'start' | 'end'
  > & { voided: number; startDay: string; endDay: string };
  const insurance = await scoped<Compliance>(
    `
    SELECT CAST(id AS CHAR) AS id, CAST(vehicle_id AS CHAR) AS vehicleId, CAST(user_id AS CHAR) AS userId,
      insurance_start_date AS startDay, insurance_end_date AS endDay, deleted_at AS deletedAt, deleted_at IS NOT NULL AS voided,
      created_at AS createdAt, updated_at AS updatedAt FROM insurance WHERE id IN (?) ORDER BY insurance.id`,
    inventory.insurance.inScopeIds,
  );
  const registration = await scoped<Compliance>(
    `
    SELECT CAST(id AS CHAR) AS id, CAST(vehicle_id AS CHAR) AS vehicleId, CAST(user_id AS CHAR) AS userId,
      registration_start_date AS startDay, registration_end_date AS endDay, deleted_at AS deletedAt, deleted_at IS NOT NULL AS voided,
      created_at AS createdAt, updated_at AS updatedAt FROM registration WHERE id IN (?) ORDER BY registration.id`,
    inventory.registration.inScopeIds,
  );
  const compliance: AuditRows['compliance'] = [
    ...insurance.map(({ startDay: start, endDay: end, ...row }) => ({
      ...row,
      start,
      end,
      table: 'insurance' as const,
      voided: row.voided === 1,
    })),
    ...registration.map(({ startDay: start, endDay: end, ...row }) => ({
      ...row,
      start,
      end,
      table: 'registration' as const,
      voided: row.voided === 1,
    })),
  ];
  const orders = await scoped<AuditRows['orders'][number]>(
    `
    SELECT CAST(id AS CHAR) AS id, CAST(vehicle_id AS CHAR) AS vehicleId, jo_number AS number, service_type AS serviceType, status, approval_status AS approvalStatus,
      CAST(driver_id AS CHAR) AS driverId, CAST(mechanic_id AS CHAR) AS mechanicId, CAST(requested_by AS CHAR) AS requestedBy,
      CAST(approved_by AS CHAR) AS approvedBy, CAST(completed_by AS CHAR) AS completedBy,
      date_requested AS requestedAt, date_started AS startedAt, date_of_completion AS completedAt,
      approved_at AS approvedAt, complaint, CAST(odometer_reading AS CHAR) AS odometer,
      CAST(materials_cost AS CHAR) AS materialsCost, CAST(other_cost AS CHAR) AS otherCost,
      CAST(total_cost AS CHAR) AS totalCost, created_at AS createdAt, updated_at AS updatedAt
    FROM job_orders WHERE id IN (?) ORDER BY job_orders.id`,
    inventory.job_orders.inScopeIds,
  );
  const materials = await scoped<AuditRows['materials'][number]>(
    `
    SELECT CAST(id AS CHAR) AS id, CAST(job_order_id AS CHAR) AS orderId, CAST(item_no AS CHAR) AS line,
      material_name AS description, CAST(quantity AS CHAR) AS quantity, unit, CAST(unit_price AS CHAR) AS unitPrice,
      CAST(total_cost AS CHAR) AS total, remarks, created_at AS createdAt, updated_at AS updatedAt
    FROM job_order_materials WHERE id IN (?) ORDER BY job_order_materials.id`,
    inventory.job_order_materials.inScopeIds,
  );
  const receipts = await scoped<AuditRows['receipts'][number]>(
    `
    SELECT CAST(id AS CHAR) AS id, CAST(job_order_id AS CHAR) AS orderId, CAST(uploaded_by AS CHAR) AS uploadedBy, created_at AS createdAt,
      original_name AS originalName, CAST(file_size AS CHAR) AS size
    FROM jo_receipt WHERE id IN (?) ORDER BY jo_receipt.id`,
    inventory.jo_receipt.inScopeIds,
  );
  const companies = await scoped<{ id: string }>(
    `
    SELECT CAST(id AS CHAR) AS id FROM vehicle_companies WHERE id IN (?) ORDER BY vehicle_companies.id`,
    uniqueValues(companyDetails.map((row) => row.companyId)),
  );
  const mechanics = await scoped<{ id: string }>(
    `
    SELECT CAST(id AS CHAR) AS id FROM mechanics WHERE id IN (?) ORDER BY mechanics.id`,
    uniqueValues(orders.map((row) => row.mechanicId)),
  );
  const users = await scoped<AuditRows['users'][number]>(
    `
    SELECT CAST(id AS CHAR) AS id, department FROM users WHERE id IN (?) ORDER BY users.id`,
    uniqueValues([
      ...orders.flatMap((row) => [
        row.requestedBy,
        row.approvedBy,
        row.completedBy,
      ]),
      ...receipts.map((row) => row.uploadedBy),
      ...drivers.map((row) => row.userId),
      ...compliance.map((row) => row.userId),
    ]),
  );
  const departments = await scoped<AuditRows['departments'][number]>(
    `
    SELECT CAST(id AS CHAR) AS id, name FROM department WHERE LOWER(TRIM(name)) IN (?) ORDER BY department.id`,
    uniqueValues(
      users.map((row) => row.department?.trim().toLowerCase() || null),
    ),
  );
  return {
    vehicles,
    companyDetails,
    drivers,
    compliance,
    orders,
    materials,
    receipts,
    companyIds: companies.map((row) => row.id),
    mechanicIds: mechanics.map((row) => row.id),
    users,
    departments,
  };
}
