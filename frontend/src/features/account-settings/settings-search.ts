import { accessGroups } from './access';

export type SettingsSection = 'account' | 'access' | 'appearance' | 'help';

export const sectionLabels: Record<SettingsSection, string> = {
  account: 'Account',
  access: 'Your access',
  appearance: 'Appearance',
  help: 'Shortcuts and tours',
};

/** Drivers have no keyboard shortcuts. */
export const driverSectionLabels: typeof sectionLabels = {
  ...sectionLabels,
  help: 'Help',
};

export interface Setting {
  /** The `SettingRow` id. */
  id: string;
  section: SettingsSection;
  group: string;
  label: string;
  /** Left out for the other role; without it, everyone has the setting. */
  onlyFor?: 'office' | 'driver';
}

const SETTINGS: Setting[] = [
  {
    id: 'picture',
    section: 'account',
    group: 'Profile',
    label: 'Profile picture',
  },
  {
    id: 'firstName',
    section: 'account',
    group: 'Profile',
    label: 'First name',
  },
  {
    id: 'middleName',
    section: 'account',
    group: 'Profile',
    label: 'Middle name',
  },
  { id: 'lastName', section: 'account', group: 'Profile', label: 'Last name' },
  { id: 'jobTitle', section: 'account', group: 'Profile', label: 'Job title' },
  { id: 'username', section: 'account', group: 'Work', label: 'Username' },
  { id: 'role', section: 'account', group: 'Work', label: 'Role' },
  { id: 'department', section: 'account', group: 'Work', label: 'Department' },
  {
    id: 'approval',
    section: 'account',
    group: 'Work',
    label: 'Job order approval',
    onlyFor: 'office',
  },
  { id: 'password', section: 'account', group: 'Password', label: 'Password' },
  { id: 'theme', section: 'appearance', group: 'Theme', label: 'Theme' },
  {
    id: 'sidebar',
    section: 'appearance',
    group: 'Sidebar',
    label: 'Collapse the sidebar',
    onlyFor: 'office',
  },
  {
    id: 'shortcut-search',
    section: 'help',
    group: 'Keyboard shortcuts',
    label: 'Find a vehicle by plate',
    onlyFor: 'office',
  },
  {
    id: 'shortcut-sidebar',
    section: 'help',
    group: 'Keyboard shortcuts',
    label: 'Collapse or expand the sidebar',
    onlyFor: 'office',
  },
  {
    id: 'shortcut-settings',
    section: 'help',
    group: 'Keyboard shortcuts',
    label: 'Open account settings',
    onlyFor: 'office',
  },
  { id: 'tours', section: 'help', group: 'Tours', label: 'Show tours again' },
  {
    id: 'recent',
    section: 'help',
    group: 'This browser',
    label: 'Recent plate searches',
    onlyFor: 'office',
  },
  {
    id: 'outbox',
    section: 'help',
    group: 'Outbox',
    label: 'Entries on this phone',
    onlyFor: 'driver',
  },
];

export function accessRowId(label: string): string {
  return 'access-' + label.toLowerCase().replaceAll(' ', '-');
}

export function listSettings(
  ability: Parameters<typeof accessGroups>[0],
  isMobile: boolean,
  isDriver = false,
): Setting[] {
  return [
    ...SETTINGS.filter(
      ({ id, onlyFor }) =>
        onlyFor !== (isDriver ? 'office' : 'driver') &&
        (!isMobile || id !== 'sidebar'),
    ),
    ...accessGroups(ability, isDriver).flatMap(({ label: group, items }) =>
      items.map(({ label }) => ({
        id: accessRowId(label),
        section: 'access' as const,
        group,
        label,
      })),
    ),
  ];
}

export function findSettings(
  query: string,
  settings: Setting[],
  labels = sectionLabels,
): Setting[] {
  const term = query.trim().toLowerCase();
  if (!term) return [];
  return settings.filter(({ label, group, section }) =>
    [label, group, labels[section]].some((text) =>
      text.toLowerCase().includes(term),
    ),
  );
}
