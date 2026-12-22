import { describe, expect, it, vi } from 'vitest';
import { auditSource, type AuditRows } from '../../scripts/migration/audit.js';
import { readSourceConfig } from '../../scripts/migration/config.js';
import { extractAuditRows } from '../../scripts/migration/extract-audit.js';
import { summarizeInventory } from '../../scripts/migration/inventory.js';

const empty: AuditRows = {
  vehicles: [],
  companyDetails: [],
  drivers: [],
  compliance: [],
  orders: [],
  materials: [],
  receipts: [],
  companyIds: [],
  mechanicIds: [],
  users: [],
  departments: [],
};
const dates = {
  createdAt: '2026-01-01 00:00:00',
  updatedAt: '2026-01-01 00:00:00',
};
const order = {
  ...dates,
  id: '1',
  vehicleId: '4',
  number: 'JO-2026-0042',
  serviceType: 'Repair',
  status: 'In Progress',
  approvalStatus: 'Pending',
  driverId: null,
  mechanicId: null,
  requestedBy: '2',
  approvedBy: null,
  completedBy: null,
  requestedAt: '2026-01-02 12:00:00',
  startedAt: '2026-01-01 00:00:00',
  completedAt: null,
  approvedAt: null,
  complaint: null,
  odometer: '10.01',
  materialsCost: '0.51',
  otherCost: '0.20',
  totalCost: '0.71',
};
const line = {
  ...dates,
  id: '3',
  orderId: '1',
  line: '1',
  description: 'Sample item',
  quantity: '0.50',
  unit: 'each',
  unitPrice: '1.01',
  total: '0.51',
  remarks: null,
};

describe('source audit', () => {
  it('reports oversized normalized identities and embedded nulls on their source fields', () => {
    const vehicle = {
      ...dates,
      id: '1',
      brand: 'Example\0Brand',
      model: 'Sample',
      topLoad: 0,
    };
    const driver = {
      ...dates,
      id: '2',
      firstName: 'Example',
      middleName: null,
      lastName: 'Driver',
      birthdate: '1990-01-01',
      contact: '09171234567',
      partner: null,
      license: '',
      licenseType: 'Professional',
      issued: null,
      expires: '2028-01-01',
      status: 'active',
      userId: null,
    };
    const { anomalies } = auditSource(
      {
        ...empty,
        vehicles: [
          { ...vehicle, plate: 'A' + 'ß'.repeat(9) + '1' },
          {
            ...vehicle,
            id: '3',
            brand: 'Example',
            plate: 'A' + 'ß'.repeat(9) + '12',
          },
        ],
        drivers: [
          { ...driver, license: 'A' + 'ß'.repeat(24) + '1' },
          { ...driver, id: '4', license: 'A' + 'ß'.repeat(24) + '12' },
        ],
      },
      '2026-12-20',
    );
    expect(
      anomalies.map(({ code, legacyId, field, blocking }) => ({
        code,
        legacyId,
        field,
        blocking,
      })),
    ).toEqual([
      { code: 'FIELD_HAS_NUL', legacyId: '1', field: 'brand', blocking: true },
      {
        code: 'NORMALIZED_KEY_TOO_LONG',
        legacyId: '3',
        field: 'plateNumber',
        blocking: true,
      },
      {
        code: 'NORMALIZED_KEY_TOO_LONG',
        legacyId: '4',
        field: 'licenseNumber',
        blocking: true,
      },
    ]);
  });

  it('detects historical conflicts and reconciles the generated line and order amounts exactly', () => {
    const report = auditSource(
      {
        ...empty,
        users: [{ id: '2', department: null }],
        orders: [order],
        materials: [line],
      },
      '2026-12-02',
    );
    expect(report.financial).toMatchObject({
      orderCount: 1,
      materialCount: 1,
      orderTotal: '0.71',
      mismatchCount: 0,
    });
    expect(report.jobOrders.highestSequenceByYear).toEqual({ '2026': 42 });
    expect(report.anomalies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'JOB_ORDER_STATUS_REVIEW',
          blocking: true,
        }),
        expect.objectContaining({
          code: 'JOB_ORDER_START_BEFORE_REQUEST',
          blocking: false,
        }),
        expect.objectContaining({
          code: 'JOB_ORDER_COMPLAINT_FALLBACK',
          blocking: false,
        }),
        expect.objectContaining({
          code: 'DECIMAL_RANGE_OR_SCALE',
          field: 'odometer',
          blocking: true,
        }),
      ]),
    );
  });

  it('flags generated arithmetic, the material sum and order arithmetic independently', () => {
    const { anomalies, financial } = auditSource(
      {
        ...empty,
        orders: [{ ...order, totalCost: '0.70' }],
        materials: [{ ...line, total: '0.50' }],
      },
      '2026-12-02',
    );
    expect(financial.mismatchCount).toBe(3);
    expect(
      anomalies
        .filter((item) => item.code.startsWith('FINANCIAL_'))
        .map((item) => item.code),
    ).toEqual([
      'FINANCIAL_LINE_TOTAL',
      'FINANCIAL_MATERIAL_SUM',
      'FINANCIAL_ORDER_TOTAL',
    ]);
  });

  it('applies the database active-period overlap rule with an exclusive upper endpoint', () => {
    const period = {
      ...dates,
      id: '1',
      table: 'insurance' as const,
      vehicleId: '4',
      start: '2026-01-01',
      end: '2026-02-01',
      voided: false,
      userId: null,
    };
    const { anomalies } = auditSource(
      {
        ...empty,
        compliance: [
          period,
          { ...period, id: '2', start: '2026-02-01', end: '2026-03-01' },
          { ...period, id: '3', start: '2026-01-15', end: '2026-01-30' },
          {
            ...period,
            id: '4',
            start: '2026-01-15',
            end: '2026-03-01',
            voided: true,
          },
        ],
      },
      '2026-12-02',
    );
    expect(
      anomalies
        .filter((item) => item.code === 'COMPLIANCE_ACTIVE_OVERLAP')
        .map((item) => item.legacyId),
    ).toEqual(['3']);
  });

  it('accepts source-only settings', () => {
    expect(
      readSourceConfig({
        LEGACY_DATABASE_NAME: 'snapshot',
        LEGACY_DATABASE_USER: 'reader',
        LEGACY_DATABASE_PASSWORD: 'synthetic',
      }).legacy.database,
    ).toBe('snapshot');
  });

  it('passes only in-scope vehicle and order IDs to the audit extractor', async () => {
    const { inventory } = summarizeInventory({
      vehicles: [
        { id: '11', ownership: 2, detailCount: 0, missingCategory: 0 },
        { id: '12', ownership: 1, detailCount: 0, missingCategory: 0 },
      ],
      drivers: [],
      insurance: [],
      registration: [],
      job_order_materials: [],
      jo_receipt: [],
      job_orders: [
        { id: '13', vehicleId: '11' },
        { id: '14', vehicleId: '12' },
      ],
    });
    const read = vi.fn().mockResolvedValue([]);

    await extractAuditRows(read, inventory);

    expect(read).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('FROM vehicles'),
      [['11']],
    );
    expect(read).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('FROM company_vehicles'),
      [['11']],
    );
    expect(read).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('FROM job_orders'),
      [['13']],
    );
    expect(read).toHaveBeenCalledTimes(3);
  });
});
