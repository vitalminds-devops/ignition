export type SubjectName =
  | 'Assignment'
  | 'AuditLog'
  | 'CarWash'
  | 'Checklist'
  | 'CompliancePeriod'
  | 'Dashboard'
  | 'Driver'
  | 'File'
  | 'FuelEntry'
  | 'History'
  | 'JobOrder'
  | 'Lookup'
  | 'Mechanic'
  | 'Receipt'
  | 'Reminder'
  | 'Report'
  | 'Setting'
  | 'SparePart'
  | 'StockMovement'
  | 'User'
  | 'Vehicle'
  | 'Vendor';

export const reportTypes = [
  'vehicles',
  'compliance',
  'drivers',
  'assignments',
  'fuel-entries',
  'job-orders',
  'job-orders-with-materials',
  'spare-parts',
  'stock-ledger',
  'checklists',
  'car-washes',
  'vehicle-summary',
] as const;

export type ReportType = (typeof reportTypes)[number];
