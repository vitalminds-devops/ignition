import {
  LayoutDashboard,
  Bell,
  ClipboardCheck,
  Truck,
  ShieldCheck,
  Contact,
  ArrowLeftRight,
  Fuel,
  Wrench,
  Package,
  Store,
  HardHat,
  ListChecks,
  Droplets,
  ChartNoAxesColumn,
  Users,
  List,
  Settings,
  History,
  House,
  Route,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { createMongoAbility } from '@casl/ability';
import { unpackRules } from '@casl/ability/extra';
import type { Session } from '@/features/auth/session';

export function createAbility(rules: Session['rules']) {
  return createMongoAbility(
    unpackRules(rules).map((rule) => {
      if (!rule.conditions) return rule;
      // The API packs Prisma rules. CASL's browser matcher uses Mongo operators.
      const conditions = Object.fromEntries(
        Object.entries(rule.conditions).map(
          ([field, value]: [string, unknown]) => [
            field,
            value &&
            typeof value === 'object' &&
            'in' in value &&
            Array.isArray(value.in)
              ? { $in: value.in }
              : value,
          ],
        ),
      );
      return { ...rule, conditions };
    }),
  );
}

interface NavItem {
  label: string;
  icon: LucideIcon;
  href: string;
  subject: string;
  action?: string;
  count?: keyof Session['counts'];
}

export const officeNavigation: { label: string; items: NavItem[] }[] = [
  {
    label: 'Overview',
    items: [
      {
        label: 'Dashboard',
        icon: LayoutDashboard,
        href: '/dashboard',
        subject: 'Dashboard',
      },
      {
        label: 'Expiring',
        icon: Bell,
        href: '/expiring',
        subject: 'Reminder',
        count: 'expiringItems',
      },
      {
        label: 'Awaiting my approval',
        icon: ClipboardCheck,
        href: '/job-orders?awaitingMyApproval=true',
        subject: 'JobOrder',
        action: 'approve',
        count: 'awaitingMyApproval',
      },
    ],
  },
  {
    label: 'Fleet',
    items: [
      { label: 'Vehicles', icon: Truck, href: '/vehicles', subject: 'Vehicle' },
      {
        label: 'Compliance',
        icon: ShieldCheck,
        href: '/compliance',
        subject: 'CompliancePeriod',
      },
      { label: 'Drivers', icon: Contact, href: '/drivers', subject: 'Driver' },
      {
        label: 'Assignments',
        icon: ArrowLeftRight,
        href: '/assignments',
        subject: 'Assignment',
      },
      { label: 'Fuel', icon: Fuel, href: '/fuel', subject: 'FuelEntry' },
    ],
  },
  {
    label: 'Maintenance',
    items: [
      {
        label: 'Job orders',
        icon: Wrench,
        href: '/job-orders',
        subject: 'JobOrder',
      },
      {
        label: 'Spare parts',
        icon: Package,
        href: '/spare-parts',
        subject: 'SparePart',
      },
      { label: 'Vendors', icon: Store, href: '/vendors', subject: 'Vendor' },
      {
        label: 'Mechanics',
        icon: HardHat,
        href: '/mechanics',
        subject: 'Mechanic',
      },
    ],
  },
  {
    label: 'Records',
    items: [
      {
        label: 'Checklists',
        icon: ListChecks,
        href: '/checklists',
        subject: 'Checklist',
      },
      {
        label: 'Car washes',
        icon: Droplets,
        href: '/car-washes',
        subject: 'CarWash',
      },
      {
        label: 'Reports',
        icon: ChartNoAxesColumn,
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
        icon: Users,
        href: '/admin/users',
        subject: 'User',
        action: 'manage',
      },
      {
        label: 'Lookups',
        icon: List,
        href: '/admin/lookups',
        subject: 'Lookup',
        action: 'manage',
      },
      {
        label: 'Settings',
        icon: Settings,
        href: '/admin/settings',
        subject: 'Setting',
        action: 'manage',
      },
      {
        label: 'Audit log',
        icon: History,
        href: '/admin/audit-log',
        subject: 'AuditLog',
      },
    ],
  },
];

export const driverNavigation = [
  { label: 'Home', icon: House, href: '/m' },
  { label: 'Trips', icon: Route, href: '/m/trips' },
  { label: 'Wash', icon: Droplets, href: '/m/wash' },
  { label: 'My vehicle', icon: Truck, href: '/m/vehicle' },
];

export function canOpen(
  ability: ReturnType<typeof createAbility>,
  item: NavItem,
) {
  return ability.can(item.action ?? 'read', item.subject);
}
