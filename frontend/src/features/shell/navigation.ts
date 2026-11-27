import { createMongoAbility } from '@casl/ability';
import { unpackRules } from '@casl/ability/extra';
import type { Session } from '@/features/auth/session';

export function createAbility(rules: Session['rules']) {
  return createMongoAbility(unpackRules(rules));
}

interface NavItem {
  label: string;
  href: string;
  subject: string;
  action?: string;
  count?: keyof Session['counts'];
}

export const officeNavigation: { label: string; items: NavItem[] }[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', href: '/dashboard', subject: 'Dashboard' },
      {
        label: 'Expiring',
        href: '/expiring',
        subject: 'Reminder',
        count: 'expiringItems',
      },
      {
        label: 'Awaiting my approval',
        href: '/job-orders?approval=mine',
        subject: 'JobOrder',
        action: 'approve',
        count: 'awaitingMyApproval',
      },
    ],
  },
  {
    label: 'Fleet',
    items: [
      { label: 'Vehicles', href: '/vehicles', subject: 'Vehicle' },
      { label: 'Compliance', href: '/compliance', subject: 'CompliancePeriod' },
      { label: 'Drivers', href: '/drivers', subject: 'Driver' },
      { label: 'Assignments', href: '/assignments', subject: 'Assignment' },
      { label: 'Fuel', href: '/fuel', subject: 'FuelEntry' },
    ],
  },
  {
    label: 'Maintenance',
    items: [
      { label: 'Job orders', href: '/job-orders', subject: 'JobOrder' },
      { label: 'Spare parts', href: '/spare-parts', subject: 'SparePart' },
      { label: 'Vendors', href: '/vendors', subject: 'Vendor' },
      { label: 'Mechanics', href: '/mechanics', subject: 'Mechanic' },
    ],
  },
  {
    label: 'Records',
    items: [
      { label: 'Checklists', href: '/checklists', subject: 'Checklist' },
      { label: 'Car washes', href: '/car-washes', subject: 'CarWash' },
      {
        label: 'Reports',
        href: '/reports',
        subject: 'Report',
        action: 'export',
      },
    ],
  },
  {
    label: 'Admin',
    items: [
      {
        label: 'Users',
        href: '/admin/users',
        subject: 'User',
        action: 'manage',
      },
      {
        label: 'Lookups',
        href: '/admin/lookups',
        subject: 'Lookup',
        action: 'manage',
      },
      {
        label: 'Settings',
        href: '/admin/settings',
        subject: 'Setting',
        action: 'manage',
      },
      { label: 'Audit log', href: '/admin/audit-log', subject: 'AuditLog' },
    ],
  },
];

export const driverNavigation = [
  { label: 'Home', href: '/m' },
  { label: 'Trips', href: '/m/trips' },
  { label: 'Wash', href: '/m/wash' },
  { label: 'My vehicle', href: '/m/vehicle' },
];

export function canOpen(
  ability: ReturnType<typeof createAbility>,
  item: NavItem,
) {
  return ability.can(item.action ?? 'read', item.subject);
}
