import type { AbilityBuilder } from '@casl/ability';
import type { FileCategory, UserRole } from '#src/generated/prisma/enums.js';
import type { AppAbility } from './casl-prisma.js';
import type { ReportType } from './subjects.js';

type Permissions = Pick<AbilityBuilder<AppAbility>, 'can' | 'cannot'>;

export interface AbilityUser {
  id: string;
  role: UserRole;
  canApproveJobOrders: boolean;
  isActive: boolean;
  driverId?: string | null;
  currentAssignmentVehicleId?: string | null;
}

export const SELF_APPROVAL_MESSAGE =
  'Another approver must approve this job order';

const publicDriverFields = [
  'id',
  'firstName',
  'middleName',
  'lastName',
  'partnerId',
  'partner',
  'licenseType',
  'licenseIssuedOn',
  'licenseExpiresOn',
  'isActive',
  'createdAt',
  'updatedAt',
];
const maintenanceReports: ReportType[] = [
  'job-orders',
  'job-orders-with-materials',
  'spare-parts',
  'stock-ledger',
  'checklists',
  'car-washes',
];
const driverFileCategories: FileCategory[] = [
  'ODOMETER_PHOTO',
  'CAR_WASH_PHOTO',
];

function applyOfficeReadRules({ can }: Permissions): void {
  can('read', [
    'Vehicle',
    'Assignment',
    'CompliancePeriod',
    'Dashboard',
    'Reminder',
    'History',
  ]);
}

function applyFleetWriteRules({ can }: Permissions): void {
  can('read', ['Driver', 'FuelEntry']);
  can(
    ['create', 'update'],
    ['Vehicle', 'Driver', 'Assignment', 'CompliancePeriod', 'FuelEntry'],
  );
  can('void', 'CompliancePeriod');
}

function applyMaintenanceWriteRules({ can }: Permissions): void {
  can(
    ['read', 'create', 'update'],
    [
      'JobOrder',
      'Receipt',
      'SparePart',
      'StockMovement',
      'Checklist',
      'CarWash',
    ],
  );
  can('delete', 'Receipt');
  can('manage', ['Vendor', 'Mechanic']);
}

function applyAdminRules(permissions: Permissions): void {
  const { can } = permissions;
  applyOfficeReadRules(permissions);
  applyFleetWriteRules(permissions);
  applyMaintenanceWriteRules(permissions);
  can('manage', ['User', 'Setting', 'Lookup']);
  can('manage', 'Driver');
  can('read', 'AuditLog');
  can('export', 'Report');
  can('create', 'File');
}

function applyFleetRules(permissions: Permissions): void {
  const { can } = permissions;
  applyOfficeReadRules(permissions);
  applyFleetWriteRules(permissions);
  can('read', ['Checklist', 'CarWash']);
  can('export', 'Report');
  can('create', 'File', {
    category: { in: ['LICENSE_IMAGE', 'COMPLIANCE_DOCUMENT'] },
  });
}

function applyMaintenanceRules(permissions: Permissions): void {
  const { can } = permissions;
  applyOfficeReadRules(permissions);
  applyMaintenanceWriteRules(permissions);
  can('read', 'Driver', publicDriverFields);
  can('export', 'Report', { type: { in: maintenanceReports } });
  can('create', 'File', {
    category: { in: ['JOB_ORDER_RECEIPT', ...driverFileCategories] },
  });
}

function applyViewerRules(permissions: Permissions): void {
  const { can } = permissions;
  applyOfficeReadRules(permissions);
  can('read', 'Driver', publicDriverFields);
  can('read', [
    'FuelEntry',
    'JobOrder',
    'Receipt',
    'SparePart',
    'StockMovement',
    'Vendor',
    'Mechanic',
    'Checklist',
    'CarWash',
  ]);
  can('export', 'Report');
}

function applyDriverRules({ can }: Permissions, user: AbilityUser): void {
  if (!user.driverId) return;

  const own = { driverId: user.driverId };
  can(['read', 'create'], 'Checklist', own);
  can('update', 'Checklist', { ...own, status: 'OPEN' });
  can(['read', 'create', 'update'], 'CarWash', own);
  can('create', 'File', { category: { in: driverFileCategories } });
  if (user.currentAssignmentVehicleId) {
    can('read', 'Vehicle', { id: user.currentAssignmentVehicleId });
  }
}

const roleRules: Record<
  UserRole,
  (permissions: Permissions, user: AbilityUser) => void
> = {
  ADMIN: applyAdminRules,
  FLEET_OFFICER: applyFleetRules,
  MAINTENANCE_OFFICER: applyMaintenanceRules,
  VIEWER: applyViewerRules,
  DRIVER: applyDriverRules,
};

export function applyRoleRules(
  permissions: Permissions,
  user: AbilityUser,
): void {
  if (!user.isActive) return;

  const { can, cannot } = permissions;
  can('read', 'Lookup');
  roleRules[user.role](permissions, user);
  if (user.role !== 'DRIVER' && user.canApproveJobOrders) {
    can(['approve', 'return', 'read'], 'JobOrder');
    can('read', 'Receipt');
    cannot('approve', 'JobOrder', { submittedById: user.id }).because(
      SELF_APPROVAL_MESSAGE,
    );
    cannot('approve', 'JobOrder', {
      approvalEditorIds: { has: user.id },
    }).because(SELF_APPROVAL_MESSAGE);
  }
}
